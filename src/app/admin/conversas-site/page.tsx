"use client"

import { useEffect, useMemo, useState } from "react"

// ─── Conversas do MAX no site ───────────────────────────────────────────────
// O que os visitantes perguntam, em que página estavam, se receberam cupom ou
// pediram proposta. Para ajustar ofertas e respostas do MAX. Últimos 30 dias.

interface Avaliacao { resolveu: "sim" | "parte" | "nao"; nota: "super" | "bem" | "melhorar" | ""; em: number }
interface Resumo { id: string; inicio: number; fim: number; perguntas: number; primeira: string; pagina: string; cupom: string; proposta: boolean; avaliacao: Avaliacao | null }
const ROTULO_RESOLVEU = { sim: "✅ Resolveu", parte: "🤏 Em parte", nao: "❌ Não resolveu" } as const
const ROTULO_NOTA = { super: "🦸 SUPERMAX", bem: "😊 Mandou bem", melhorar: "😐 Dá pra melhorar", "": "" } as const
interface Turno { de: "visitante" | "max"; texto: string; em: number; pagina?: string; cupom?: string; proposta?: boolean }

const hora = (t: number) => new Date(t).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
const paginaCurta = (u: string) => { try { const p = new URL(u).pathname; return p === "/" ? "Página inicial" : decodeURIComponent(p).replace(/^\/produto\//, "").replace(/[-/]+/g, " ").slice(0, 70) } catch { return u.slice(0, 70) } }

export default function ConversasSitePage() {
  const [lista, setLista] = useState<Resumo[] | null>(null)
  const [whats, setWhats] = useState<{ total: number; sim: number; parte: number; nao: number } | null>(null)
  const [erro, setErro] = useState("")
  const [aberta, setAberta] = useState<string | null>(null)
  const [turnos, setTurnos] = useState<Turno[]>([])
  const [busca, setBusca] = useState("")

  useEffect(() => {
    void (async () => {
      try {
        const r = await fetch("/api/admin/site-conversas", { cache: "no-store" })
        if (!r.ok) { setErro("Não consegui carregar as conversas."); return }
        const d = (await r.json()) as { conversas: Resumo[]; whats?: { total: number; sim: number; parte: number; nao: number } | null }
        setLista(d.conversas)
        setWhats(d.whats ?? null)
      } catch { setErro("Não consegui carregar as conversas.") }
    })()
  }, [])

  async function abrir(id: string) {
    setAberta(id); setTurnos([])
    try {
      const r = await fetch(`/api/admin/site-conversas?id=${encodeURIComponent(id)}`, { cache: "no-store" })
      if (r.ok) setTurnos(((await r.json()) as { turnos: Turno[] }).turnos)
    } catch { /* fica vazio */ }
  }

  const filtradas = useMemo(() => {
    const b = busca.trim().toLowerCase()
    return (lista ?? []).filter((c) => !b || c.primeira.toLowerCase().includes(b) || c.pagina.toLowerCase().includes(b))
  }, [lista, busca])

  const hoje = (lista ?? []).filter((c) => new Date(c.fim).toDateString() === new Date().toDateString()).length
  const comCupom = (lista ?? []).filter((c) => c.cupom).length
  const comProposta = (lista ?? []).filter((c) => c.proposta).length
  const avaliadas = (lista ?? []).filter((c) => c.avaliacao)
  const contar = (f: (a: Avaliacao) => boolean) => avaliadas.filter((c) => f(c.avaliacao!)).length
  const pct = (n: number) => (avaliadas.length ? `${Math.round((n / avaliadas.length) * 100)}%` : "—")

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <h1 className="text-[20px] font-semibold text-zinc-900">💬 Conversas do MAX no site</h1>
      <p className="mt-1 text-[13px] text-zinc-500">O que os visitantes perguntam ao MAX na loja (últimos 30 dias). Use para ajustar as ofertas e as respostas dele.</p>

      {erro && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-700">{erro}</p>}
      {!lista && !erro && <p className="mt-4 text-[13px] text-zinc-400">Carregando…</p>}

      {lista && (
        <>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[["Conversas (30 dias)", lista.length], ["Hoje", hoje], ["Receberam cupom", comCupom], ["Pediram proposta", comProposta]].map(([t, n]) => (
              <div key={String(t)} className="rounded-xl border border-zinc-200 bg-white px-3 py-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">{t}</p>
                <p className="text-[22px] font-semibold text-zinc-900">{n}</p>
              </div>
            ))}
          </div>

          <div className="mt-3 rounded-xl border border-zinc-200 bg-white px-3 py-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Avaliação do MAX no site · {avaliadas.length} {avaliadas.length === 1 ? "avaliação" : "avaliações"}</p>
            {avaliadas.length === 0 ? (
              <p className="mt-1 text-[13px] text-zinc-500">Ainda ninguém avaliou. O pedido aparece no fim da conversa, uma vez por visitante.</p>
            ) : (
              <div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-[13.5px] text-zinc-800">
                <span>✅ Resolveu <b>{pct(contar((a) => a.resolveu === "sim"))}</b></span>
                <span>🤏 Em parte <b>{pct(contar((a) => a.resolveu === "parte"))}</b></span>
                <span>❌ Não <b>{pct(contar((a) => a.resolveu === "nao"))}</b></span>
                <span className="text-zinc-400">|</span>
                <span>🦸 SUPERMAX <b>{contar((a) => a.nota === "super")}</b></span>
                <span>😊 Mandou bem <b>{contar((a) => a.nota === "bem")}</b></span>
                <span>😐 Dá pra melhorar <b>{contar((a) => a.nota === "melhorar")}</b></span>
              </div>
            )}
          </div>

          <div className="mt-2 rounded-xl border border-zinc-200 bg-white px-3 py-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Avaliação do MAX no WhatsApp · {whats?.total ?? 0} {whats?.total === 1 ? "avaliação" : "avaliações"} (90 dias)</p>
            {!whats || whats.total === 0 ? (
              <p className="mt-1 text-[13px] text-zinc-500">Ainda ninguém avaliou. O MAX pergunta no fim de uma conversa que terminou bem, no máximo 1 vez a cada 30 dias por cliente.</p>
            ) : (
              <div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-[13.5px] text-zinc-800">
                <span>✅ Resolveu <b>{Math.round((whats.sim / whats.total) * 100)}%</b></span>
                <span>🤏 Em parte <b>{Math.round((whats.parte / whats.total) * 100)}%</b></span>
                <span>❌ Não <b>{Math.round((whats.nao / whats.total) * 100)}%</b></span>
              </div>
            )}
          </div>

          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por assunto ou produto (ex.: fragmentadora, frete, S8000)…" className="mt-4 w-full rounded-xl border border-zinc-300 px-3 py-2 text-[14px]" />

          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <ul className="max-h-[70vh] divide-y divide-zinc-100 overflow-y-auto rounded-xl border border-zinc-200 bg-white">
              {filtradas.length === 0 && <li className="px-3 py-4 text-[13px] text-zinc-400">Nenhuma conversa.</li>}
              {filtradas.map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => void abrir(c.id)} className={`block w-full px-3 py-2.5 text-left hover:bg-zinc-50 ${aberta === c.id ? "bg-emerald-50" : ""}`}>
                    <div className="flex items-center gap-2 text-[11.5px] text-zinc-500">
                      <span>{hora(c.fim)}</span>
                      <span>· {c.perguntas} {c.perguntas === 1 ? "mensagem" : "mensagens"}</span>
                      {c.cupom && <span className="rounded-full bg-rose-50 px-2 py-0.5 font-semibold text-rose-700">🎟️ {c.cupom}</span>}
                      {c.proposta && <span className="rounded-full bg-sky-50 px-2 py-0.5 font-semibold text-sky-700">📝 proposta</span>}
                      {c.avaliacao && (
                        <span className={`rounded-full px-2 py-0.5 font-semibold ${c.avaliacao.resolveu === "nao" ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"}`}>
                          {ROTULO_RESOLVEU[c.avaliacao.resolveu]}{c.avaliacao.nota ? ` · ${ROTULO_NOTA[c.avaliacao.nota]}` : ""}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[13.5px] font-medium text-zinc-800">{c.primeira}</p>
                    {c.pagina && <p className="mt-0.5 truncate text-[11.5px] text-zinc-400">📄 {paginaCurta(c.pagina)}</p>}
                  </button>
                </li>
              ))}
            </ul>

            <div className="max-h-[70vh] overflow-y-auto rounded-xl border border-zinc-200 bg-zinc-50 p-3">
              {!aberta && <p className="text-[13px] text-zinc-400">Clique numa conversa para ler.</p>}
              {aberta && turnos.length === 0 && <p className="text-[13px] text-zinc-400">Carregando…</p>}
              <div className="flex flex-col gap-2">
                {turnos.map((t, i) => (
                  <div key={i} className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-[13px] ${t.de === "visitante" ? "self-end bg-[#0b5cad] text-white" : "self-start bg-white text-zinc-800 shadow-sm"}`}>
                    {t.texto.replace(/^\[figurinha\]\s*/, "")}
                    <span className={`mt-1 block text-[10.5px] ${t.de === "visitante" ? "text-white/70" : "text-zinc-400"}`}>
                      {t.de === "visitante" ? "Visitante" : "MAX"} · {hora(t.em)}{t.cupom ? ` · cupom ${t.cupom}` : ""}{t.proposta ? " · ofereceu proposta" : ""}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
