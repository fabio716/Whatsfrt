"use client"

import { useCallback, useEffect, useMemo, useState } from "react"

// Agenda de retornos: todos os retornos pendentes da equipe, por dia, em ordem de horário.
interface Retorno {
  id: string
  quando: string
  nota: string
  viaMax: boolean
  escolhendo?: string[] | null
  urgente: boolean
  responsavelId: string
  responsavel: string
  contactId: string
  cliente: string
  empresa: string | null
  cidade: string | null
}

const FUSO_MS = 3 * 60 * 60 * 1000
const DIAS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"]

// Data e hora de Brasília, sem depender do fuso do aparelho.
function br(iso: string) {
  const d = new Date(new Date(iso).getTime() - FUSO_MS)
  const dia = `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`
  return {
    chave: d.toISOString().slice(0, 10),
    rotulo: `${DIAS[d.getUTCDay()]}, ${dia}`,
    hora: `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`,
  }
}

// O retorno do MAX começa com "🤖" e às vezes com "URGENTE": tira isso do texto (já vira selo).
const limparNota = (n: string) => n.replace(/^🤖\s*/, "").replace(/^URGENTE\s*[—:-]?\s*/i, "").trim()

export default function AgendaRetornos() {
  const [lista, setLista] = useState<Retorno[] | null>(null)
  const [agora, setAgora] = useState(() => Date.now())
  const [erro, setErro] = useState("")
  const [pessoa, setPessoa] = useState("")
  const [soMax, setSoMax] = useState(false)

  const carregar = useCallback(async () => {
    try {
      const r = await fetch("/api/reminders/agenda", { cache: "no-store" })
      if (!r.ok) throw new Error()
      const j = (await r.json()) as { agora: string; retornos: Retorno[] }
      setLista(j.retornos)
      setAgora(new Date(j.agora).getTime())
      setErro("")
    } catch {
      setErro("Não consegui carregar a agenda. Tentando de novo em instantes…")
    }
  }, [])

  useEffect(() => {
    const primeira = setTimeout(() => void carregar(), 0)
    const t = setInterval(() => void carregar(), 60_000)
    return () => { clearTimeout(primeira); clearInterval(t) }
  }, [carregar])

  const pessoas = useMemo(() => {
    const m = new Map<string, string>()
    for (const r of lista ?? []) m.set(r.responsavelId, r.responsavel)
    return [...m].sort((a, b) => a[1].localeCompare(b[1]))
  }, [lista])

  const grupos = useMemo(() => {
    const filtrada = (lista ?? []).filter((r) => (!pessoa || r.responsavelId === pessoa) && (!soMax || r.viaMax))
    const atrasados = filtrada.filter((r) => new Date(r.quando).getTime() < agora)
    const futuros = filtrada.filter((r) => new Date(r.quando).getTime() >= agora)
    const porDia = new Map<string, { rotulo: string; itens: Retorno[] }>()
    for (const r of futuros) {
      const b = br(r.quando)
      const g = porDia.get(b.chave) ?? { rotulo: b.rotulo, itens: [] }
      g.itens.push(r)
      porDia.set(b.chave, g)
    }
    return { total: filtrada.length, atrasados, dias: [...porDia.values()] }
  }, [lista, pessoa, soMax, agora])

  return (
    <div className="mx-auto max-w-4xl px-4 py-6">
      <header className="mb-4">
        <h1 className="text-xl font-semibold text-zinc-900 md:text-2xl">Agenda de retornos</h1>
        <p className="mt-1 text-[13px] text-zinc-500">Todos os retornos combinados que ainda não foram feitos, de toda a equipe. Atualiza a cada minuto.</p>
      </header>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-[13px] text-zinc-700">
          Responsável
          <select value={pessoa} onChange={(e) => setPessoa(e.target.value)} className="rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-[13px]">
            <option value="">Todos</option>
            {pessoas.map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-[13px] text-zinc-700">
          <input type="checkbox" checked={soMax} onChange={(e) => setSoMax(e.target.checked)} className="h-4 w-4" />
          Só os agendados pelo MAX
        </label>
        {lista && <span className="text-[13px] text-zinc-500">{grupos.total} {grupos.total === 1 ? "retorno" : "retornos"}</span>}
      </div>

      {erro && <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-[13px] text-red-700" role="alert">{erro}</p>}
      {!lista && !erro && <p className="text-[13px] text-zinc-400">Carregando a agenda…</p>}
      {lista && grupos.total === 0 && (
        <p className="rounded-lg border border-zinc-200 bg-white px-4 py-8 text-center text-[13px] text-zinc-500">Nenhum retorno pendente{pessoa || soMax ? " com esse filtro" : ""}. 👌</p>
      )}

      {grupos.atrasados.length > 0 && (
        <Grupo titulo={`Atrasados (${grupos.atrasados.length})`} destaque itens={grupos.atrasados} mostrarDia />
      )}
      {grupos.dias.map((g) => (
        <Grupo key={g.rotulo} titulo={`${g.rotulo.charAt(0).toUpperCase()}${g.rotulo.slice(1)} · ${g.itens.length} ${g.itens.length === 1 ? "retorno" : "retornos"}`} itens={g.itens} />
      ))}
    </div>
  )
}

function Grupo({ titulo, itens, destaque = false, mostrarDia = false }: { titulo: string; itens: Retorno[]; destaque?: boolean; mostrarDia?: boolean }) {
  return (
    <section className="mb-5">
      <h2 className={`mb-2 text-[14px] font-semibold ${destaque ? "text-red-700" : "text-zinc-900"}`}>{titulo}</h2>
      <ul className={`overflow-hidden rounded-lg border bg-white ${destaque ? "border-red-200" : "border-zinc-200"}`}>
        {itens.map((r) => {
          const b = br(r.quando)
          const local = [r.empresa, r.cidade].filter(Boolean).join(" · ")
          return (
            <li key={r.id} className="flex gap-3 border-b border-zinc-100 px-4 py-3 last:border-0">
              <div className="w-16 shrink-0 text-[13px] font-semibold tabular-nums text-zinc-900">
                {b.hora}
                {mostrarDia && <span className="block text-[11px] font-normal text-zinc-500">{b.rotulo.split(", ")[1]}</span>}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[14px] font-semibold text-zinc-900">{r.cliente}</span>
                  {r.urgente && <span className="rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-bold text-red-700">URGENTE</span>}
                  {r.viaMax && <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-800">🤖 MAX</span>}
                  {r.escolhendo && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800" title={`Horários oferecidos: ${r.escolhendo.map((h) => new Date(h).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })).join(" · ")}`}>⏳ cliente escolhendo horário</span>}
                  {r.nota.includes("Cliente escolheu este horário") &&<span className="rounded bg-sky-50 px-1.5 py-0.5 text-[11px] font-semibold text-sky-800">✅ horário escolhido pelo cliente</span>}
                </div>
                {local && <p className="text-[12px] text-zinc-500">{local}</p>}
                {r.nota && <p className="mt-1 line-clamp-3 text-[13px] text-zinc-700">{limparNota(r.nota)}</p>}
                <p className="mt-1 text-[12px] text-zinc-500">Responsável: <b className="font-semibold text-zinc-700">{r.responsavel}</b></p>
              </div>
              <a href={`/admin/chats?contact=${r.contactId}`} className="shrink-0 self-start rounded-md border border-zinc-300 px-2.5 py-1.5 text-[12px] font-semibold text-zinc-700 hover:bg-zinc-50">
                Abrir conversa
              </a>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
