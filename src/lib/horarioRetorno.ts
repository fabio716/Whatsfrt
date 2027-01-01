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
// (ninguém recebe o mesmo horário de outro). O cliente responde de 1 a 6 e o retorno muda
// sozinho para o horário escolhido. Reserva sem resposta cai em 48 h.
// Envio: um cliente a cada 30 s. Quem falou com a FRT nas últimas 23 h recebe texto; os demais,
// o modelo aprovado da Meta (fora da janela de 24 h, a Meta só aceita modelo).

export const MODELO_RETORNO = "frt_retorno_horario_v2"
const CORPO_MODELO =
  "Olá, {{1}}! Aqui é a FRT 😊 Voltamos das férias e queremos cuidar do seu atendimento. " +
  "Qual horário fica melhor para a nossa equipe falar com você na {{2}}?\n\n" +
  "De manhã:\n1️⃣ {{3}}\n2️⃣ {{4}}\n3️⃣ {{5}}\n\nÀ tarde:\n4️⃣ {{6}}\n5️⃣ {{7}}\n6️⃣ {{8}}\n\nÉ só responder com o número."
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
  const porContato = new Map<string, Oferta>()
  for (const k of (await redis.keys("av:oferta:*")).slice(0, 2000)) {
    try { const o = JSON.parse((await redis.get(k)) ?? "null") as Oferta | null; if (o) porContato.set(k.slice("av:oferta:".length), o) } catch { /* pula */ }
  }
  if (!porContato.size) return lista
  // Oferta cuja mensagem a Meta RECUSOU (ex.: problema de pagamento da conta) não conta:
  // o cliente não recebeu, então libera a reserva e ele volta para o próximo envio.
  const ultimas = await prisma.message.findMany({
    where: {
      contactId: { in: [...porContato.keys()] },
      direction: MessageDirection.OUTBOUND,
      body: { contains: "Voltamos das férias e queremos cuidar do seu atendimento" },
    },
    orderBy: { createdAt: "desc" },
    select: { contactId: true, status: true },
  })
  const statusUltima = new Map<string, MessageStatus>()
  for (const m of ultimas) if (!statusUltima.has(m.contactId)) statusUltima.set(m.contactId, m.status)
  for (const [contactId, o] of porContato) {
    if (statusUltima.get(contactId) === MessageStatus.FAILED) await redis.del(chaveOferta(contactId))
    else lista.push(o)
  }
  return lista
}

// Dos horários livres (em ordem), escolhe 6 no MESMO DIA: 3 de MANHÃ e 3 à TARDE, no primeiro dia
// da agenda que tiver os 6 livres. Assim o cliente tem opção e ninguém pega horário de outro.
const horaBR = (d: Date) => (d.getUTCHours() + 21) % 24
const diaBR = (d: Date) => new Date(d.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10)
function variados(livres: Date[]): Date[] {
  const porDia = new Map<string, Date[]>()
  for (const d of livres) porDia.set(diaBR(d), [...(porDia.get(diaBR(d)) ?? []), d])
  for (const lista of porDia.values()) {
    const manha = lista.filter((d) => horaBR(d) < 12).slice(0, 3)
    const tarde = lista.filter((d) => horaBR(d) >= 12).slice(0, 3)
    if (manha.length === 3 && tarde.length === 3) return [...manha, ...tarde]
  }
  return []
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
  // Horários COMBINADOS em conflito (mesma pessoa, 2+ clientes no mesmo horário — vieram de antes dos
  // horários livres): em cada horário um cliente FICA (quem escolheu > URGENTE > quem combinou
  // primeiro) e os outros entram na oferta para escolher de novo.
  const marcados = await prisma.contactReminder.findMany({
    where: {
      doneAt: null, dueAt: { gte: agora }, contact: { deletedAt: null },
      OR: [{ note: { startsWith: `${MARCA_RETORNO} Cliente pediu contato neste horário` } }, { note: { startsWith: `${MARCA_RETORNO} Cliente escolheu este horário` } }],
    },
    orderBy: { createdAt: "asc" },
    select: {
      id: true, note: true, userId: true, dueAt: true, user: { select: { name: true, isActive: true } },
      contact: { select: { id: true, name: true, whatsappId: true } },
    },
  })
  const grupos = new Map<string, typeof marcados>()
  for (const m of marcados) {
    const chave = `${m.userId}|${Math.round(m.dueAt.getTime() / (15 * 60_000))}`
    grupos.set(chave, [...(grupos.get(chave) ?? []), m])
  }
  const emConflito: typeof pendentes = []
  for (const g of grupos.values()) {
    if (g.length < 2) continue
    const peso = (m: (typeof g)[number]) => (m.note.includes("Cliente escolheu este horário") ? 2 : /URGENTE/i.test(m.note) ? 1 : 0)
    const ordenados = [...g].sort((a, b) => peso(b) - peso(a))
    for (const m of ordenados.slice(1)) if (!m.note.includes("Cliente escolheu este horário")) emConflito.push(m)
  }

  const ativas = await ofertasAtivas()
  const jaOfertados = new Set(ativas.map((o) => o.reminderId))
  // Quem JÁ recebeu a oferta nos últimos 30 dias nunca recebe de novo (a reserva de 48 h vence,
  // mas a mensagem fica registrada): reenviar incomoda o cliente e arrisca o número.
  const candidatos = [...pendentes, ...emConflito]
  const jaRecebeu = new Set(
    candidatos.length
      ? (await prisma.message.findMany({
          where: {
            contactId: { in: candidatos.map((c) => c.contact.id) },
            direction: MessageDirection.OUTBOUND,
            body: { contains: "Voltamos das férias e queremos cuidar do seu atendimento" },
            createdAt: { gte: new Date(agora.getTime() - 30 * 24 * 60 * 60 * 1000) },
            status: { not: MessageStatus.FAILED }, // recusada pela Meta = o cliente não recebeu
            NOT: { body: { startsWith: "Olá, equipe!" } }, // o teste interno não conta
          },
          select: { contactId: true },
        })).map((m) => m.contactId)
      : [],
  )
  const alvo = candidatos.filter((p) => p.user.isActive && p.contact.whatsappId.endsWith("@s.whatsapp.net") && !jaOfertados.has(p.id) && !jaRecebeu.has(p.contact.id))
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
    const livres = variados(horariosLivres(dias, desde, ocupados.get(p.userId) ?? [], 120, 1))
    if (livres.length < 6) continue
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
    exemplos: ["Maria", "segunda-feira 04/01", "08:00", "08:30", "09:00", "13:00", "13:30", "14:00"],
  })
}

