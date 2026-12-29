import { prisma } from "@/lib/prisma"
import { redis } from "@/lib/redis"
import { MessageDirection, MessageStatus } from "@/generated/prisma/enums"
import { sendText } from "@/lib/whatsapp"
import { criarModeloMeta, listarModelosMeta, sendMetaTemplate } from "@/lib/meta"
import { getUraConfigCached } from "@/lib/ura"
import { feriasCadastradas } from "@/lib/ferias"
import { MARCA_RETORNO, horariosLivres, horarioTexto } from "@/lib/atendenteVirtual"

// ─── Organizar os retornos da volta ────────────────────────────────────────
// Os retornos que o MAX deixou (sem horário combinado) ganham, cada um, 3 horários livres da
// agenda da PESSOA dona do retorno. Os horários oferecidos ficam RESERVADOS para aquele cliente
// (ninguém recebe o mesmo horário de outro). O cliente responde 1, 2 ou 3 e o retorno muda
// sozinho para o horário escolhido. Reserva sem resposta cai em 48 h.
// Envio: um cliente a cada 30 s. Quem falou com a FRT nas últimas 23 h recebe texto; os demais,
// o modelo aprovado da Meta (fora da janela de 24 h, a Meta só aceita modelo).

export const MODELO_RETORNO = "frt_retorno_horario"
const CORPO_MODELO =
  "Olá, {{1}}! Aqui é a FRT 😊 Voltamos das férias e queremos cuidar do seu atendimento. " +
  "Qual horário fica melhor para a nossa equipe falar com você?\n\n1️⃣ {{2}}\n2️⃣ {{3}}\n3️⃣ {{4}}\n\nÉ só responder com o número."
const RESERVA_S = 48 * 60 * 60
const INTERVALO_MS = 30_000
const TRAVA_ENVIO = "volta:enviando"

interface Oferta { reminderId: string; donoId: string; horarios: string[]; em: number }
const chaveOferta = (contactId: string) => `av:oferta:${contactId}`

export interface ItemPlano {
  reminderId: string
  contactId: string
  cliente: string
  whatsappId: string
  donoId: string
  dono: string
  urgente: boolean
  horarios: string[] // ISO
  horariosTexto: string[]
  via: "texto" | "modelo"
}

async function ofertasAtivas(): Promise<Oferta[]> {
  const lista: Oferta[] = []
  for (const k of (await redis.keys("av:oferta:*")).slice(0, 2000)) {
    try { const o = JSON.parse((await redis.get(k)) ?? "null") as Oferta | null; if (o) lista.push(o) } catch { /* pula */ }
  }
  return lista
}

// Dos horários livres (em ordem), escolhe 3 VARIADOS para o cliente ter opção de verdade:
// 1) o primeiro de MANHÃ; 2) o primeiro à TARDE do mesmo dia (ou do próximo dia que tiver);
// 3) o primeiro do DIA SEGUINTE. Faltando algum, completa com o próximo livre.
const horaBR = (d: Date) => (d.getUTCHours() + 21) % 24
const diaBR = (d: Date) => new Date(d.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10)
function variados(livres: Date[]): Date[] {
  const escolhidos: Date[] = []
  const manha = livres.find((d) => horaBR(d) < 12)
  if (manha) escolhidos.push(manha)
  const ref = manha ?? livres[0]
  const tarde = ref && (livres.find((d) => horaBR(d) >= 12 && diaBR(d) === diaBR(ref)) ?? livres.find((d) => horaBR(d) >= 12 && d > ref))
  if (tarde) escolhidos.push(tarde)
  const base = escolhidos[0] ?? livres[0]
  const seguinte = base && livres.find((d) => diaBR(d) > diaBR(base) && !escolhidos.includes(d))
  if (seguinte) escolhidos.push(seguinte)
  for (const d of livres) { if (escolhidos.length >= 3) break; if (!escolhidos.includes(d)) escolhidos.push(d) }
  return escolhidos.slice(0, 3).sort((a, b) => a.getTime() - b.getTime())
}

