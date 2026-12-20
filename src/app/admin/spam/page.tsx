"use client"

import { useCallback, useEffect, useState } from "react"

// ─── Conferência do spam encerrado pelo MAX ──────────────────────────────────
// Cada conversa que o MAX encerrou como spam aparece aqui. "Confirmar spam"
// mantém; "Não é spam" devolve o cliente para a fila e ensina o MAX.
// Só administradores e a Júlia (a API confere).

interface Caso {
  id: string
  contactId: string
  nome: string
  numero: string
  texto: string
  resumo: string
  em: string
  status: "PENDENTE" | "SPAM" | "NAO_SPAM"
  revisadoPor?: string
  revisadoEm?: string
}

const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })

function numeroBonito(n: string): string {
  const d = n.replace(/\D/g, "")
  if (d.length < 12) return n
  return `+${d.slice(0, 2)} ${d.slice(2, 4)} ${d.slice(4, d.length - 4)}-${d.slice(-4)}`
}

export default function SpamPage() {
  const [casos, setCasos] = useState<Caso[] | null>(null)
  const [erro, setErro] = useState("")
  const [ocupado, setOcupado] = useState("")
  const [filtro, setFiltro] = useState<"PENDENTE" | "TODOS">("PENDENTE")

  const carregar = useCallback(async () => {
    try {
      const res = await fetch("/api/spam", { cache: "no-store" })
      const dados = (await res.json().catch(() => null)) as Caso[] | { error?: string } | null
      if (!res.ok || !Array.isArray(dados)) {
        setErro((dados && !Array.isArray(dados) && dados.error) || "Não foi possível carregar a lista.")
        setCasos([])
        return
      }
      setErro("")
      setCasos(dados)
    } catch {
      setErro("Sem conexão. Tente de novo.")
    }
  }, [])

  useEffect(() => {
    void (async () => { await carregar() })()
  }, [carregar])

  const conferir = async (id: string, veredito: "SPAM" | "NAO_SPAM") => {
    if (ocupado) return
    setOcupado(id)
    setErro("")
    try {
      const res = await fetch("/api/spam", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, veredito }) })
      const dados = (await res.json().catch(() => null)) as Caso | { error?: string } | null
      if (!res.ok || !dados || !("status" in dados)) {
        setErro((dados && "error" in dados && dados.error) || "Não foi possível registrar. Tente de novo.")
        return
      }
      setCasos((lista) => (lista ?? []).map((c) => (c.id === id ? dados : c)))
      window.dispatchEvent(new Event("spam-conferido"))
    } catch {
      setErro("Sem conexão. Tente de novo.")
    } finally {
      setOcupado("")
    }
  }

  const pendentes = (casos ?? []).filter((c) => c.status === "PENDENTE")
  const visiveis = filtro === "PENDENTE" ? pendentes : (casos ?? [])

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
      <h1 className="text-[22px] font-bold text-zinc-900">🛡️ Conferência de spam do MAX</h1>
      <p className="mt-1 max-w-2xl text-[13.5px] leading-relaxed text-zinc-600">
        Fora do horário, quando o MAX entende que a mensagem é propaganda, golpe ou bolão, ele manda o aviso
        &quot;Este canal é somente para atendimento da FRT Automação&quot; e encerra a conversa, sem passar para ninguém.
        Confira cada caso: <b>Confirmar spam</b> mantém. <b>Não é spam</b> devolve o cliente para a fila de espera e ensina o MAX a atender mensagens parecidas.
      </p>

      <div className="mt-5 flex items-center gap-2" role="tablist" aria-label="Filtro">
        {(["PENDENTE", "TODOS"] as const).map((f) => (
          <button
            key={f}
            type="button"
            role="tab"
            aria-selected={filtro === f}
            onClick={() => setFiltro(f)}
            className={`rounded-full px-3.5 py-1.5 text-[13px] font-medium ${filtro === f ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200"}`}
          >
            {f === "PENDENTE" ? `Para conferir (${pendentes.length})` : `Todos (${casos?.length ?? 0})`}
          </button>
        ))}
      </div>

      {erro && <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-700">{erro}</p>}

      {casos === null ? (
        <p className="mt-6 text-[13px] text-zinc-500">Carregando…</p>
      ) : visiveis.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-zinc-300 bg-white px-5 py-10 text-center">
          <p className="text-[14px] font-medium text-zinc-700">{filtro === "PENDENTE" ? "Nada para conferir agora. 👍" : "O MAX ainda não encerrou nenhuma conversa como spam."}</p>
          <p className="mt-1 text-[12.5px] text-zinc-500">Quando ele encerrar uma conversa como spam, ela aparece aqui.</p>
        </div>
      ) : (
        <ul className="mt-5 space-y-3">
          {visiveis.map((c) => (
            <li key={c.id} className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-[14.5px] font-semibold text-zinc-900">
                  {c.nome} <span className="font-normal text-zinc-500">· {numeroBonito(c.numero)}</span>
                </p>
                <p className="text-[12px] text-zinc-500">Encerrado em {dataHora(c.em)}</p>
              </div>
              <blockquote className="mt-2 whitespace-pre-wrap rounded-lg bg-zinc-50 px-3 py-2 text-[13.5px] text-zinc-800">{c.texto}</blockquote>
              {c.resumo && <p className="mt-1.5 text-[12.5px] text-zinc-500">MAX: {c.resumo}</p>}

              {c.status === "PENDENTE" ? (
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <button
                    type="button"
                    disabled={ocupado !== ""}
                    onClick={() => void conferir(c.id, "SPAM")}
                    className="rounded-xl bg-zinc-900 px-4 py-2.5 text-[13.5px] font-semibold text-white hover:bg-zinc-800 disabled:opacity-60"
                  >
                    {ocupado === c.id ? "Registrando…" : "Confirmar spam"}
                  </button>
                  <button
                    type="button"
                    disabled={ocupado !== ""}
                    onClick={() => void conferir(c.id, "NAO_SPAM")}
                    className="rounded-xl border border-emerald-600 px-4 py-2.5 text-[13.5px] font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-60"
                  >
                    Não é spam: devolver para a fila
                  </button>
                </div>
              ) : (
                <p className={`mt-3 inline-block rounded-full px-3 py-1 text-[12px] font-semibold ${c.status === "SPAM" ? "bg-zinc-100 text-zinc-700" : "bg-emerald-50 text-emerald-700"}`}>
                  {c.status === "SPAM" ? "Spam confirmado" : "Não era spam: voltou para a fila"}
                  {c.revisadoPor ? ` · ${c.revisadoPor}${c.revisadoEm ? `, ${dataHora(c.revisadoEm)}` : ""}` : ""}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
