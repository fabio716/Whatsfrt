"use client"

import { useEffect, useState, useCallback } from "react"

interface DistributionEntry { rating: number; count: number }
interface RankingEntry {
  agentId: string
  agentName: string
  avgRating: number
  ratedCount: number
  notaDoAtendimento: number | null
  foraDoAtendente: number
  baixasSemMotivo: number
  notaDoTempo: number | null
  resolvidoPct: number | null
  naoResolvidos: number
}
interface MotivoInfo { motivo: string; rotulo: string; foraDoAtendente: boolean }
interface RatingEntry {
  sessionId: string
  rating: number | null
  comment: string | null
  motivo: string | null
  motivoPor: string | null
  ratingTempo: number | null
  resolvido: "SIM" | "PARTE" | "NAO" | null
  ratedAt: string | null
  durationSec: number
  agentId: string
  agentName: string
  contactId: string
  contactName: string
}
interface ApiResponse {
  days: number
  csat: number | null
  ratedCount: number
  responseRate: number | null
  distribution: DistributionEntry[]
  promoters: number
  detractors: number
  ranking: RankingEntry[]
  motivosDasBaixas: (MotivoInfo & { count: number })[]
  motivos: MotivoInfo[]
  tempo: { media: number | null; respostas: number }
  resolvido: { respostas: number; sim: number; parte: number; nao: number }
  notaDoAtendimento: number | null
  recentRatings: RatingEntry[]
}

function fmtPct(n: number | null): string {
  if (n === null) return "—"
  return `${Math.round(n * 100)}%`
}

// Cor de uma nota de 1 a 5 (verde, âmbar, vermelho; cinza sem dado).
function cor(n: number | null): string {
  return n === null ? "text-zinc-400" : n >= 4 ? "text-emerald-600" : n >= 3 ? "text-amber-600" : "text-red-600"
}

