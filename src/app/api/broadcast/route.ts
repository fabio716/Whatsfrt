import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getSessionFromRequest } from "@/lib/auth"
import { processCampaign } from "@/lib/campaignQueue"
import { carteiraDoAgente, chaveEmpresa } from "@/lib/broadcastScope"
import { comprovanteValido } from "@/lib/comprovanteUpload"
import { LIMITES_SEGUROS as L, inicioDoDiaBr, ritmoTransmissao } from "@/lib/bloqueioTransmissao"
import type { Prisma } from "@/generated/prisma/client"
import { activeProvider } from "@/lib/whatsapp"
import { listarModelosMeta, preencherModelo } from "@/lib/meta"
import { lerPrecosMeta, estimarCusto } from "@/lib/custoMeta"

// ── GET /api/broadcast — list broadcasts (agents see only their own) ──────────
export async function GET(request: NextRequest): Promise<NextResponse> {
  const session = await getSessionFromRequest(request)
  if (!session) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })

  const isAgent = session.role === "AGENT"

  const campaigns = await prisma.campaign.findMany({
    where: isAgent ? { createdById: session.id } : {},
    orderBy: { createdAt: "desc" },
  })
  const idsCriadores = [...new Set(campaigns.map((c) => c.createdById).filter((v): v is string => Boolean(v)))]
  const criadores = new Map(
    (idsCriadores.length ? await prisma.user.findMany({ where: { id: { in: idsCriadores } }, select: { id: true, name: true } }) : []).map((u) => [u.id, u.name]),
  )

  const ids = campaigns.map((c) => c.id)
  const grouped = ids.length
    ? await prisma.campaignLog.groupBy({
        by: ["campaignId", "status"],
        where: { campaignId: { in: ids } },
        _count: { _all: true },
      })
    : []

  const countsByCampaign = new Map<string, Record<string, number>>()
  for (const g of grouped) {
    const entry = countsByCampaign.get(g.campaignId) ?? {}
    entry[g.status] = g._count._all
    countsByCampaign.set(g.campaignId, entry)
  }

  const result = campaigns.map((c) => {
    const k = countsByCampaign.get(c.id) ?? {}
    const pending = k.PENDING ?? 0
    const failed = k.FAILED ?? 0
    const readCount = k.READ ?? 0
    const deliveredCount = (k.DELIVERED ?? 0) + readCount
    const sentCount = (k.SENT ?? 0) + deliveredCount
    const total = pending + failed + sentCount
    return {
      id: c.id,
      name: c.name,
      messageText: c.messageText,
      mediaUrl: c.mediaUrl,
      mediaType: c.mediaType,
      status: c.status,
      createdAt: c.createdAt,
      createdByName: c.createdById ? (criadores.get(c.createdById) ?? null) : null,
      templateName: c.templateName,
      templateCategory: c.templateCategory,
      estimatedCostUsd: c.estimatedCostUsd,
      approvedAt: c.approvedAt,
      rejectionReason: c.rejectionReason,
      total,
      sent: sentCount,
      delivered: deliveredCount,
      read: readCount,
      failed,
    }
  })

  return NextResponse.json(result)
}

// ── POST /api/broadcast — create & fire ───────────────────────────────────────
type AudienceFilter =
  | { type: "all" }
  | { type: "cooperative"; value: string }
  // Várias empresas (chaveEmpresa() do campo Empresa) e/ou cooperativas de
  // uma vez — recebe quem estiver em qualquer uma delas.
  | { type: "grupos"; empresas?: string[]; cooperativas?: string[] }
  | { type: "agent"; value: string }
  | { type: "manual"; contactIds: string[] }

