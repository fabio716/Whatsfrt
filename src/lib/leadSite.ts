// ═══════════════════════════════════════════════════════════════════════════
// Cliente que veio do SITE pelo MAX ("Vim do site da FRT (conversei com o MAX)").
// No horário de atendimento ele NÃO passa pelo menu da URA: vai direto para a
// próxima vendedora do rodízio, que recebe a TELA TRAVADA ("atender agora").
// Ela atende ou transfere para outra vendedora. Sem resposta em 5 min, o
// sistema passa sozinho para a próxima (o cliente quer comprar: não pode esfriar).
// Sempre rodízio: a carteira não segura o cliente do site.
// Fora do horário quem conversa é o atendente virtual (MAX), que agenda o retorno
// no rodízio; a vendedora vê a agenda ao abrir e pode transferir.
// ═══════════════════════════════════════════════════════════════════════════
import { prisma } from "@/lib/prisma"
import { redis } from "@/lib/redis"
import { assignAgent } from "@/lib/serviceTracking"
import { broadcastToUsers } from "@/lib/sse-emitter"
import { sendPushToUsers } from "@/lib/push"
import { sendTextOk } from "@/lib/whatsapp"
import { idsOnline } from "@/lib/presence"
import { equipeAtendendoAgora, proximaVendedora } from "@/lib/atendenteVirtual"
import { findOrCreateContact } from "@/lib/contactLookup"
import { enviarEmail } from "@/lib/email"

export const MARCA_LEAD = "🔥 CLIENTE DO SITE"
export const ESPERA_LEAD_MIN = 3
export const MARCA_PROPOSTA = "📝 PROPOSTA PEDIDA NO SITE"

export function ehLeadDoSite(texto: string): boolean {
  return /vim do site da frt/i.test(texto)
}

// Próxima do rodízio para cliente do site: prefere quem está ONLINE (sistema aberto e à
// vista) e pula quem já tentou. null = todas já tentaram (aí vai para o administrador).
export async function escolherVendedora(jaTentaram: Set<string>): Promise<string | null> {
  const online = await idsOnline()
  const vistas: string[] = []
  for (let i = 0; i < 24; i++) {
    const id = await proximaVendedora()
    if (!id) return null
    if (vistas.includes(id)) break // deu a volta no rodízio
    vistas.push(id)
    if (!jaTentaram.has(id) && online.has(id)) return id
  }
  return vistas.find((id) => !jaTentaram.has(id)) ?? null
}

// Entrega ao(s) administrador(es) quando nenhuma vendedora respondeu (tela travada para eles).
async function entregarAoAdmin(contactId: string, anterior: string | null, nota: string): Promise<string | null> {
  const admins = await prisma.user.findMany({ where: { role: "ADMIN", isActive: true }, select: { id: true }, orderBy: { createdAt: "asc" } })
  if (admins.length === 0) return null
  await assignAgent(contactId, admins[0].id)
  const contato = await prisma.contact.findUnique({ where: { id: contactId }, select: { name: true } })
  const aviso = `${nota.split(" ⚠️")[0]} ⚠️ Nenhuma vendedora respondeu a tempo: veio para a administração.`
  for (const a of admins) await prisma.contactReminder.create({ data: { contactId, userId: a.id, dueAt: new Date(), note: aviso } })
  broadcastToUsers([...admins.map((a) => a.id), ...(anterior ? [anterior] : [])], {
    type: "contact_transfer",
    data: { contactId, contactName: contato?.name ?? "Cliente", toUserId: admins[0].id, fromUserId: anterior, byName: "MAX" },
  })
  void sendPushToUsers(admins.map((a) => a.id), { title: "⚠️ Cliente do site sem atendimento", body: `${contato?.name ?? "Cliente"}: nenhuma vendedora respondeu. Veio para você.`, tag: `lead-adm-${contactId}`, url: `/admin/chats?contact=${contactId}` })
  return admins[0].id
}

// Próxima vendedora do rodízio que não seja quem está recusando/sem resposta.
export async function outraVendedora(excluir: string): Promise<string | null> {
  for (let i = 0; i < 8; i++) {
    const id = await proximaVendedora()
    if (!id) return null
    if (id !== excluir) return id
  }
  return null
}