function StarBar({ rating, count, max }: { rating: number; count: number; max: number }) {
  const pct = max > 0 ? (count / max) * 100 : 0
  return (
    <div className="flex items-center gap-3">
      <span className="w-8 text-right text-[12px] font-medium text-zinc-700">{rating}⭐</span>
      <div className="flex-1 h-6 rounded bg-zinc-100 overflow-hidden">
        <div
          className={`h-full ${rating >= 4 ? "bg-emerald-400" : rating >= 3 ? "bg-amber-400" : "bg-red-400"}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="w-12 text-[12px] tabular-nums text-zinc-500">{count}</span>
    </div>
  )
}

export default function RatingsClient() {
  const [data, setData] = useState<ApiResponse | null>(null)
  const [days, setDays] = useState(30)
  const [loading, setLoading] = useState(true)
  // Filtros da lista de notas/comentários — por padrão mostra tudo.
  const [starFilter, setStarFilter] = useState<number | null>(null)
  const [onlyWithComment, setOnlyWithComment] = useState(false)
  const [search, setSearch] = useState("")
  const [deletingId, setDeletingId] = useState<string | null>(null)
  // Filtro por motivo da nota baixa: null = todos; "SEM_MOTIVO" = baixas ainda sem motivo.
  const [motivoFilter, setMotivoFilter] = useState<string | null>(null)
  const [salvandoMotivo, setSalvandoMotivo] = useState<string | null>(null)

  const load = useCallback(async () => {
    const res = await fetch(`/api/admin/ratings?days=${days}`, { cache: "no-store" })
    if (res.ok) setData(await res.json() as ApiResponse)
  }, [days])

  useEffect(() => {
    let alive = true
    setLoading(true)
    void load().finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [days])

  if (loading || !data) {
    return <div className="p-6 text-sm text-zinc-500">Carregando…</div>
  }

  const handleDeleteRating = async (sessionId: string) => {
    if (deletingId) return
    if (!confirm("Apagar esta nota/comentário? O atendimento continua no histórico, só a avaliação some.")) return
    setDeletingId(sessionId)
    try {
      const res = await fetch(`/api/admin/ratings/${sessionId}`, { method: "DELETE" })
      if (!res.ok) {
        const d = await res.json().catch(() => ({})) as { error?: string }
        alert(d.error ?? "Não foi possível apagar")
        return
      }
      await load()
    } finally {
      setDeletingId(null)
    }
  }

  const handleMotivo = async (sessionId: string, motivo: string) => {
    setSalvandoMotivo(sessionId)
    try {
      const res = await fetch(`/api/admin/ratings/${sessionId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ motivo: motivo || null }) })
      if (!res.ok) {
        const d = await res.json().catch(() => ({})) as { error?: string }
        alert(d.error ?? "Não foi possível salvar o motivo")
        return
      }
      await load()
    } finally {
      setSalvandoMotivo(null)
    }
  }

  const maxMotivo = Math.max(1, ...data.motivosDasBaixas.map((m) => m.count))
  const totalBaixas = data.motivosDasBaixas.reduce((t, m) => t + m.count, 0)
  const baixasFora = data.motivosDasBaixas.filter((m) => m.foraDoAtendente).reduce((t, m) => t + m.count, 0)

  const maxDistribution = Math.max(1, ...data.distribution.map((d) => d.count))

  const q = search.trim().toLowerCase()
  const filteredRatings = data.recentRatings.filter((r) => {
    if (starFilter !== null && r.rating !== starFilter) return false
    if (onlyWithComment && !r.comment?.trim()) return false
    if (motivoFilter === "SEM_MOTIVO" && !((r.rating ?? 5) <= 3 && !r.motivo)) return false
    if (motivoFilter && motivoFilter !== "SEM_MOTIVO" && r.motivo !== motivoFilter) return false
    if (q && !r.contactName.toLowerCase().includes(q) && !r.agentName.toLowerCase().includes(q)) return false
    return true
  })

  const csat = data.csat
  const csatColor = csat === null
    ? "text-zinc-400"
    : csat >= 4 ? "text-emerald-600"
    : csat >= 3 ? "text-amber-600"
    : "text-red-600"

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-zinc-50 p-6">
      <header className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-zinc-900">Avaliações dos clientes</h1>
          <p className="text-[12px] text-zinc-500">Pesquisa em 3 perguntas (o atendente, o tempo e se foi resolvido) nos últimos {data.days} dias</p>
        </div>
        <div className="flex items-center gap-2">
          {[7, 30, 90].map((d) => (
            <button
              key={d}
              onClick={() => setDays(d)}
              className={`rounded-lg border px-3 py-1 text-[12px] font-medium transition-colors ${
                days === d
                  ? "border-zinc-900 bg-zinc-900 text-white"
                  : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
              }`}
            >
              {d} dias
            </button>
          ))}
        </div>
      </header>

      {/* Cards superiores: as três perguntas, separadas */}
      <section className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-lg border border-zinc-200 bg-white p-4">
          <p className="text-[11px] uppercase tracking-wide text-zinc-500">1 · O atendente</p>
          <p className={`mt-1 text-3xl font-bold tabular-nums ${cor(data.notaDoAtendimento)}`}>
            {data.notaDoAtendimento !== null ? data.notaDoAtendimento.toFixed(2) : "—"}
            <span className="text-[14px] font-normal text-zinc-400"> / 5</span>
          </p>
          <p className="mt-1 text-[11px] leading-snug text-zinc-400">Atenção, educação e clareza. {data.ratedCount} nota(s). Com tudo: <span className={csatColor}>{csat !== null ? csat.toFixed(2) : "—"}</span></p>
        </div>
        <div className="rounded-lg border border-zinc-200 bg-white p-4">
          <p className="text-[11px] uppercase tracking-wide text-zinc-500">2 · O tempo de atendimento</p>
          <p className={`mt-1 text-3xl font-bold tabular-nums ${cor(data.tempo.media)}`}>
            {data.tempo.media !== null ? data.tempo.media.toFixed(2) : "—"}
            <span className="text-[14px] font-normal text-zinc-400"> / 5</span>
          </p>
          <p className="mt-1 text-[11px] leading-snug text-zinc-400">Espera e agilidade. {data.tempo.respostas} resposta(s).</p>
        </div>
        <div className="rounded-lg border border-zinc-200 bg-white p-4">
          <p className="text-[11px] uppercase tracking-wide text-zinc-500">3 · Foi resolvido?</p>
          <p className="mt-1 text-3xl font-bold tabular-nums text-zinc-800">{data.resolvido.respostas > 0 ? fmtPct(data.resolvido.sim / data.resolvido.respostas) : "—"}</p>
          <p className="mt-1 text-[11px] leading-snug text-zinc-400">Sim: {data.resolvido.sim} · Em parte: {data.resolvido.parte} · <span className={data.resolvido.nao > 0 ? "font-semibold text-red-600" : ""}>Não: {data.resolvido.nao}</span></p>
        </div>
        <div className="rounded-lg border border-zinc-200 bg-white p-4">
          <p className="text-[11px] uppercase tracking-wide text-zinc-500">Taxa de resposta</p>
          <p className="mt-1 text-3xl font-bold tabular-nums text-zinc-800">{fmtPct(data.responseRate)}</p>
          <p className="mt-1 text-[11px] leading-snug text-zinc-400">Dos atendimentos encerrados. Detratores (1-2): {data.detractors}</p>
        </div>
      </section>

      {/* Distribuição */}
      <section className="mb-6">
        <h2 className="mb-3 text-[13px] font-semibold uppercase tracking-wide text-zinc-600">
          Distribuição das notas do atendente
        </h2>
        <div className="rounded-lg border border-zinc-200 bg-white p-4 space-y-2">
          {[5, 4, 3, 2, 1].map((star) => {
            const d = data.distribution.find((x) => x.rating === star)
            return (
              <StarBar
                key={star}
                rating={star}
                count={d?.count ?? 0}
                max={maxDistribution}
              />
            )
          })}
        </div>
      </section>

      {/* Motivos das notas baixas */}
      <section className="mb-6">
        <h2 className="mb-1 text-[13px] font-semibold uppercase tracking-wide text-zinc-600">
          Motivo das notas baixas do atendente (1 a 3)
        </h2>
        <p className="mb-3 text-[12px] leading-relaxed text-zinc-500">
          Leia a mensagem do cliente e classifique o motivo na lista abaixo. Só <b>o atendimento</b> é sobre quem atendeu. Produto ou peça em falta, preço e prazo são insatisfação com a empresa e <b>não entram na nota do atendente</b>.
          {totalBaixas > 0 && <> No período: {totalBaixas} nota(s) baixa(s), {baixasFora} por motivo que não é do atendente.</>}
        </p>
        <div className="space-y-2 rounded-lg border border-zinc-200 bg-white p-4">
          {totalBaixas === 0 ? (
            <p className="text-[13px] text-zinc-400">Nenhuma nota baixa no período.</p>
          ) : data.motivosDasBaixas.map((m) => (
            <button
              key={m.motivo}
              type="button"
              onClick={() => setMotivoFilter(motivoFilter === m.motivo ? null : m.motivo)}
              title="Clique para ver só estas notas na lista abaixo"
              className={`flex w-full items-center gap-3 rounded px-1 py-0.5 text-left ${motivoFilter === m.motivo ? "bg-zinc-100" : "hover:bg-zinc-50"}`}
            >
              <span className="w-64 shrink-0 text-[12px] font-medium text-zinc-700">
                {m.rotulo}
                {m.foraDoAtendente && <span className="ml-1 rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700">não é do atendente</span>}
              </span>
              <span className="h-5 flex-1 overflow-hidden rounded bg-zinc-100">
                <span className={`block h-full ${m.motivo === "ATENDIMENTO" ? "bg-red-400" : m.foraDoAtendente ? "bg-sky-400" : "bg-zinc-400"}`} style={{ width: `${(m.count / maxMotivo) * 100}%` }} />
              </span>
              <span className="w-10 text-right text-[12px] tabular-nums text-zinc-600">{m.count}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Ranking por agente */}
      <section className="mb-6">
        <h2 className="mb-3 text-[13px] font-semibold uppercase tracking-wide text-zinc-600">
          Ranking por agente
        </h2>
        <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white">
          {data.ranking.length === 0 ? (
            <p className="px-4 py-3 text-[13px] text-zinc-400">Sem avaliações no período.</p>
          ) : (
            <table className="w-full text-[13px]">
              <thead className="border-b border-zinc-100 bg-zinc-50 text-left text-[11px] uppercase tracking-wide text-zinc-500">
                <tr>
                  <th className="px-4 py-2">#</th>
                  <th className="px-4 py-2">Agente</th>
                  <th className="px-4 py-2">1 · Atendente</th>
                  <th className="px-4 py-2">2 · Tempo</th>
                  <th className="px-4 py-2">3 · Resolvido</th>
                  <th className="px-4 py-2">Notas</th>
                  <th className="px-4 py-2">Fora da conta</th>
                  <th className="px-4 py-2">Baixas sem motivo</th>
                </tr>
              </thead>
              <tbody>
                {data.ranking.map((r, i) => (
                  <tr key={r.agentId} className="border-b border-zinc-50 last:border-0">
                    <td className="px-4 py-2 tabular-nums text-zinc-400">{i + 1}</td>
                    <td className="px-4 py-2 font-medium text-zinc-800">{r.agentName}</td>
                    <td className={`px-4 py-2 tabular-nums font-medium ${
                      r.notaDoAtendimento === null ? "text-zinc-400"
                      : r.notaDoAtendimento >= 4 ? "text-emerald-600"
                      : r.notaDoAtendimento >= 3 ? "text-amber-600"
                      : "text-red-600"
                    }`}>
                      {r.notaDoAtendimento === null ? "—" : r.notaDoAtendimento.toFixed(2)}
                      {r.foraDoAtendente > 0 && <span className="ml-2 text-[11px] font-normal text-zinc-400">(com tudo: {r.avgRating.toFixed(2)})</span>}
                    </td>
                    <td className={`px-4 py-2 tabular-nums font-medium ${cor(r.notaDoTempo)}`}>{r.notaDoTempo === null ? "—" : r.notaDoTempo.toFixed(2)}</td>
                    <td className="px-4 py-2 tabular-nums text-zinc-700">{r.resolvidoPct === null ? "—" : fmtPct(r.resolvidoPct)}{r.naoResolvidos > 0 && <span className="ml-1 text-[11px] text-red-600">({r.naoResolvidos} não)</span>}</td>
                    <td className="px-4 py-2 tabular-nums text-zinc-500">{r.ratedCount}</td>
                    <td className="px-4 py-2 tabular-nums text-sky-700" title="Notas baixas por produto ou peça em falta, preço ou prazo: não entram na nota do atendimento">{r.foraDoAtendente || "—"}</td>
                    <td className="px-4 py-2 tabular-nums text-amber-700" title="Notas de 1 a 3 sem motivo: contam para o atendente até serem classificadas">{r.baixasSemMotivo || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Notas e comentários dos clientes */}
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[13px] font-semibold uppercase tracking-wide text-zinc-600">
            Notas e comentários dos clientes
          </h2>
          <span className="text-[11px] text-zinc-400">{filteredRatings.length} de {data.recentRatings.length}</span>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2">
          <input
            value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar cliente ou agente…"
            className="min-w-[160px] flex-1 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-[12px] text-zinc-900 outline-none focus:border-zinc-400"
          />
          <div className="flex gap-1">
            {[null, 5, 4, 3, 2, 1].map((star) => (
              <button
                key={star ?? "all"}
                onClick={() => setStarFilter(star)}
                className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                  starFilter === star
                    ? "border-zinc-900 bg-zinc-900 text-white"
                    : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
                }`}
              >
                {star === null ? "Todas" : `${star}⭐`}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-zinc-600">
            <input type="checkbox" checked={onlyWithComment} onChange={(e) => setOnlyWithComment(e.target.checked)} />
            Só com comentário
          </label>
          <select
            value={motivoFilter ?? ""} onChange={(e) => setMotivoFilter(e.target.value || null)}
            aria-label="Filtrar por motivo da nota baixa"
            className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-zinc-600"
          >
            <option value="">Todos os motivos</option>
            <option value="SEM_MOTIVO">Baixas sem motivo</option>
            {data.motivos.map((m) => <option key={m.motivo} value={m.motivo}>{m.rotulo}</option>)}
          </select>
        </div>

        <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white">
          {filteredRatings.length === 0 ? (
            <p className="px-4 py-3 text-[13px] text-zinc-400">Nenhuma avaliação encontrada com esses filtros.</p>
          ) : (
            <table className="w-full text-[13px]">
              <thead className="border-b border-zinc-100 bg-zinc-50 text-left text-[11px] uppercase tracking-wide text-zinc-500">
                <tr>
                  <th className="px-4 py-2">Quando</th>
                  <th className="px-4 py-2">Atendente</th>
                  <th className="px-4 py-2">Tempo</th>
                  <th className="px-4 py-2">Resolvido</th>
                  <th className="px-4 py-2">Agente</th>
                  <th className="px-4 py-2">Cliente</th>
                  <th className="px-4 py-2">Motivo da nota</th>
                  <th className="px-4 py-2">O que o cliente escreveu</th>
                  <th className="px-4 py-2"></th>
                </tr>
              </thead>
              <tbody>
                {filteredRatings.map((r) => (
                  <tr key={r.sessionId} className="border-b border-zinc-50 last:border-0">
                    <td className="px-4 py-2 tabular-nums text-zinc-500">
                      {r.ratedAt ? new Date(r.ratedAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—"}
                    </td>
                    <td className={`px-4 py-2 font-semibold ${
                      (r.rating ?? 0) >= 4 ? "text-emerald-600" : (r.rating ?? 0) >= 3 ? "text-amber-600" : "text-red-600"
                    }`}>
                      {r.rating}⭐
                    </td>
                    <td className={`px-4 py-2 font-semibold ${cor(r.ratingTempo)}`}>{r.ratingTempo === null ? <span className="font-normal text-zinc-300">—</span> : `${r.ratingTempo}⭐`}</td>
                    <td className="px-4 py-2 text-[12px]">
                      {r.resolvido === "SIM" ? <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-700">Sim</span>
                        : r.resolvido === "PARTE" ? <span className="rounded bg-amber-50 px-1.5 py-0.5 font-semibold text-amber-800">Em parte</span>
                        : r.resolvido === "NAO" ? <span className="rounded bg-red-50 px-1.5 py-0.5 font-semibold text-red-700">Não</span>
                        : <span className="text-zinc-300">—</span>}
                    </td>
                    <td className="px-4 py-2 text-zinc-700">{r.agentName}</td>
                    <td className="px-4 py-2 text-zinc-700">{r.contactName}</td>
                    <td className="px-4 py-2">
                      {(r.rating ?? 5) <= 3 || r.motivo ? (
                        <>
                          <select
                            value={r.motivo ?? ""} disabled={salvandoMotivo === r.sessionId}
                            onChange={(e) => void handleMotivo(r.sessionId, e.target.value)}
                            aria-label={`Motivo da nota de ${r.contactName}`}
                            className={`max-w-[210px] rounded-lg border px-2 py-1 text-[11.5px] ${!r.motivo ? "border-amber-300 bg-amber-50 text-amber-900" : data.motivos.find((m) => m.motivo === r.motivo)?.foraDoAtendente ? "border-sky-200 bg-sky-50 text-sky-800" : "border-zinc-200 bg-white text-zinc-700"}`}
                          >
                            <option value="">Não informado</option>
                            {data.motivos.map((m) => <option key={m.motivo} value={m.motivo}>{m.rotulo}</option>)}
                          </select>
                          {r.motivo && <span className="mt-0.5 block text-[10.5px] text-zinc-400">{r.motivoPor === "CLIENTE" ? "informado pelo cliente" : `classificado por ${r.motivoPor ?? "administrador"}`}</span>}
                        </>
                      ) : <span className="text-[12px] text-zinc-300">—</span>}
                    </td>
                    <td className="px-4 py-2 text-[12px] text-zinc-600">
                      {r.comment ?? <span className="text-zinc-400">— sem comentário</span>}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <button
                        onClick={() => void handleDeleteRating(r.sessionId)}
                        disabled={deletingId === r.sessionId}
                        title="Apagar esta avaliação (não era uma avaliação de verdade)"
                        className="rounded-lg px-2 py-1 text-[11px] font-medium text-red-500 hover:bg-red-50 disabled:opacity-40"
                      >
                        {deletingId === r.sessionId ? "…" : "Apagar"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  )
}