export async function POST(request: NextRequest): Promise<NextResponse> {
  const session = await getSessionFromRequest(request)
  if (!session) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })

  const isAgent = session.role === "AGENT"

  let body: { name?: string; messageText?: string; filter?: AudienceFilter; mediaUrl?: string; mediaType?: string; comprovante?: string; templateName?: string; templateParams?: unknown; previsao?: boolean }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return NextResponse.json({ error: "Corpo inválido" }, { status: 400 })
  }

  const { name, filter, mediaUrl, mediaType } = body
  let messageText = body.messageText
  const hasMedia = Boolean(mediaUrl && mediaType)

  // ── API oficial da Meta: transmissão só sai com MODELO aprovado ─────────────
  // (fora da janela de 24 h a Meta recusa texto livre). O texto do modelo, já
  // com os campos preenchidos, vira o messageText (histórico do chat).
  let modelo: { nome: string; idioma: string; categoria: string; params: string[] } | null = null
  if (activeProvider() === "meta") {
    if (hasMedia) return NextResponse.json({ error: "Na API oficial, a transmissão usa um modelo aprovado e não leva imagem. Tire o anexo." }, { status: 400 })
    const nomeModelo = typeof body.templateName === "string" ? body.templateName : ""
    if (!nomeModelo) return NextResponse.json({ error: "Escolha um modelo aprovado para a transmissão." }, { status: 400 })
    const { modelos, erro } = await listarModelosMeta()
    const m = modelos.find((x) => x.nome === nomeModelo && x.status === "APPROVED")
    if (!m) return NextResponse.json({ error: erro ?? "Modelo não encontrado ou ainda não aprovado pela Meta." }, { status: 400 })
    const params = (Array.isArray(body.templateParams) ? body.templateParams : []).map((v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 300) : ""))
    if (params.length < m.variaveis || params.slice(0, m.variaveis).some((v) => !v)) {
      return NextResponse.json({ error: `Preencha os ${m.variaveis} campo(s) do modelo.` }, { status: 400 })
    }
    modelo = { nome: m.nome, idioma: m.idioma, categoria: m.categoria, params: params.slice(0, m.variaveis) }
    messageText = preencherModelo(m.corpo, modelo.params)
  }
  // Arquivo só se foi esta pessoa que enviou (comprovante do upload). Sem
  // isso, dava pra apontar pra qualquer arquivo do servidor — anexo de outro
  // cliente, do chat interno — e o sistema o mandava pelo WhatsApp.
  if (hasMedia && !comprovanteValido(session.id, mediaUrl as string, body.comprovante)) {
    return NextResponse.json({ error: "Arquivo inválido. Anexe o arquivo de novo." }, { status: 400 })
  }
  if (!name?.trim() || !filter || (!messageText?.trim() && !hasMedia)) {
    return NextResponse.json({ error: "Nome, destinatários e mensagem (ou imagem) são obrigatórios" }, { status: 400 })
  }

  // ── Build contact query (agents are always scoped to their own contacts) ────
  const baseWhere: Prisma.ContactWhereInput = {
    deletedAt: null,
    // Pediu "SAIR"/"parar" — nunca recebe transmissão.
    optOutAt: null,
    whatsappId: { not: { contains: "@lid" } },
    ...(isAgent ? carteiraDoAgente(session.id) : {}),
  }

  let contactWhere: Prisma.ContactWhereInput = baseWhere
  if (filter.type === "cooperative") {
    contactWhere = { ...baseWhere, cooperativeId: filter.value }
  } else if (filter.type === "grupos") {
    // Empresa é texto digitado à mão (espaços, maiúsculas variam) — compara
    // pela mesma chave normalizada que a tela usou pra montar a lista.
    const empresas = new Set((Array.isArray(filter.empresas) ? filter.empresas : []).map(chaveEmpresa).filter(Boolean))
    const cooperativas = (Array.isArray(filter.cooperativas) ? filter.cooperativas : []).filter((id) => typeof id === "string" && id)
    if (empresas.size === 0 && cooperativas.length === 0) {
      return NextResponse.json({ error: "Marque ao menos uma empresa ou cooperativa" }, { status: 400 })
    }
    const candidatos = await prisma.contact.findMany({
      where: {
        AND: [
          baseWhere,
          { OR: [{ empresa: { not: null } }, ...(cooperativas.length ? [{ cooperativeId: { in: cooperativas } }] : [])] },
        ],
      },
      select: { id: true, empresa: true, cooperativeId: true },
    })
    const ids = candidatos
      .filter((c) => empresas.has(chaveEmpresa(c.empresa)) || (c.cooperativeId !== null && cooperativas.includes(c.cooperativeId)))
      .map((c) => c.id)
    contactWhere = { ...baseWhere, id: { in: ids } }
  } else if (filter.type === "agent") {
    // Only admins may target an arbitrary agent's contacts.
    if (isAgent) return NextResponse.json({ error: "Sem permissão para este filtro" }, { status: 403 })
    contactWhere = { ...baseWhere, ...carteiraDoAgente(filter.value) }
  } else if (filter.type === "manual") {
    if (!Array.isArray(filter.contactIds) || filter.contactIds.length === 0) {
      return NextResponse.json({ error: "Selecione ao menos um contato" }, { status: 400 })
    }
    // The base scope guarantees agents can only ever target their own contacts,
    // so any non-owned ids in the list are silently excluded.
    contactWhere = { ...baseWhere, id: { in: filter.contactIds } }
  }

  let contacts = await prisma.contact.findMany({
    where: contactWhere,
    select: { id: true, name: true },
  })

  if (contacts.length === 0) {
    return NextResponse.json({ error: "Nenhum contato encontrado para o filtro selecionado" }, { status: 400 })
  }

  // ── Limites seguros (sempre) — evitar novo bloqueio do WhatsApp ───────────
  // Só quem mandou mensagem nos últimos 30 dias: número existe e o cliente
  // conhece a empresa — menos falha e menos denúncia.
  const desde = new Date(Date.now() - L.diasConversa * 86_400_000)
  const ativos = await prisma.message.findMany({
    where: { contactId: { in: contacts.map((c) => c.id) }, direction: "INBOUND", createdAt: { gte: desde } },
    distinct: ["contactId"],
    select: { contactId: true },
  })
  const idsAtivos = new Set(ativos.map((m) => m.contactId))
  // Escolha à mão: se tiver alguém que não conversou com a FRT nos últimos
  // 30 dias (ou nunca conversou), BLOQUEIA a transmissão inteira e diz quem é —
  // nada de tirar calado. Ninguém recebe transmissão sem ter falado com a FRT.
  if (filter.type === "manual") {
    const fora = contacts.filter((c) => !idsAtivos.has(c.id))
    if (fora.length > 0) {
      const nomes = fora.slice(0, 10).map((c) => c.name || "sem nome").join(", ") + (fora.length > 10 ? ` e mais ${fora.length - 10}` : "")
      return NextResponse.json({ error: `Transmissão bloqueada: ${fora.length === 1 ? "1 contato não conversou" : `${fora.length} contatos não conversaram`} com a FRT nos últimos ${L.diasConversa} dias (ou nunca conversou) e não pode${fora.length === 1 ? "" : "m"} receber transmissão: ${nomes}. Tire da lista e tente de novo.` }, { status: 400 })
    }
  }
  const antes = contacts.length
  contacts = contacts.filter((c) => idsAtivos.has(c.id))
  if (contacts.length === 0) {
    return NextResponse.json({ error: `As transmissões só vão para clientes que conversaram nos últimos ${L.diasConversa} dias, e nenhum dos ${antes} selecionados se encaixa.` }, { status: 400 })
  }
  if (contacts.length > L.maxPorTransmissao) {
    return NextResponse.json({ error: `Cada transmissão pode ter no máximo ${L.maxPorTransmissao} destinatários (proteção contra bloqueio do WhatsApp). Esta teria ${contacts.length} clientes que conversaram nos últimos ${L.diasConversa} dias${antes > contacts.length ? ` — os outros ${antes - contacts.length} já ficam de fora` : ""}. Divida em partes menores ou escolha menos contatos.` }, { status: 400 })
  }
  // Conta o que JÁ SAIU hoje mais o que ainda está na fila de qualquer transmissão (inclusive de
  // transmissões criadas ontem que continuam enviando hoje).
  const [enviadosHoje, naFila] = await Promise.all([
    prisma.campaignLog.count({ where: { sentAt: { gte: inicioDoDiaBr() } } }),
    prisma.campaignLog.count({ where: { status: "PENDING", campaign: { status: { in: ["PENDING", "PROCESSING"] } } } }),
  ])
  const jaHoje = enviadosHoje + naFila
  const resta = Math.max(0, L.maxPorDia - jaHoje)
  if (contacts.length > resta) {
    return NextResponse.json({ error: resta === 0
      ? `O limite de ${L.maxPorDia} envios de transmissão por dia já foi atingido. Tente amanhã.`
      : `Hoje ainda cabem só ${resta} envios de transmissão (limite de ${L.maxPorDia} por dia). Esta teria ${contacts.length}.` }, { status: 400 })
  }

  // ── Previsão de custo (preço da Meta por mensagem entregue) ─────────────────
  const precos = await lerPrecosMeta()
  const custo = estimarCusto(precos, modelo?.categoria ?? "MARKETING", contacts.length)
  // Só a previsão, para a tela mostrar antes de confirmar — nada é criado.
  if (body.previsao) {
    return NextResponse.json({ destinatarios: contacts.length, estimatedCostUsd: custo, categoria: modelo?.categoria ?? "MARKETING", precisaAprovacao: isAgent })
  }

  // Vendedora: fica aguardando o administrador aprovar. Admin: já sai aprovada.
  const aguardando = isAgent
  const ritmo = ritmoTransmissao()
  const campaign = await prisma.campaign.create({
    data: {
      name: name.trim(),
      messageText: messageText?.trim() ?? "",
      mediaUrl: hasMedia ? mediaUrl : null,
      mediaType: hasMedia ? mediaType : null,
      status: aguardando ? "AWAITING_APPROVAL" : "PENDING",
      estimatedCostUsd: custo,
      ...(aguardando ? {} : { approvedById: session.id, approvedAt: new Date() }),
      ...(modelo ? { templateName: modelo.nome, templateLang: modelo.idioma, templateCategory: modelo.categoria, templateParams: modelo.params } : {}),
      createdById: session.id,
      delayMin: ritmo.delayMin,
      delayMax: ritmo.delayMax,
      ...(ritmo.maxPorHora ? { maxPerHour: ritmo.maxPorHora } : {}),
      logs: {
        createMany: { data: contacts.map((c) => ({ contactId: c.id, status: "PENDING" })) },
      },
    },
    select: { id: true, name: true, status: true, createdAt: true },
  })

  // Fire-and-forget (só a que já está aprovada)
  if (!aguardando) processCampaign(campaign.id).catch((e: unknown) => console.error("[broadcast fire]", e))

  return NextResponse.json({ ...campaign, total: contacts.length, sent: 0, estimatedCostUsd: custo }, { status: 201 })
}
