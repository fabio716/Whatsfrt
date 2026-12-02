// ═══════════════════════════════════════════════════════════════════════════
// Service Tracking — gerencia transições do chatStatus e cria ServiceSessions.
// Esses helpers existem para que toda mudança de status passe pelo mesmo
// lugar e os timestamps fiquem consistentes (espera, atendimento, fim).
// ═══════════════════════════════════════════════════════════════════════════

import { prisma } from "@/lib/prisma"
import { ChatStatus, Department } from "@/generated/prisma/enums"

// Roteamento da URA: dado um departamento alvo, escolhe o agente menos
// carregado (menos contatos IN_SERVICE no momento) que esteja ativo e
// pertença ao departamento. Sem ninguém no setor → fallback pra qualquer
// AGENT ativo (melhor entregar que perder o contato na fila invisível).
// Sem ninguém ativo no sistema → retorna null e quem chamou mantém em
// WAITING_AGENT pro admin assumir.
export async function pickAgentForDepartment(
  targetDepartment: string,
): Promise<string | null> {
  const validDept = Object.values(Department).includes(
    targetDepartment as Department,
  )
    ? (targetDepartment as Department)
    : null

  const candidates = await prisma.user.findMany({
    where: {
      role: "AGENT",
      isActive: true,
      ...(validDept ? { department: validDept } : {}),
    },
    select: {
      id: true,
      _count: { select: { assignedContacts: { where: { chatStatus: ChatStatus.IN_SERVICE } } } },
    },
  })

  if (candidates.length === 0 && validDept) {
    // Fallback: nenhum agente naquele setor — pega qualquer AGENT ativo.
    const fallback = await prisma.user.findMany({
      where: { role: "AGENT", isActive: true },
      select: {
        id: true,
        _count: { select: { assignedContacts: { where: { chatStatus: ChatStatus.IN_SERVICE } } } },
      },
    })
    if (fallback.length === 0) return null
    fallback.sort((a, b) => a._count.assignedContacts - b._count.assignedContacts)
    return fallback[0].id
  }

  if (candidates.length === 0) return null
  candidates.sort((a, b) => a._count.assignedContacts - b._count.assignedContacts)
  return candidates[0].id
}

// Chamado quando a URA decide que o contato precisa de agente humano.
// Marca o contato como WAITING_AGENT e opcionalmente registra qual setor
// ele escolheu na URA. pendingDepartment eh usado pela pagina Fila de espera
// pra filtrar quais agentes veem o contato.
export async function markWaitingForAgent(
  contactId: string,
  pendingDepartment?: string,
): Promise<void> {
  await prisma.contact.update({
    where: { id: contactId },
    data: {
      chatStatus: ChatStatus.WAITING_AGENT,
      waitingAgentSince: new Date(),
      ...(pendingDepartment ? { pendingDepartment } : {}),
    },
  })
}

// Chamado quando um agente assume o contato (botão "Assumir" no chat).
// Cria a ServiceSession que vai durar até "encerrar".
export async function assignAgent(
  contactId: string,
  agentId: string,
): Promise<{ sessionId: string }> {
  const contact = await prisma.contact.findUnique({
    where: { id: contactId },
    select: { waitingAgentSince: true, chatStatus: true },
  })
  if (!contact) throw new Error("Contact not found")

  const now = new Date()
  // Se o contato nunca passou por WAITING_AGENT (ex: agente assumiu direto
  // um contato IDLE/importado), o "waitingFrom" é o próprio "now" — espera 0.
  const waitingFrom = contact.waitingAgentSince ?? now

  const session = await prisma.serviceSession.create({
    data: {
      contactId,
      agentId,
      waitingFrom,
      startedAt: now,
    },
    select: { id: true },
  })

  await prisma.contact.update({
    where: { id: contactId },
    data: {
      assignedUserId: agentId,
      lastAgentUserId: agentId, // nunca zerado — garante o histórico visível
      chatStatus: ChatStatus.IN_SERVICE,
      inServiceSince: now,
      pendingDepartment: null,
    },
  })

  return { sessionId: session.id }
}