async function entregar(contactId: string, vendedoraId: string, anterior: string | null, nota: string): Promise<void> {
  await assignAgent(contactId, vendedoraId)
  const contato = await prisma.contact.findUnique({ where: { id: contactId }, select: { name: true } })
  // Lembrete "agora" sem ciência → a tela da vendedora trava (RetornosObrigatorio).
  await prisma.contactReminder.create({ data: { contactId, userId: vendedoraId, dueAt: new Date(), note: nota } })
  broadcastToUsers([vendedoraId, ...(anterior ? [anterior] : [])], {
    type: "contact_transfer",
    data: { contactId, contactName: contato?.name ?? "Cliente", toUserId: vendedoraId, fromUserId: anterior, byName: "MAX" },
  })
  void sendPushToUsers([vendedoraId], {
    title: "🔥 Cliente do site para atender AGORA",
    body: `${contato?.name ?? "Cliente"} veio do site e quer comprar.`,
    tag: `lead-${contactId}`,
    url: `/admin/chats?contact=${contactId}`,
  })
}

// Chegou a primeira mensagem do site, no horário: distribui. true = tratado (a URA não entra).
// Sempre rodízio, mesmo para cliente de carteira (a vendedora anterior perde a conversa).
export async function distribuirLeadDoSite(contato: { id: string; whatsappId: string; assignedUserId?: string | null }, texto: string): Promise<boolean> {
  const vendedora = await escolherVendedora(new Set())
  if (!vendedora) return false
  const anterior = contato.assignedUserId && contato.assignedUserId !== vendedora ? contato.assignedUserId : null
  const resumo = texto.replace(/^.*?conversei com o MAX\)\.?\s*/i, "").trim().slice(0, 300)
  await entregar(contato.id, vendedora, anterior, `${MARCA_LEAD} — quer comprar, atender AGORA.${resumo ? ` ${resumo}` : ""}`)
  const nome = (await prisma.user.findUnique({ where: { id: vendedora }, select: { name: true } }))?.name.split(/\s+/)[0]
  await sendTextOk(contato.whatsappId, `Oi! 😊 Recebi seu contato do site.${nome ? ` A ${nome}` : " Nossa equipe"} já vai te atender por aqui!`)
  return true
}

// Passa o retorno/cliente para outra vendedora (a pessoa pediu, ou não respondeu a tempo).
export async function transferirRetorno(reminderId: string, deQuem: string, motivo: "pedido" | "sem_resposta"): Promise<string | null> {
  const r = await prisma.contactReminder.findFirst({
    where: { id: reminderId, userId: deQuem, doneAt: null },
    select: { id: true, contactId: true, note: true, dueAt: true, contact: { select: { assignedUserId: true } } },
  })
  if (!r) return null
  const doSite = r.note.startsWith(MARCA_LEAD) || r.note.startsWith(MARCA_PROPOSTA)
  let nova: string | null
  if (doSite) {
    // Quem já recebeu este cliente nas últimas 3 h não recebe de novo; todas tentaram → administração.
    const tentativas = await prisma.contactReminder.findMany({
      where: { contactId: r.contactId, createdAt: { gt: new Date(Date.now() - 3 * 3600_000) }, OR: [{ note: { startsWith: MARCA_LEAD } }, { note: { startsWith: MARCA_PROPOSTA } }] },
      select: { userId: true },
    })
    nova = await escolherVendedora(new Set([deQuem, ...tentativas.map((t) => t.userId)]))
  } else {
    nova = await outraVendedora(deQuem)
  }
  const quem = (await prisma.user.findUnique({ where: { id: deQuem }, select: { name: true } }))?.name.split(/\s+/)[0] ?? "colega"
  if (!nova) {
    if (!doSite) return null
    await prisma.contactReminder.update({ where: { id: r.id }, data: { doneAt: new Date(), relato: motivo === "pedido" ? `Transferido por ${quem}: nenhuma outra vendedora disponível, foi para a administração.` : `Sem resposta de ${quem} em ${ESPERA_LEAD_MIN} min e nenhuma vendedora disponível: foi para a administração.` } })
    return entregarAoAdmin(r.contactId, deQuem, r.note)
  }
  await prisma.contactReminder.update({
    where: { id: r.id },
    data: { doneAt: new Date(), relato: motivo === "pedido" ? `Transferido por ${quem} para outra vendedora.` : `Sem resposta de ${quem} em ${ESPERA_LEAD_MIN} min: passou para a próxima do rodízio.` },
  })
  if (doSite || r.contact.assignedUserId === deQuem) {
    await entregar(r.contactId, nova, deQuem, r.note)
  } else {
    // Retorno agendado (fora do horário): só troca a dona do agendamento.
    await prisma.contactReminder.create({ data: { contactId: r.contactId, userId: nova, dueAt: r.dueAt, note: r.note } })
    void sendPushToUsers([nova], { title: "Retorno transferido para você", body: `${quem} passou um retorno agendado para você.`, tag: `retorno-${r.contactId}`, url: `/admin/chats?contact=${r.contactId}` })
  }
  return nova
}

