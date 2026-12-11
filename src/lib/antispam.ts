// ═══════════════════════════════════════════════════════════════════════════
// Anti-spam helpers — protege a operação de cair no radar da Meta.
// ═══════════════════════════════════════════════════════════════════════════

import { prisma } from "@/lib/prisma"
import { MessageDirection } from "@/generated/prisma/enums"

// Normaliza uma mensagem para detectar templates iguais ainda que personalizados
// (mudou só o nome). Estratégia:
//   - lowercase
//   - remove acentos
//   - remove pontuação e emojis
//   - remove sequências de palavras "tipo nome próprio" (Capitalizadas)
//   - mantém primeiros 80 chars (cobertura ampla)
export function normalizeForSpamCheck(text: string): string {
  return text
    .normalize("NFD").replace(/\p{M}/gu, "")            // acentos
    .toLowerCase()
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, " ") // emojis
    .replace(/\b[a-z]+(?:\s+[a-z]+)*\b/g, (m) => m)     // mantém palavras
    .replace(/\b\w*\d\w*\b/g, " ")                       // números/tokens com dígitos
    .replace(/[^\w\s]/g, " ")                            // pontuação
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80)
}

export interface SpamCheckResult {
  isSuspicious: boolean
  similarCount: number
  recentTotal: number
}

// Conta quantas das últimas N mensagens deste agente têm o MESMO template
// normalizado. Limite alto de propósito (20) — vendedor manda a MESMA
// mensagem-padrão pra vários clientes diferentes o dia todo, isso é uso
// normal de vendas, não spam. O que queremos pegar é disparo em massa de
// verdade (dezenas seguidas), não o dia a dia comercial.
export async function checkTemplateSpam(
  agentId: string,
  text: string,
  windowHours: number = 2,
): Promise<SpamCheckResult> {
  const since = new Date(Date.now() - windowHours * 60 * 60 * 1000)
  const recent = await prisma.message.findMany({
    where: {
      agentId,
      direction: MessageDirection.OUTBOUND,
      createdAt: { gte: since },
    },
    select: { body: true },
    take: 100,
    orderBy: { createdAt: "desc" },
  })

  const target = normalizeForSpamCheck(text)
  if (target.length < 10) return { isSuspicious: false, similarCount: 0, recentTotal: recent.length }

  const similar = recent.filter((m) => normalizeForSpamCheck(m.body) === target).length
  return {
    isSuspicious: similar >= 20,
    similarCount: similar,
    recentTotal: recent.length,
  }
}

// Conta mensagens OUTBOUND iniciadas pelo agente HOJE (desde meia-noite).
// Usado para barrar quando ultrapassa o limite configurado em User.
export async function getDailyMessageCount(agentId: string): Promise<number> {
  const todayStart = new Date()
  todayStart.setHours(0, 0, 0, 0)
  return prisma.message.count({
    where: {
      agentId,
      direction: MessageDirection.OUTBOUND,
      createdAt: { gte: todayStart },
    },
  })
}

export interface ColdOutreachCheck {
  isCold: boolean
  consecutiveOutbound: number
  hasEverReceivedInbound: boolean
}

// "Cold outreach" = contato nunca respondeu E o agente já mandou várias
// mensagens em sequência. O Meta dropa silenciosamente esses envios por
// considerar spam. Bloqueamos a partir de 3 outbound consecutivos sem nenhum
// inbound histórico — agente confirma manualmente se quiser insistir.
export async function checkColdOutreach(contactId: string): Promise<ColdOutreachCheck> {
  const lastInbound = await prisma.message.findFirst({
    where: { contactId, direction: MessageDirection.INBOUND },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  })

  const consecutiveOutbound = await prisma.message.count({
    where: {
      contactId,
      direction: MessageDirection.OUTBOUND,
      ...(lastInbound ? { createdAt: { gt: lastInbound.createdAt } } : {}),
    },
  })

  const hasEverReceivedInbound = lastInbound !== null
  const isCold = !hasEverReceivedInbound && consecutiveOutbound >= 3

  return { isCold, consecutiveOutbound, hasEverReceivedInbound }
}

// ─── Cliente que NUNCA mandou mensagem ──────────────────────────────────────
// Regra da FRT (bloqueio da Meta em 12/2026): a equipe NÃO inicia conversa com
// quem nunca escreveu para a empresa. Única exceção: o cliente que pediu
// proposta no formulário do site e deu consentimento (a vendedora precisa chamar).
// Primeiro contato oficial continua possível pelo modelo aprovado da Meta.
export const MARCA_CONSENTIMENTO_SITE = "📝 PROPOSTA PEDIDA NO SITE" // = MARCA_PROPOSTA de leadSite
export async function bloqueioSemConversa(contactId: string): Promise<string | null> {
  const jaEscreveu = await prisma.message.findFirst({ where: { contactId, direction: MessageDirection.INBOUND }, select: { id: true } })
  if (jaEscreveu) return null
  const pediuNoSite = await prisma.contactReminder.findFirst({ where: { contactId, note: { startsWith: MARCA_CONSENTIMENTO_SITE } }, select: { id: true } })
  if (pediuNoSite) return null
  return "Esse cliente NUNCA mandou mensagem para a FRT. Para proteger o número, é proibido iniciar conversa (texto, arte ou resposta rápida) com quem nunca escreveu. Espere ele chamar, ou use o modelo oficial da Meta se existir."
}
