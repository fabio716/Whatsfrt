"use client"

import { useCallback, useEffect, useState } from "react"
import { EVENTO_ABRIR_TREINAMENTO, imprimirCertificado } from "../components/TreinamentoMeta"

interface Pessoa { id: string; name: string; role: "ADMIN" | "AGENT"; registro: { concluidoEm: string; erros: number } | null }

// Quem já fez o treinamento obrigatório do WhatsApp oficial.
export default function TreinamentoPainel() {
  const [equipe, setEquipe] = useState<Pessoa[] | null>(null)
  const [erro, setErro] = useState("")

  const carregar = useCallback(async () => {
    const r = await fetch("/api/treinamento?todos=1", { cache: "no-store" }).catch(() => null)
    if (!r?.ok) { setErro("Não consegui carregar a equipe."); return }
    setEquipe(((await r.json()) as { equipe: Pessoa[] }).equipe)
  }, [])
  useEffect(() => {
    void (async () => { await carregar() })()
  }, [carregar])

  const refazer = async (p: Pessoa) => {
    if (!confirm(`Pedir para ${p.name} refazer o treinamento? Ele abre de novo, obrigatório, na próxima vez que entrar.`)) return
    const r = await fetch(`/api/treinamento?userId=${encodeURIComponent(p.id)}`, { method: "DELETE" })
    if (!r.ok) { alert("Não foi possível."); return }
    void carregar()
  }

  const vendedoras = (equipe ?? []).filter((p) => p.role === "AGENT")
  const feitos = vendedoras.filter((p) => p.registro).length

  return (
    <div className="h-full overflow-y-auto bg-zinc-50 p-6">
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-zinc-900">🎓 Treinamento — WhatsApp oficial</h1>
            <p className="mt-0.5 text-[13px] text-zinc-500">Obrigatório para a equipe: abre sozinho ao entrar e só libera o sistema quando a pessoa conclui. É um simulador: nada é enviado a clientes.</p>
          </div>
          <button type="button" onClick={() => window.dispatchEvent(new Event(EVENTO_ABRIR_TREINAMENTO))}
            className="rounded-xl bg-zinc-900 px-4 py-2.5 text-[13px] font-semibold text-white hover:bg-zinc-700">Fazer o treinamento (prévia)</button>
        </div>

        {erro && <p className="rounded-xl bg-red-50 px-4 py-3 text-[13px] text-red-700">{erro}</p>}

        {equipe && (
          <div className="rounded-2xl border border-zinc-100 bg-white p-5 shadow-sm">
            <p className="text-[14px] font-semibold text-zinc-800">{feitos} de {vendedoras.length} da equipe concluíram</p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-zinc-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${vendedoras.length ? (feitos / vendedoras.length) * 100 : 0}%` }} /></div>
            <ul className="mt-4 divide-y divide-zinc-100">
              {equipe.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className="text-[13.5px] text-zinc-800"><strong>{p.name}</strong>{p.role === "ADMIN" && <span className="ml-2 text-[11px] text-zinc-400">administrador (opcional)</span>}</span>
                  {p.registro ? (
                    <span className="flex items-center gap-3 text-[12.5px]">
                      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
                        ✅ {new Date(p.registro.concluidoEm).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                      </span>
                      <span className={p.registro.erros > 5 ? "font-semibold text-amber-700" : "text-zinc-500"}>{p.registro.erros} erro(s) nos exercícios</span>
                      <button type="button" onClick={() => imprimirCertificado(p.name, p.registro!.concluidoEm)} className="text-sky-700 underline">certificado</button>
                      <button type="button" onClick={() => void refazer(p)} className="text-zinc-400 underline hover:text-zinc-700">refazer</button>
                    </span>
                  ) : (
                    <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[12.5px] font-semibold text-amber-700 ring-1 ring-inset ring-amber-200">Pendente</span>
                  )}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[11.5px] text-zinc-400">Muitos erros nos exercícios indicam quem vale acompanhar de perto nos primeiros dias.</p>
          </div>
        )}
      </div>
    </div>
  )
}
