import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { requireAdmin, isErrorResponse } from "@/lib/auth"
import { MOTIVOS_FORA_DO_ATENDENTE, MOTIVOS_NOTA, NOTA_BAIXA_ATE, ORDEM_MOTIVOS, type MotivoNota } from "@/lib/serviceTracking"

export const dynamic = "force-dynamic"
export const fetchCache = "force-no-store"

// GET /api/admin/ratings?days=30
// Estatísticas de CSAT + ranking por agente + todas as notas/comentários dos
// clientes no período (não só as baixas — admin precisa ver o feedback
// completo, elogio incluso, não só reclamação).
export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdmin(request)
  if (isErrorResponse(auth)) return auth

  const days = Math.min(365, Math.max(1, Number.parseInt(
    request.nextUrl.searchParams.get("days") ?? "30", 10,
  )))
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000)

  const [allRated, byRating, byAgent, recentRatings, totalEnded, notasDoPeriodo] = await Promise.all([
    // Sessions com nota no período
    prisma.serviceSession.aggregate({
      where: { ratedAt: { gte: since, not: null }, rating: { not: null } },
      _avg: { rating: true },
      _count: { id: true },
    }),
    // Distribuição 1-5
    prisma.serviceSession.groupBy({
      by: ["rating"],
      where: { ratedAt: { gte: since, not: null }, rating: { not: null } },
      _count: { id: true },
    }),
    // Ranking por agente
    prisma.serviceSession.groupBy({
      by: ["agentId"],
      where: { ratedAt: { gte: since, not: null }, rating: { not: null } },
      _avg: { rating: true },
      _count: { id: true },
    }),
    // Todas as notas/comentários do período (não só as baixas) — teto de 300
    // pra não pesar a resposta; período longo com muito volume, filtra por
    // menos dias.
    prisma.serviceSession.findMany({
      where: { ratedAt: { gte: since, not: null }, rating: { not: null } },
      orderBy: { ratedAt: "desc" },
      take: 300,
      select: {
        id: true,
        rating: true,
        comment: true,
        ratedAt: true,
        ratingMotivo: true,
        motivoPor: true,
        ratingTempo: true,
        resolvido: true,
        startedAt: true,
        endedAt: true,
        agent: { select: { id: true, name: true } },
        contact: { select: { id: true, name: true } },
      },
    }),
    // Total de atendimentos encerrados no período (taxa de resposta)
    prisma.serviceSession.count({
      where: { endedAt: { gte: since, not: null } },
    }),
    // Nota e motivo de cada avaliação do período: separa o que é do atendente do que é de produto, preço ou prazo.
    prisma.serviceSession.findMany({
      where: { ratedAt: { gte: since, not: null }, rating: { not: null } },
      select: { agentId: true, rating: true, ratingMotivo: true, ratingTempo: true, resolvido: true },
      take: 20000,
    }),
  ])

  // Nota baixa por produto/peça em falta, preço ou prazo NÃO é sobre quem atendeu: sai da média do atendente.
  const foraDoAtendente = (motivo: string | null) => MOTIVOS_FORA_DO_ATENDENTE.includes(motivo as MotivoNota)
  const porAgente = new Map<string, { soma: number; n: number; fora: number; semMotivo: number; tempoSoma: number; tempoN: number; resN: number; resSim: number; resNao: number }>()
  for (const n of notasDoPeriodo) {
    const a = porAgente.get(n.agentId) ?? { soma: 0, n: 0, fora: 0, semMotivo: 0, tempoSoma: 0, tempoN: 0, resN: 0, resSim: 0, resNao: 0 }
    if (n.ratingTempo !== null) { a.tempoSoma += n.ratingTempo; a.tempoN += 1 }
    if (n.resolvido) { a.resN += 1; if (n.resolvido === "SIM") a.resSim += 1; if (n.resolvido === "NAO") a.resNao += 1 }
    if (foraDoAtendente(n.ratingMotivo)) a.fora += 1
    else { a.soma += n.rating ?? 0; a.n += 1; if ((n.rating ?? 5) <= NOTA_BAIXA_ATE && !n.ratingMotivo) a.semMotivo += 1 }
    porAgente.set(n.agentId, a)
  }
  const baixas = notasDoPeriodo.filter((n) => (n.rating ?? 5) <= NOTA_BAIXA_ATE)
  const motivosDasBaixas = [
    ...ORDEM_MOTIVOS.map((m) => ({ motivo: m as string, rotulo: MOTIVOS_NOTA[m] as string, count: baixas.filter((n) => n.ratingMotivo === m).length, foraDoAtendente: foraDoAtendente(m) })),
    { motivo: "SEM_MOTIVO", rotulo: "Motivo não informado (classifique na lista abaixo)", count: baixas.filter((n) => !n.ratingMotivo).length, foraDoAtendente: false },
  ]

  const agents = await prisma.user.findMany({
    where: { id: { in: byAgent.map((g) => g.agentId) } },
    select: { id: true, name: true },
  })
  const agentName = new Map(agents.map((a) => [a.id, a.name]))

  const distribution = [1, 2, 3, 4, 5].map((star) => {
    const g = byRating.find((r) => r.rating === star)
    return { rating: star, count: g?._count.id ?? 0 }
  })

  const ranking = byAgent
    .map((g) => ({
      agentId: g.agentId,
      agentName: agentName.get(g.agentId) ?? "—",
      avgRating: g._avg.rating ?? 0,
      ratedCount: g._count.id,
      // Média só do que é sobre o atendimento (null = todas as notas foram por outro motivo).
      notaDoAtendimento: (porAgente.get(g.agentId)?.n ?? 0) > 0 ? porAgente.get(g.agentId)!.soma / porAgente.get(g.agentId)!.n : null,
      foraDoAtendente: porAgente.get(g.agentId)?.fora ?? 0,
      baixasSemMotivo: porAgente.get(g.agentId)?.semMotivo ?? 0,
      notaDoTempo: (porAgente.get(g.agentId)?.tempoN ?? 0) > 0 ? porAgente.get(g.agentId)!.tempoSoma / porAgente.get(g.agentId)!.tempoN : null,
      resolvidoPct: (porAgente.get(g.agentId)?.resN ?? 0) > 0 ? porAgente.get(g.agentId)!.resSim / porAgente.get(g.agentId)!.resN : null,
      naoResolvidos: porAgente.get(g.agentId)?.resNao ?? 0,
    }))
    .sort((a, b) => (b.notaDoAtendimento ?? b.avgRating) - (a.notaDoAtendimento ?? a.avgRating))

  const csat = allRated._avg.rating ?? null
  const promoters = byRating.filter((r) => r.rating !== null && r.rating >= 4)
    .reduce((acc, r) => acc + r._count.id, 0)
  const detractors = byRating.filter((r) => r.rating !== null && r.rating <= 2)
    .reduce((acc, r) => acc + r._count.id, 0)
  const ratedTotal = allRated._count.id

  return NextResponse.json({
    days,
    csat,
    ratedCount: ratedTotal,
    responseRate: totalEnded > 0 ? ratedTotal / totalEnded : null,
    distribution,
    promoters,
    detractors,
    ranking,
    // Pesquisa em 3 perguntas: média do tempo e quanto foi resolvido (só de quem respondeu cada uma).
    tempo: (() => { const t = notasDoPeriodo.filter((n) => n.ratingTempo !== null); return { media: t.length ? t.reduce((x, n) => x + (n.ratingTempo ?? 0), 0) / t.length : null, respostas: t.length } })(),
    resolvido: (() => { const r = notasDoPeriodo.filter((n) => n.resolvido); return { respostas: r.length, sim: r.filter((n) => n.resolvido === "SIM").length, parte: r.filter((n) => n.resolvido === "PARTE").length, nao: r.filter((n) => n.resolvido === "NAO").length } })(),
    notaDoAtendimento: (() => { const v = notasDoPeriodo.filter((n) => !foraDoAtendente(n.ratingMotivo)); return v.length ? v.reduce((x, n) => x + (n.rating ?? 0), 0) / v.length : null })(),
    motivosDasBaixas,
    motivos: ORDEM_MOTIVOS.map((m) => ({ motivo: m, rotulo: MOTIVOS_NOTA[m], foraDoAtendente: foraDoAtendente(m) })),
    recentRatings: recentRatings.map((s) => ({
      sessionId: s.id,
      rating: s.rating,
      comment: s.comment,
      motivo: s.ratingMotivo,
      motivoPor: s.motivoPor,
      ratingTempo: s.ratingTempo,
      resolvido: s.resolvido,
      ratedAt: s.ratedAt?.toISOString() ?? null,
      durationSec: s.endedAt
        ? Math.max(0, Math.round((s.endedAt.getTime() - s.startedAt.getTime()) / 1000))
        : 0,
      agentId: s.agent.id,
      agentName: s.agent.name,
      contactId: s.contact.id,
      contactName: s.contact.name,
    })),
  })
}