// Quem recebe, com que horários. Não envia nada.
export async function planoDaVolta(): Promise<ItemPlano[]> {
  const agora = new Date()
  const ferias = await feriasCadastradas()
  const desde = ferias && ferias.volta > agora ? ferias.volta : agora
  const dias = (await getUraConfigCached()).businessHours as Parameters<typeof horariosLivres>[0]

  const pendentes = await prisma.contactReminder.findMany({
    where: {
      doneAt: null, note: { startsWith: MARCA_RETORNO },
      // Frases exatas da marca do retorno (o resumo do cliente pode conter "escolheu" por outro motivo).
      NOT: [{ note: { startsWith: `${MARCA_RETORNO} Cliente pediu contato neste horário` } }, { note: { startsWith: `${MARCA_RETORNO} Cliente escolheu este horário` } }, { note: { contains: "TESTE INTERNO" } }],
      contact: { deletedAt: null },
    },
    orderBy: { createdAt: "asc" },
    select: {
      id: true, note: true, userId: true, user: { select: { name: true, isActive: true } },
      contact: { select: { id: true, name: true, whatsappId: true } },
    },
  })
  const ativas = await ofertasAtivas()
  const jaOfertados = new Set(ativas.map((o) => o.reminderId))
  const alvo = pendentes.filter((p) => p.user.isActive && p.contact.whatsappId.endsWith("@s.whatsapp.net") && !jaOfertados.has(p.id))
  // URGENTE primeiro (pega os primeiros horários), depois por ordem de chegada.
  alvo.sort((a, b) => Number(/URGENTE/i.test(b.note)) - Number(/URGENTE/i.test(a.note)))

  // Ocupado na agenda de cada pessoa: retornos que NÃO estão sendo reoferecidos + reservas ativas.
  const idsAlvo = new Set(alvo.map((a) => a.id))
  const donos = [...new Set(alvo.map((a) => a.userId))]
  const outros = await prisma.contactReminder.findMany({
    where: { userId: { in: donos }, doneAt: null, dueAt: { gte: agora } },
    select: { id: true, userId: true, dueAt: true },
  })
  const ocupados = new Map<string, Date[]>()
  const marcar = (dono: string, d: Date) => ocupados.set(dono, [...(ocupados.get(dono) ?? []), d])
  for (const o of outros) if (!idsAlvo.has(o.id)) marcar(o.userId, o.dueAt)
  for (const o of ativas) for (const h of o.horarios) marcar(o.donoId, new Date(h))

  // Janela de 24 h: última mensagem DO CLIENTE.
  const ultimas = alvo.length
    ? await prisma.message.groupBy({ by: ["contactId"], where: { contactId: { in: alvo.map((a) => a.contact.id) }, direction: MessageDirection.INBOUND }, _max: { createdAt: true } })
    : []
  const ultimaDe = new Map(ultimas.map((u) => [u.contactId, u._max.createdAt]))

  const plano: ItemPlano[] = []
  for (const p of alvo) {
    const livres = variados(horariosLivres(dias, desde, ocupados.get(p.userId) ?? [], 60, 1))
    if (livres.length < 3) continue
    for (const l of livres) marcar(p.userId, l) // reserva já no plano: o próximo cliente pega outros
    const ultima = ultimaDe.get(p.contact.id)
    plano.push({
      reminderId: p.id, contactId: p.contact.id, cliente: p.contact.name || "cliente", whatsappId: p.contact.whatsappId,
      donoId: p.userId, dono: p.user.name, urgente: /URGENTE/i.test(p.note),
      horarios: livres.map((l) => l.toISOString()), horariosTexto: livres.map(horarioTexto),
      via: ultima && agora.getTime() - ultima.getTime() < 23 * 60 * 60 * 1000 ? "texto" : "modelo",
    })
  }
  return plano
}

export async function situacaoDoModelo(): Promise<{ status: string | null; erro: string | null }> {
  const r = await listarModelosMeta()
  if (r.erro) return { status: null, erro: r.erro }
  return { status: r.modelos.find((m) => m.nome === MODELO_RETORNO)?.status ?? null, erro: null }
}

export async function criarModeloRetorno() {
  return criarModeloMeta({
    nome: MODELO_RETORNO, categoria: "UTILITY", idioma: "pt_BR", corpo: CORPO_MODELO,
    exemplos: ["Maria", "segunda-feira 04/01 às 09:00", "segunda-feira 04/01 às 09:30", "segunda-feira 04/01 às 10:00"],
  })
}