// Encerra a session ativa do contato. Idempotente — se já estiver encerrada,
// retorna a existente sem mudar nada.
export async function endActiveSession(
  contactId: string,
  opts: { autoEnded?: boolean } = {},
): Promise<{ session: { id: string; agentId: string } | null }> {
  const active = await prisma.serviceSession.findFirst({
    where: { contactId, endedAt: null },
    orderBy: { startedAt: "desc" },
    select: { id: true, agentId: true },
  })

  if (!active) return { session: null }

  await prisma.serviceSession.update({
    where: { id: active.id },
    data: {
      endedAt: new Date(),
      autoEnded: opts.autoEnded ?? false,
    },
  })

  return { session: active }
}

// Marca que pedimos a nota — entra em AWAITING_RATING. Próxima mensagem
// inbound do contato é interpretada como nota.
export async function markAwaitingRating(
  contactId: string,
  sessionId: string,
): Promise<void> {
  const now = new Date()
  await prisma.$transaction([
    prisma.serviceSession.update({
      where: { id: sessionId },
      data: { ratingRequestedAt: now },
    }),
    prisma.contact.update({
      where: { id: contactId },
      data: {
        chatStatus: ChatStatus.AWAITING_RATING,
      },
    }),
  ])
}

// Motivos de uma nota baixa. Só ATENDIMENTO (e OUTRO / não informado) contam para quem atendeu.
export const MOTIVOS_NOTA = {
  ATENDIMENTO: "O atendimento (demora, atenção ou clareza)",
  PRODUTO: "Produto ou peça em falta",
  PRECO: "Preço ou condição de pagamento",
  PRAZO: "Prazo de entrega ou do conserto",
  OUTRO: "Outro motivo",
} as const
export type MotivoNota = keyof typeof MOTIVOS_NOTA
export const ORDEM_MOTIVOS: MotivoNota[] = ["ATENDIMENTO", "PRODUTO", "PRECO", "PRAZO", "OUTRO"]
// Motivos que NÃO são sobre o trabalho de quem atendeu.
export const MOTIVOS_FORA_DO_ATENDENTE: MotivoNota[] = ["PRODUTO", "PRECO", "PRAZO"]
export const NOTA_BAIXA_ATE = 3

// ─── Pesquisa de satisfação: 3 perguntas + mensagem opcional ────────────────
// 1) o ATENDENTE (nota 1-5)   2) o TEMPO de atendimento (nota 1-5)   3) foi RESOLVIDO?
// 4) quer deixar uma mensagem? Separar as três coisas é o que impede que "não tinha a peça"
// vire nota baixa para quem atendeu.
export type EtapaPesquisa = "TEMPO" | "RESOLVIDO" | "MENSAGEM"
export const RESOLVIDO_ROTULO = { SIM: "Sim", PARTE: "Em parte", NAO: "Não" } as const
export type Resolvido = keyof typeof RESOLVIDO_ROTULO

export const PERGUNTA_ATENDENTE = (nome: string | null) => `🙏 Obrigado pelo contato! Antes de finalizar, são 3 perguntas rápidas.

*1 de 3 — O atendente.* De 1 a 5, como foi o atendimento${nome ? ` de ${nome}` : ""} (atenção, educação e clareza)?

1 - Muito ruim
2 - Ruim
3 - Regular
4 - Bom
5 - Excelente

Responda apenas o número.`
export const PERGUNTA_TEMPO = `*2 de 3 — O tempo.* De 1 a 5, como foi o tempo de atendimento (espera e agilidade)?

1 - Muito demorado
2 - Demorado
3 - Regular
4 - Rápido
5 - Muito rápido

Responda apenas o número.`
export const PERGUNTA_RESOLVIDO = `*3 de 3 — O resultado.* O que você precisava foi resolvido?

1 - Sim
2 - Em parte
3 - Não

Responda apenas o número.`
export const PERGUNTA_MENSAGEM = `Quer deixar uma mensagem para a nossa direção (elogio, crítica ou sugestão)? É só escrever agora.

Se não quiser, não precisa responder. Obrigado! 🙏`
export const AGRADECIMENTO_PESQUISA = "🙏 Obrigado! Sua resposta foi registrada e vai nos ajudar a melhorar."