// Monta o texto do modelo: dia + 6 horas (3 de manhã, 3 à tarde).
const horaTxt = (d: Date) => `${String(horaBR(d)).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`
function diaTxt(d: Date): string {
  return horarioTexto(d).replace(/ às .*/, "") // "segunda-feira 04/01"
}
function variaveisDoModelo(nome: string, horarios: Date[]): string[] {
  return [nome, diaTxt(horarios[0]), ...horarios.map(horaTxt)]
}
function montarTexto(vars: string[]): string {
  return vars.reduce((t, v, i) => t.replace(`{{${i + 1}}}`, v), CORPO_MODELO)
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
        const vars = variaveisDoModelo(nome, p.horarios.map((h) => new Date(h)))
        const texto = montarTexto(vars)
        const envio = p.via === "texto"
          ? await sendText(p.whatsappId, texto)
          : await sendMetaTemplate(p.whatsappId, {
              nome: MODELO_RETORNO, idioma: "pt_BR",
              componentes: [{ type: "body", parameters: vars.map((t) => ({ type: "text", text: t })) }],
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
  const livres = variados(horariosLivres(dias, desde, ocupados, 120, 1))
  if (livres.length < 6) return { ok: false, erro: "Não achei um dia com 3 horários livres de manhã e 3 à tarde na sua agenda." }
  const lembrete = await prisma.contactReminder.create({
    data: { contactId: contato.id, userId: adminId, dueAt: livres[0], note: `${MARCA_RETORNO} Teste — TESTE INTERNO: oferta de horário (pode concluir depois)` },
  })
  const textos = livres.map(horarioTexto)
  const texto = montarTexto(variaveisDoModelo("equipe", livres))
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
  const m = /^\s*([1-6])(?:\D|$)|^\s*([1-6])\uFE0F?\u20E3/.exec(texto)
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

// Enquanto o cliente não escolhe, o retorno fica PROVISORIAMENTE no 1º horário reservado para ele
// (exclusivo dele: não bate com ninguém) — e não no horário antigo, que podia estar amontoado.
// Roda a cada minuto (junto do aviso de retornos); só mexe em quem está fora desse horário.
export async function sincronizarHorariosProvisorios(): Promise<void> {
  for (const o of await ofertasAtivas()) {
    const primeiro = o.horarios[0] ? new Date(o.horarios[0]) : null
    if (!primeiro) continue
    await prisma.contactReminder.updateMany({
      where: { id: o.reminderId, doneAt: null, NOT: { dueAt: primeiro } },
      data: { dueAt: primeiro, notifiedAt: null, escalonadoAt: null },
    })
  }
}

// Para a agenda: retornos com horário oferecido aguardando a escolha do cliente.
export async function reservasAbertas(): Promise<Record<string, string[]>> {
  const r: Record<string, string[]> = {}
  for (const o of await ofertasAtivas()) r[o.reminderId] = o.horarios
  return r
}