// Cliente do site esperando há mais de 3 min sem a vendedora confirmar: próxima do rodízio
// (pedido de proposta também, a partir do horário em que entrou na agenda). Administrador não é escalado.
export async function escalarLeadsParados(): Promise<void> {
  const trava = await redis.incr("lead-site:escalar")
  if (trava === 1) await redis.expire("lead-site:escalar", 30)
  if (trava > 1) return
  const limite = new Date(Date.now() - ESPERA_LEAD_MIN * 60_000)
  const parados = await prisma.contactReminder.findMany({
    where: {
      doneAt: null, cienteAt: null, createdAt: { lt: limite }, dueAt: { lt: limite }, user: { role: "AGENT" },
      OR: [{ note: { startsWith: MARCA_LEAD } }, { note: { startsWith: MARCA_PROPOSTA } }],
    },
    select: { id: true, userId: true }, take: 10,
  })
  for (const p of parados) await transferirRetorno(p.id, p.userId, "sem_resposta").catch(() => null)
}

// ─── Proposta pedida no site (formulário opcional, com consentimento) ───────
export interface PedidoProposta { nome: string; telefone: string; email: string; empresa: string; resumo: string }

// Telefone BR → "55DDDNUMERO". null = inválido.
export function telefoneBr(bruto: string): string | null {
  let d = bruto.replace(/\D/g, "")
  if (d.length === 10 || d.length === 11) d = "55" + d
  return /^55\d{10,11}$/.test(d) ? d : null
}

// Grava o cliente (com o consentimento nas notas) e entrega o pedido para a próxima
// vendedora do rodízio. No horário: tela travada agora. Fora: agenda para a volta.
export async function registrarProposta(p: PedidoProposta, ip: string): Promise<{ vendedora: string | null }> {
  const fone = telefoneBr(p.telefone)
  if (!fone) throw new Error("telefone")
  const contato = await findOrCreateContact(`${fone}@s.whatsapp.net`, { fallbackName: p.nome })
  const quando = new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })
  const linha = `[${quando}] Pediu PROPOSTA no site (MAX). Nome: ${p.nome}${p.email ? ` · E-mail: ${p.email}` : ""}${p.empresa ? ` · Empresa: ${p.empresa}` : ""}. Interesse: ${p.resumo || "—"}. CONSENTIU ser contatado por WhatsApp/e-mail para esta proposta (formulário do site, IP ${ip.slice(0, 45)}).`
  const atual = await prisma.contact.findUnique({ where: { id: contato.id }, select: { notes: true, empresa: true, name: true } })
  await prisma.contact.update({
    where: { id: contato.id },
    data: {
      notes: `${atual?.notes ? `${atual.notes}\n` : ""}${linha}`.slice(-20_000),
      ...(p.empresa && !atual?.empresa ? { empresa: p.empresa } : {}),
      // Nome que o próprio cliente digitou vale mais que o telefone formatado.
      ...(atual && (/^\+?\d[\d\s-]+$/.test(atual.name) || atual.name.includes("@")) ? { name: p.nome } : {}),
    },
  })
  const vendedora = await escolherVendedora(new Set())
  if (!vendedora) return { vendedora: null }
  const equipe = await equipeAtendendoAgora()
  const nota = `${MARCA_PROPOSTA} — ${p.nome}${p.empresa ? ` (${p.empresa})` : ""} quer uma proposta especial. Interesse: ${p.resumo || "ver notas do cliente"}. Contato: WhatsApp +${fone}${p.email ? ` · e-mail ${p.email}` : ""}. Envie a proposta por e-mail ou WhatsApp.`
  await prisma.contactReminder.create({ data: { contactId: contato.id, userId: vendedora, dueAt: equipe.online || !equipe.inicio ? new Date() : equipe.inicio, note: nota } })
  void sendPushToUsers([vendedora], { title: "📝 Proposta pedida no site", body: `${p.nome} quer uma proposta especial.`, tag: `proposta-${contato.id}`, url: `/admin/chats?contact=${contato.id}` })
  // E-mail para a vendedora da vez e para os administradores (se o SMTP estiver configurado).
  const [dona, admins] = await Promise.all([
    prisma.user.findUnique({ where: { id: vendedora }, select: { name: true, email: true, emailAvisos: true } }),
    prisma.user.findMany({ where: { role: "ADMIN", isActive: true }, select: { email: true, emailAvisos: true } }),
  ])
  const extra = (process.env.EMAIL_AVISOS_ADMIN ?? "").split(/[,;\s]+/).filter(Boolean)
  const site = process.env.APP_URL?.replace(/\/$/, "") || "https://frtwhats.com"
  void enviarEmail(
    [dona?.emailAvisos || dona?.email || "", ...admins.map((a) => a.emailAvisos || a.email), ...extra],
    `📝 Proposta pedida no site: ${p.nome}${p.empresa ? ` (${p.empresa})` : ""}`,
    `Olá! O MAX recebeu um pedido de PROPOSTA ESPECIAL no site.\n\n` +
    `Cliente: ${p.nome}${p.empresa ? `\nEmpresa: ${p.empresa}` : ""}\nWhatsApp: +${fone}${p.email ? `\nE-mail: ${p.email}` : ""}\n` +
    `Interesse: ${p.resumo || "—"}\n\n` +
    `Vendedora da vez (rodízio): ${dona?.name ?? "—"}\n` +
    `${equipe.online ? "Atender AGORA." : `Equipe fora: retorno agendado para ${equipe.volta || "a volta da equipe"}.`}\n\n` +
    `Abrir no FRTWhats: ${site}/admin/chats?contact=${contato.id}\n\n` +
    `O cliente autorizou o contato por WhatsApp/e-mail para esta proposta (formulário do site).`,
  )
  return { vendedora }
}

