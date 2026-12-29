"use client"

import { useEffect, useState } from "react"

// Auditoria dos retornos (admin): por DIA, FAIXA DE HORA e AGENTE. Para cada retorno: feito no
// horário (até 15 min), com atraso, não feito ou pendente — e como (concluído ou mensagem).
type Situacao = "no_horario" | "atrasado" | "nao_feito" | "pendente"
interface Linha { id: string; horario: string; agenteId: string; agente: string; contactId: string; cliente: string; viaMax: boolean; urgente: boolean; situacao: Situacao; feitoEm: string | null; atrasoMin: number | null; como: "concluido" | "mensagem" | null }
interface Resumo { agenteId: string; agente: string; total: number; no_horario: number; atrasado: number; nao_feito: number; pendente: number }
interface Dados { dia: string; linhas: Linha[]; resumo: Resumo[]; agentes: { id: string; name: string }[] }

const SELO: Record<Situacao, [string, string]> = {
  no_horario: ["✅ No horário", "bg-emerald-50 text-emerald-800"],
  atrasado: ["⏰ Com atraso", "bg-amber-50 text-amber-800"],
  nao_feito: ["❌ Não feito", "bg-red-50 text-red-700"],
  pendente: ["🕒 Pendente", "bg-zinc-100 text-zinc-600"],
}
const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })
const hojeBR = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10)

export default function AuditoriaRetornos() {
  const inicial = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("dia") : null
  const [dia, setDia] = useState(inicial && /^\d{4}-\d{2}-\d{2}$/.test(inicial) ? inicial : hojeBR())
  const [agente, setAgente] = useState("")
  const [de, setDe] = useState("")
  const [ate, setAte] = useState("")
  const [situacao, setSituacao] = useState<"" | Situacao>("")
  const [d, setD] = useState<Dados | null>(null)
  const [erro, setErro] = useState("")

  useEffect(() => {
    let vivo = true
    const q = new URLSearchParams({ dia, ...(agente ? { agente } : {}), ...(de ? { de } : {}), ...(ate ? { ate } : {}) })
    fetch(`/api/admin/retornos-auditoria?${q}`, { cache: "no-store" })
      .then(async (r) => { if (!r.ok) throw new Error(); return (await r.json()) as Dados })
      .then((x) => { if (vivo) { setD(x); setErro("") } })
      .catch(() => { if (vivo) setErro("Não consegui carregar a auditoria.") })
    return () => { vivo = false }
  }, [dia, agente, de, ate])

  const linhas = (d?.linhas ?? []).filter((l) => !situacao || l.situacao === situacao)
  const horas = Array.from({ length: 24 }, (_, h) => h)
  const campo = "rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-[13px]"
  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <h1 className="text-[20px] font-semibold text-zinc-900">📋 Auditoria de retornos</h1>
      <p className="mt-1 text-[13px] text-zinc-500">Cada retorno do dia: feito no horário (até 15 min depois), com atraso, não feito ou pendente. Conta como feito quem concluiu no sistema ou escreveu para o cliente.</p>

      <div className="mt-4 flex flex-wrap items-end gap-2">
        <label className="text-[12px] text-zinc-600">Dia<br /><input type="date" value={dia} onChange={(e) => e.target.value && setDia(e.target.value)} className={campo} /></label>
        <label className="text-[12px] text-zinc-600">Agente<br />
          <select value={agente} onChange={(e) => setAgente(e.target.value)} className={campo}>
            <option value="">Todos</option>
            {(d?.agentes ?? []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </label>
        <label className="text-[12px] text-zinc-600">Das<br />
          <select value={de} onChange={(e) => setDe(e.target.value)} className={campo}><option value="">—</option>{horas.map((h) => <option key={h} value={h}>{String(h).padStart(2, "0")}h</option>)}</select>
        </label>
        <label className="text-[12px] text-zinc-600">Até<br />
          <select value={ate} onChange={(e) => setAte(e.target.value)} className={campo}><option value="">—</option>{horas.map((h) => <option key={h} value={h}>{String(h).padStart(2, "0")}h</option>)}</select>
        </label>
        <label className="text-[12px] text-zinc-600">Situação<br />
          <select value={situacao} onChange={(e) => setSituacao(e.target.value as "" | Situacao)} className={campo}>
            <option value="">Todas</option><option value="nao_feito">❌ Não feitos</option><option value="atrasado">⏰ Com atraso</option><option value="no_horario">✅ No horário</option><option value="pendente">🕒 Pendentes</option>
          </select>
        </label>
      </div>

      {erro && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-700">{erro}</p>}
      {!d && !erro && <p className="mt-4 text-[13px] text-zinc-400">Carregando…</p>}

      {d && (
        <>
          <div className="mt-4 overflow-x-auto rounded-xl border border-zinc-200 bg-white">
            <table className="w-full text-[13px]">
              <thead className="bg-zinc-50 text-left text-[11px] uppercase tracking-wider text-zinc-500">
                <tr><th className="px-3 py-2">Agente</th><th className="px-3 py-2 text-right">Retornos</th><th className="px-3 py-2 text-right">No horário</th><th className="px-3 py-2 text-right">Com atraso</th><th className="px-3 py-2 text-right">Não feitos</th><th className="px-3 py-2 text-right">Pendentes</th></tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 tabular-nums">
                {d.resumo.length === 0 && <tr><td colSpan={6} className="px-3 py-3 text-zinc-400">Nenhum retorno nesse dia.</td></tr>}
                {d.resumo.map((r) => (
                  <tr key={r.agenteId}>
                    <td className="px-3 py-2 font-medium text-zinc-900">{r.agente}</td>
                    <td className="px-3 py-2 text-right">{r.total}</td>
                    <td className="px-3 py-2 text-right text-emerald-700">{r.no_horario}</td>
                    <td className="px-3 py-2 text-right text-amber-700">{r.atrasado}</td>
                    <td className={`px-3 py-2 text-right ${r.nao_feito ? "font-bold text-red-700" : ""}`}>{r.nao_feito}</td>
                    <td className="px-3 py-2 text-right text-zinc-500">{r.pendente}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="mt-3 divide-y divide-zinc-100 rounded-xl border border-zinc-200 bg-white">
            {linhas.length === 0 && <li className="px-3 py-3 text-[13px] text-zinc-400">Nenhum retorno com esses filtros.</li>}
            {linhas.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-[13px]">
                <span className="w-12 font-semibold tabular-nums text-zinc-900">{hora(l.horario)}</span>
                <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${SELO[l.situacao][1]}`}>{SELO[l.situacao][0]}</span>
                {l.urgente && <span className="rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-bold text-red-700">URGENTE</span>}
                <span className="font-medium text-zinc-900">{l.cliente}</span>
                <span className="text-zinc-500">· {l.agente}{l.viaMax ? " · 🤖 MAX" : ""}</span>
                {l.feitoEm && <span className="text-zinc-500">· {l.como === "concluido" ? "concluído" : "falou com o cliente"} às {hora(l.feitoEm)}{l.atrasoMin ? ` (${l.atrasoMin} min depois)` : ""}</span>}
                <a href={`/admin/chats?contact=${l.contactId}`} className="ml-auto text-[12px] font-semibold text-emerald-700 hover:underline">Abrir conversa</a>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
