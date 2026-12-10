"use client"

import { useEffect, useState } from "react"

// ─── Rodízio dos clientes do site ───────────────────────────────────────────
// Quem é a próxima vendedora e para quem foi cada cliente do site (e o que ela fez).

interface Envio { id: string; quando: string; tipo: "agora" | "proposta"; cliente: string; contactId: string; vendedora: string; situacao: string; detalhe: string }
interface Estado { fila: { nome: string; ausente: boolean; proxima: boolean }[]; envios: Envio[] }

const SITUACAO: Record<string, { txt: string; cls: string }> = {
  aguardando: { txt: "⏳ Aguardando resposta", cls: "bg-amber-50 text-amber-800" },
  atendeu: { txt: "✅ Vai atender", cls: "bg-emerald-50 text-emerald-700" },
  concluido: { txt: "✔️ Concluído", cls: "bg-zinc-100 text-zinc-600" },
  transferiu: { txt: "↪ Transferiu", cls: "bg-sky-50 text-sky-700" },
  sem_resposta: { txt: "⏱ Sem resposta (passou)", cls: "bg-red-50 text-red-700" },
}

export default function RodizioSitePainel() {
  const [st, setSt] = useState<Estado | null>(null)
  const [erro, setErro] = useState("")

  useEffect(() => {
    const carregar = async () => {
      try {
        const r = await fetch("/api/admin/rodizio-site", { cache: "no-store" })
        if (!r.ok) { setErro("Não consegui carregar o rodízio."); return }
        setSt((await r.json()) as Estado)
      } catch { setErro("Não consegui carregar o rodízio.") }
    }
    void carregar()
    const t = setInterval(() => void carregar(), 30_000)
    return () => clearInterval(t)
  }, [])

  if (!st) return <p className="text-[13px] text-zinc-400">{erro || "Carregando rodízio…"}</p>

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm" aria-label="Rodízio dos clientes do site">
      <h2 className="text-[16px] font-semibold text-zinc-900">🔄 Rodízio dos clientes do site</h2>
      <p className="mt-1 text-[12.5px] text-zinc-500">Cliente que vem do site (MAX) vai para a próxima vendedora de <strong>Vendas</strong>. Quem está &quot;Ausente&quot; é pulada. Atualiza sozinho a cada 30 s.</p>

      <div className="mt-3 flex flex-wrap gap-2">
        {st.fila.length === 0 && <span className="text-[13px] text-red-600">Nenhuma vendedora ativa no setor Vendas.</span>}
        {st.fila.map((v, i) => (
          <span key={v.nome + i} className={`rounded-full px-3 py-1 text-[13px] font-semibold ${v.proxima ? "bg-emerald-600 text-white ring-2 ring-emerald-300" : v.ausente ? "bg-zinc-100 text-zinc-400 line-through" : "bg-zinc-100 text-zinc-700"}`}>
            {v.proxima ? "👉 " : ""}{v.nome}{v.proxima ? " (próxima)" : v.ausente ? " (ausente)" : ""}
          </span>
        ))}
      </div>

      <h3 className="mt-4 text-[13px] font-semibold text-zinc-700">Últimos clientes do site</h3>
      {st.envios.length === 0 ? (
        <p className="mt-1 text-[12.5px] text-zinc-400">Nenhum cliente do site ainda.</p>
      ) : (
        <ul className="mt-2 divide-y divide-zinc-100 rounded-xl border border-zinc-100">
          {st.envios.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-[13px]">
              <span className="w-[92px] shrink-0 text-zinc-500">{new Date(e.quando).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>
              <span>{e.tipo === "proposta" ? "📝" : "🔥"}</span>
              <a href={`/admin/chats?contact=${e.contactId}`} className="font-semibold text-zinc-800 hover:underline">{e.cliente}</a>
              <span className="text-zinc-400">→</span>
              <span className="font-medium text-zinc-700">{e.vendedora}</span>
              <span className={`ml-auto rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${SITUACAO[e.situacao]?.cls ?? ""}`} title={e.detalhe}>{SITUACAO[e.situacao]?.txt ?? e.situacao}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