// Aplica a nota do ATENDENTE (pergunta 1). A nota já vale a partir daqui, mesmo que o cliente
// pare no meio. O contato continua aguardando: a próxima pergunta é a do tempo.
export async function applyRating(
  contactId: string,
  rating: number,
  comment: string | null,
): Promise<{ sessionId: string | null }> {
  const active = await prisma.serviceSession.findFirst({
    where: { contactId, ratingRequestedAt: { not: null }, ratedAt: null },
    orderBy: { startedAt: "desc" },
    select: { id: true },
  })
  if (!active) return { sessionId: null }
  const agora = new Date()
  await prisma.serviceSession.update({
    where: { id: active.id },
    data: { rating, comment, ratedAt: agora, pesquisaEtapa: "TEMPO", pesquisaEm: agora },
  })
  return { sessionId: active.id }
}

// Pesquisa em andamento deste contato (null = não há).
export async function sessaoEmPesquisa(contactId: string): Promise<{ id: string; etapa: EtapaPesquisa } | null> {
  const s = await prisma.serviceSession.findFirst({
    where: { contactId, rating: { not: null }, pesquisaEtapa: { not: null } },
    orderBy: { ratedAt: "desc" },
    select: { id: true, pesquisaEtapa: true },
  })
  return s?.pesquisaEtapa ? { id: s.id, etapa: s.pesquisaEtapa as EtapaPesquisa } : null
}

const LIBERAR_CONTATO = { chatStatus: ChatStatus.IDLE, assignedUserId: null, inServiceSince: null, waitingAgentSince: null }

// Encerra a pesquisa onde estiver (cliente parou, mudou de assunto ou o tempo acabou) e libera o contato.
export async function encerrarPesquisa(contactId: string, sessionId: string): Promise<void> {
  await prisma.$transaction([
    prisma.serviceSession.update({ where: { id: sessionId }, data: { pesquisaEtapa: null } }),
    prisma.contact.update({ where: { id: contactId }, data: LIBERAR_CONTATO }),
  ])
}

async function juntarComentario(sessionId: string, texto: string | null): Promise<string | null> {
  const atual = await prisma.serviceSession.findUnique({ where: { id: sessionId }, select: { comment: true } })
  return [atual?.comment, texto].filter((t): t is string => Boolean(t && t.trim())).join(" · ").slice(0, 500) || null
}

// Lê a resposta da pergunta "foi resolvido?": 1/2/3 ou sim / em parte / não.
export function parseResolvido(text: string): Resolvido | null {
  const t = text.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[.!]+$/, "")
  const n = lerNumero(text)
  if (n && n.numero <= 3 && !n.resto) return (["SIM", "PARTE", "NAO"] as const)[n.numero - 1]
  if (/^(sim|s|foi|foi sim|resolvido|resolveu|resolveu sim)$/.test(t)) return "SIM"
  if (/^(em parte|parcial|parcialmente|mais ou menos|quase)$/.test(t)) return "PARTE"
  if (/^(nao|n|nao foi|nao resolveu|ainda nao|nao foi resolvido)$/.test(t)) return "NAO"
  return null
}

