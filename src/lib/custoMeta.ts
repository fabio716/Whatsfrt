import { prisma } from "@/lib/prisma"
import { inicioDoDiaBr } from "@/lib/bloqueioTransmissao"

// ═══════════════════════════════════════════════════════════════════════════
// Previsão de custo das transmissões na API oficial da Meta.
//
// A Meta cobra por mensagem ENTREGUE, em dólar, conforme a categoria do modelo.
// Os preços ficam em ai_knowledge (id "meta_precos") para o administrador
// atualizar na tela de Transmissão quando a Meta reajustar — sem mudança no banco.
// Valores padrão: tabela do Brasil (aproximada).
// ═══════════════════════════════════════════════════════════════════════════

const ID_PRECOS = "meta_precos"

export interface PrecosMeta {
  marketing: number // US$ por mensagem entregue
  utility: number
  atualizadoEm: string | null
}

export const PRECOS_PADRAO: PrecosMeta = { marketing: 0.0625, utility: 0.0068, atualizadoEm: null }

export async function lerPrecosMeta(): Promise<PrecosMeta> {
  const r = await prisma.aiKnowledge.findUnique({ where: { id: ID_PRECOS }, select: { content: true } }).catch(() => null)
  try {
    const p = JSON.parse(r?.content || "{}") as Partial<PrecosMeta>
    return {
      marketing: typeof p.marketing === "number" && p.marketing >= 0 ? p.marketing : PRECOS_PADRAO.marketing,
      utility: typeof p.utility === "number" && p.utility >= 0 ? p.utility : PRECOS_PADRAO.utility,
      atualizadoEm: typeof p.atualizadoEm === "string" ? p.atualizadoEm : null,
    }
  } catch {
    return { ...PRECOS_PADRAO }
  }
}

export async function gravarPrecosMeta(marketing: number, utility: number, quem: string): Promise<PrecosMeta> {
  const p: PrecosMeta = { marketing, utility, atualizadoEm: new Date().toISOString() }
  await prisma.aiKnowledge.upsert({
    where: { id: ID_PRECOS },
    create: { id: ID_PRECOS, content: JSON.stringify(p), updatedBy: quem },
    update: { content: JSON.stringify(p), updatedBy: quem },
  })
  return p
}

// Sem modelo (texto livre) conta como marketing: é o caso mais caro e o mais comum em transmissão.
export function precoPorMensagem(precos: PrecosMeta, categoria: string | null | undefined): number {
  return categoria === "UTILITY" ? precos.utility : precos.marketing
}

export function estimarCusto(precos: PrecosMeta, categoria: string | null | undefined, destinatarios: number): number {
  return Math.round(precoPorMensagem(precos, categoria) * destinatarios * 100) / 100
}

// Custo previsto das transmissões APROVADAS no dia e no mês (horário de Brasília).
export async function gastoPrevisto(): Promise<{ hoje: number; mes: number; aguardando: number }> {
  const hoje = inicioDoDiaBr()
  const mes = new Date(`${hoje.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }).slice(0, 8)}01T00:00:00-03:00`)
  const aprovadas = { approvedAt: { not: null }, status: { notIn: ["REJECTED" as const] } }
  const [h, m, a] = await Promise.all([
    prisma.campaign.aggregate({ _sum: { estimatedCostUsd: true }, where: { ...aprovadas, approvedAt: { gte: hoje } } }),
    prisma.campaign.aggregate({ _sum: { estimatedCostUsd: true }, where: { ...aprovadas, approvedAt: { gte: mes } } }),
    prisma.campaign.aggregate({ _sum: { estimatedCostUsd: true }, where: { status: "AWAITING_APPROVAL" } }),
  ])
  const r = (v: number | null | undefined) => Math.round((v ?? 0) * 100) / 100
  return { hoje: r(h._sum.estimatedCostUsd), mes: r(m._sum.estimatedCostUsd), aguardando: r(a._sum.estimatedCostUsd) }
}