function primeiroNome(nome: string): string {
  const n = nome.replace(/[^\p{L}\s'-]/gu, " ").trim().split(/\s+/)[0] ?? ""
  return n.length >= 2 ? n : "tudo bem"
}

async function gravarEnviada(contactId: string, body: string, ok: boolean, messageId: string | null) {
  await prisma.message.create({
    data: { body, direction: MessageDirection.OUTBOUND, status: ok ? MessageStatus.SENT : MessageStatus.FAILED, contactId, viaAtendente: true, ...(messageId ? { whatsappKeyId: messageId } : {}) },
  })
}

// Começa o envio em segundo plano (um a cada 30 s). Devolve quantos vão.
export async function enviarOfertas(): Promise<{ total: number; erro?: string }> {
  const plano = await planoDaVolta()
  if (!plano.length) return { total: 0 }
  if (plano.some((p) => p.via === "modelo") && (await situacaoDoModelo()).status !== "APPROVED") {
    return { total: 0, erro: "O modelo da mensagem ainda não foi aprovado pela Meta." }
  }
  if (!(await redis.setNx(TRAVA_ENVIO, "1", Math.ceil((plano.length * INTERVALO_MS) / 1000) + 300))) {
    return { total: 0, erro: "O envio já está em andamento." }
  }
  void (async () => {
    let enviados = 0
    for (const p of plano) {
      try {
        const nome = primeiroNome(p.cliente)
        const texto = CORPO_MODELO.replace("{{1}}", nome).replace("{{2}}", p.horariosTexto[0]).replace("{{3}}", p.horariosTexto[1]).replace("{{4}}", p.horariosTexto[2])
        const envio = p.via === "texto"
          ? await sendText(p.whatsappId, texto)
          : await sendMetaTemplate(p.whatsappId, {
              nome: MODELO_RETORNO, idioma: "pt_BR",
              componentes: [{ type: "body", parameters: [nome, ...p.horariosTexto].map((t) => ({ type: "text", text: t })) }],
            })
        await gravarEnviada(p.contactId, texto, envio.ok, envio.messageId ?? null)
        if (envio.ok) {
          enviados++
          await redis.setex(chaveOferta(p.contactId), RESERVA_S, JSON.stringify({ reminderId: p.reminderId, donoId: p.donoId, horarios: p.horarios, em: Date.now() } satisfies Oferta))
        } else console.error("[volta] envio recusado:", envio.errorMsg)
      } catch (err) {
        console.error("[volta] falhou:", err instanceof Error ? err.message : err)
      }
      await new Promise((r) => setTimeout(r, INTERVALO_MS))
    }
    console.log(`[volta] horários oferecidos a ${enviados} de ${plano.length} clientes`)
    await redis.del(TRAVA_ENVIO)
  })()
  return { total: plano.length }
}

// TESTE INTERNO: manda a oferta só para um número da equipe (que precisa ter escrito para a FRT
// nas últimas 23 h — vai como texto, sem modelo e sem custo). Cria um retorno de teste para quem
// pediu o teste, com 3 horários livres da agenda dele. Nenhum cliente é tocado.
export async function testarOferta(telefone: string, adminId: string): Promise<{ ok: boolean; erro?: string; horarios?: string[] }> {
  const digitos = telefone.replace(/\D/g, "")
  if (digitos.length < 12 || digitos.length > 13) return { ok: false, erro: "Telefone inválido: use 55 + DDD + número." }
  // Celular do Brasil pode estar gravado com ou sem o 9 da frente (55 43 9XXXX-XXXX ou 55 43 XXXX-XXXX):
  // procura as duas formas e fica com o cadastro que tem a mensagem mais recente do número.
  const formas = [digitos]
  if (digitos.length === 13 && digitos[4] === "9") formas.push(digitos.slice(0, 4) + digitos.slice(5))
  if (digitos.length === 12) formas.push(digitos.slice(0, 4) + "9" + digitos.slice(4))
  const candidatos = await prisma.contact.findMany({
    where: { OR: formas.map((f) => ({ whatsappId: `${f}@s.whatsapp.net` })), deletedAt: null },
    select: { id: true, whatsappId: true, messages: { where: { direction: MessageDirection.INBOUND }, orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } } },
  })
  candidatos.sort((a, b) => (b.messages[0]?.createdAt.getTime() ?? 0) - (a.messages[0]?.createdAt.getTime() ?? 0))
  const contato = candidatos[0] ?? null
  if (!contato || !contato.whatsappId.endsWith("@s.whatsapp.net")) return { ok: false, erro: "Esse número ainda não conversou com a FRT. Mande um \"oi\" para o WhatsApp da FRT por ele e tente de novo." }
  const ultima = await prisma.message.findFirst({ where: { contactId: contato.id, direction: MessageDirection.INBOUND }, orderBy: { createdAt: "desc" }, select: { createdAt: true } })
  if (!ultima || Date.now() - ultima.createdAt.getTime() > 23 * 60 * 60 * 1000) return { ok: false, erro: "Mande um \"oi\" para o WhatsApp da FRT por esse número (o teste vai como texto, dentro das 24 h) e tente de novo." }

  const agora = new Date()
  const ferias = await feriasCadastradas()
  const desde = ferias && ferias.volta > agora ? ferias.volta : agora
  const dias = (await getUraConfigCached()).businessHours as Parameters<typeof horariosLivres>[0]
  const ocupados = [
    ...(await prisma.contactReminder.findMany({ where: { userId: adminId, doneAt: null, dueAt: { gte: agora } }, select: { dueAt: true } })).map((r) => r.dueAt),
    ...(await ofertasAtivas()).filter((o) => o.donoId === adminId).flatMap((o) => o.horarios.map((h) => new Date(h))),
  ]
  const livres = horariosLivres(dias, desde, ocupados, 3, 1)
  if (livres.length < 3) return { ok: false, erro: "Não achei 3 horários livres na sua agenda." }
  const lembrete = await prisma.contactReminder.create({
    data: { contactId: contato.id, userId: adminId, dueAt: livres[0], note: `${MARCA_RETORNO} Teste — TESTE INTERNO: oferta de horário (pode concluir depois)` },
  })
  const textos = livres.map(horarioTexto)
  const texto = CORPO_MODELO.replace("{{1}}", "equipe").replace("{{2}}", textos[0]).replace("{{3}}", textos[1]).replace("{{4}}", textos[2])
  const envio = await sendText(contato.whatsappId, texto)
  await gravarEnviada(contato.id, texto, envio.ok, envio.messageId ?? null)
  if (!envio.ok) { await prisma.contactReminder.delete({ where: { id: lembrete.id } }); return { ok: false, erro: envio.errorMsg ?? "O WhatsApp recusou o envio." } }
  await redis.setex(chaveOferta(contato.id), RESERVA_S, JSON.stringify({ reminderId: lembrete.id, donoId: adminId, horarios: livres.map((l) => l.toISOString()), em: Date.now() } satisfies Oferta))
  return { ok: true, horarios: textos }
}

// Mensagem do cliente com oferta aberta: "1", "2" ou "3" no começo → marca o horário escolhido.
// true = era a escolha (já respondida). Outra coisa: segue o atendimento normal (a oferta continua).
export async function receberEscolhaHorario(contato: { id: string; whatsappId: string }, texto: string): Promise<boolean> {
  const bruto = await redis.get(chaveOferta(contato.id))
  if (!bruto) return false
  const m = /^\s*([123])(?:\D|$)|^\s*([123])\uFE0F?\u20E3/.exec(texto)
  if (!m) return false
  let oferta: Oferta
  try { oferta = JSON.parse(bruto) as Oferta } catch { return false }
  const escolhido = oferta.horarios[Number(m[1] ?? m[2]) - 1]
  if (!escolhido) return false
  const quando = new Date(escolhido)
  const lembrete = await prisma.contactReminder.findUnique({ where: { id: oferta.reminderId }, select: { note: true, doneAt: true } })
  await redis.del(chaveOferta(contato.id))
  if (!lembrete || lembrete.doneAt) return false
  const resto = lembrete.note.includes("—") ? lembrete.note.slice(lembrete.note.indexOf("—")) : `— ${lembrete.note.replace(MARCA_RETORNO, "").trim()}`
  await prisma.contactReminder.update({
    where: { id: oferta.reminderId },
    data: { dueAt: quando, note: `${MARCA_RETORNO} Cliente escolheu este horário ${resto}`.slice(0, 1000), cienteAt: null },
  })
  const resposta = `Combinado! ✅ A nossa equipe vai falar com você ${horarioTexto(quando)}. Até lá! 💚`
  const envio = await sendText(contato.whatsappId, resposta)
  await gravarEnviada(contato.id, resposta, envio.ok, envio.messageId ?? null)
  return true
}

// Para a agenda: retornos com horário oferecido aguardando a escolha do cliente.
export async function reservasAbertas(): Promise<Record<string, string[]>> {
  const r: Record<string, string[]> = {}
  for (const o of await ofertasAtivas()) r[o.reminderId] = o.horarios
  return r
}