// ─── Pedido de preço só com e-mail (cliente saindo do site, sem WhatsApp) ────
// O FRTWhats não cria cliente sem WhatsApp: o pedido fica numa lista (painel do Rodízio)
// e vai por e-mail para a vendedora da vez e os administradores.
export const ID_LEADS_EMAIL = "site_leads_email"
export interface LeadEmail { quando: string; nome: string; email: string; empresa: string; resumo: string; vendedora: string }

export async function registrarLeadEmail(p: { nome: string; email: string; empresa: string; resumo: string }, ip: string): Promise<void> {
  const vendedoraId = await escolherVendedora(new Set())
  const [dona, admins] = await Promise.all([
    vendedoraId ? prisma.user.findUnique({ where: { id: vendedoraId }, select: { name: true, email: true, emailAvisos: true } }) : null,
    prisma.user.findMany({ where: { role: "ADMIN", isActive: true }, select: { id: true, email: true, emailAvisos: true } }),
  ])
  const lead: LeadEmail = { quando: new Date().toISOString(), nome: p.nome, email: p.email, empresa: p.empresa, resumo: p.resumo, vendedora: dona?.name ?? "" }
  const atual = await prisma.aiKnowledge.findUnique({ where: { id: ID_LEADS_EMAIL }, select: { content: true } })
  let lista: LeadEmail[] = []
  try { lista = JSON.parse(atual?.content || "[]") } catch { lista = [] }
  const content = JSON.stringify([lead, ...lista].slice(0, 300))
  await prisma.aiKnowledge.upsert({ where: { id: ID_LEADS_EMAIL }, create: { id: ID_LEADS_EMAIL, content, updatedBy: `site (IP ${ip.slice(0, 45)})` }, update: { content, updatedBy: `site (IP ${ip.slice(0, 45)})` } })
  void sendPushToUsers([...(vendedoraId ? [vendedoraId] : []), ...admins.map((a) => a.id)], { title: "💌 Pedido de preço especial no site", body: `${p.nome} (${p.email}) deixou o e-mail.`, tag: `lead-email-${Date.now()}`, url: "/admin/max/rodizio" })
  void enviarEmail(
    [dona?.emailAvisos || dona?.email || "", ...admins.map((a) => a.emailAvisos || a.email)],
    `💌 Pedido de preço especial no site: ${p.nome}`,
    `O cliente saiu do site e deixou o e-mail com o MAX para receber um preço super especial.\n\n` +
    `Nome: ${p.nome}\nE-mail: ${p.email}${p.empresa ? `\nEmpresa: ${p.empresa}` : ""}\nInteresse: ${p.resumo || "—"}\n\n` +
    `Vendedora da vez (rodízio): ${dona?.name ?? "—"}\n\n` +
    `O cliente autorizou o contato por e-mail para este preço (formulário do site).`,
  )
}