// Processa a resposta do cliente à pergunta em andamento.
//   proxima  = texto a enviar em seguida (null = nada a enviar)
//   entendeu = false quando a resposta não serve para a pergunta (o chamador decide o que fazer)
export async function responderPesquisa(
  contactId: string, sessao: { id: string; etapa: EtapaPesquisa }, texto: string,
): Promise<{ entendeu: boolean; proxima: string | null }> {
  const agora = new Date()
  if (sessao.etapa === "TEMPO") {
    const r = parseRating(texto)
    if (!r) return { entendeu: false, proxima: null }
    await prisma.serviceSession.update({ where: { id: sessao.id }, data: { ratingTempo: r.rating, comment: await juntarComentario(sessao.id, r.comment), pesquisaEtapa: "RESOLVIDO", pesquisaEm: agora } })
    return { entendeu: true, proxima: PERGUNTA_RESOLVIDO }
  }
  if (sessao.etapa === "RESOLVIDO") {
    const r = parseResolvido(texto)
    if (!r) return { entendeu: false, proxima: null }
    await prisma.serviceSession.update({ where: { id: sessao.id }, data: { resolvido: r, pesquisaEtapa: "MENSAGEM", pesquisaEm: agora } })
    return { entendeu: true, proxima: PERGUNTA_MENSAGEM }
  }
  // MENSAGEM: o que ele escrever é o recado para a direção.
  const recado = texto.trim()
  if (!recado || /^(n[aã]o|n|nada|n[aã]o quero|sem mensagem|nenhuma)[.!]*$/i.test(recado)) { await encerrarPesquisa(contactId, sessao.id); return { entendeu: true, proxima: null } }
  await prisma.$transaction([
    prisma.serviceSession.update({ where: { id: sessao.id }, data: { comment: await juntarComentario(sessao.id, recado.slice(0, 500)), pesquisaEtapa: null } }),
    prisma.contact.update({ where: { id: contactId }, data: LIBERAR_CONTATO }),
  ])
  return { entendeu: true, proxima: AGRADECIMENTO_PESQUISA }
}

// Encerra sem nota (timeout do pedido de nota OU cliente respondeu coisa
// que não é nota). Volta para IDLE preservando a session.
export async function abandonRating(contactId: string): Promise<void> {
  await prisma.contact.update({
    where: { id: contactId },
    data: {
      chatStatus: ChatStatus.IDLE,
      assignedUserId: null,
      inServiceSince: null,
      waitingAgentSince: null,
    },
  })
}

// Depois do número não pode vir uma quantidade ("1 peça", "2 contadoras", "3 dias"): isso é pedido, não nota.
const QUANTIDADE = /^(?:pe[çc]as?|unidades?|un\b|und\b|m[aá]quinas?|contadoras?|fragmentadoras?|detectores?|identificadores?|produtos?|itens?|item\b|caixas?|rolos?|bobinas?|horas?|hrs?\b|h\b|minutos?|min\b|dias?|semanas?|mes(?:es)?\b|anos?|vezes|vez\b|x\b|reais|mil\b|kg\b|parcelas?|boletos?|notas? fiscais?|nf\b|pedidos?|or[çc]amentos?|[%º°ª/:]|\d)/i

// Lê uma resposta que é SÓ um número de 1 a 5, com comentário opcional depois.
// O número tem de vir no COMEÇO da mensagem: "preciso de 1 peça" não é resposta.
function lerNumero(text: string): { numero: number; resto: string | null } | null {
  const t = text.trim()
  const estrelas = t.match(/^((?:⭐\uFE0F?|🌟){1,5})\s*(.*)$/u)
  if (estrelas) return { numero: [...estrelas[1].replace(/\uFE0F/g, "")].length, resto: estrelas[2].trim().slice(0, 500) || null }
  const m = t.match(/^(?:nota\s*:?\s*|dou\s+(?:nota\s+)?)?([1-5])(?:\s*(?:estrelas?|pontos?|⭐+))?(?![\d.,]\d)\s*[-–—.,:;!)]*\s*([\s\S]*)$/i)
  if (!m) return null
  const resto = m[2].trim()
  if (resto && (QUANTIDADE.test(resto) || resto.includes("?"))) return null
  return { numero: Number.parseInt(m[1], 10), resto: resto.slice(0, 500) || null }
}

// Parser de nota. Aceita:
//   "5"                 → { rating: 5, comment: null }
//   "5 muito bom"       → { rating: 5, comment: "muito bom" }
//   "Nota 4", "⭐⭐⭐⭐"   → { rating: 4, comment: null }
// NÃO aceita mensagem comum que só contém um número:
//   "preciso de 1 peça", "1 peça da HT09", "em 2 dias eu ligo", "obrigado" → null
export function parseRating(text: string): { rating: number; comment: string | null } | null {
  const r = lerNumero(text)
  return r ? { rating: r.numero, comment: r.resto } : null
}
