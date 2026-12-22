"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"

// ─── Faixa de pendências ─────────────────────────────────────────────────────
// Selos piscando no topo da tela, para todos, quando há algo parado:
// cliente na fila, cliente esperando resposta, retorno atrasado e (para quem
// confere) spam do MAX. Fica no fluxo da página, então não cobre o chat.

interface Item { total: number; maisAntigoMin: number; contactId: string | null }
interface Pendencias { atendimento: Item; resposta: Item; retornos: Item; spam: number; ferias?: { volta: string; naFila: number } | null }

const CHECAR_A_CADA_MS = 30_000

function tempo(min: number): string {
  if (min < 1) return "agora"
  if (min < 60) return `há ${min} min`
  const h = Math.floor(min / 60)
  return h < 24 ? `há ${h}h${String(min % 60).padStart(2, "0")}` : `há ${Math.floor(h / 24)} dia(s)`
}

const abrir = (contactId: string | null) => (contactId ? `/admin/chats?contact=${contactId}` : "/admin/chats")

export default function FaixaPendencias() {
  const [p, setP] = useState<Pendencias | null>(null)

  const carregar = useCallback(async () => {
    try {
      const res = await fetch("/api/pendencias", { cache: "no-store" })
      if (res.ok) setP((await res.json()) as Pendencias)
    } catch {
      // sem conexão: tenta no próximo ciclo
    }
  }, [])

  useEffect(() => {
    void (async () => { await carregar() })()
    const timer = setInterval(() => void carregar(), CHECAR_A_CADA_MS)
    const aoMudar = () => void carregar()
    window.addEventListener("spam-conferido", aoMudar)
    window.addEventListener("focus", aoMudar)
    return () => {
      clearInterval(timer)
      window.removeEventListener("spam-conferido", aoMudar)
      window.removeEventListener("focus", aoMudar)
    }
  }, [carregar])

  if (!p) return null
  const selos: { chave: string; href: string; texto: string; detalhe: string; cor: string }[] = []
  // Férias coletivas: quem está na fila já foi atendido pelo MAX, com retorno marcado para a volta.
  if (p.ferias) {
    if (p.ferias.naFila > 0) selos.push({ chave: "fila", href: "/admin/fila", texto: `🏖️ Com o MAX · retorno ${p.ferias.volta} (${p.ferias.naFila})`, detalhe: "", cor: "bg-sky-700 ring-sky-300" })
  } else if (p.atendimento.total > 0) selos.push({ chave: "fila", href: "/admin/fila", texto: `Aguardando atendimento (${p.atendimento.total})`, detalhe: tempo(p.atendimento.maisAntigoMin), cor: "bg-red-600 ring-red-300" })
  if (p.resposta.total > 0) selos.push({ chave: "resp", href: abrir(p.resposta.contactId), texto: `Cliente aguardando retorno (${p.resposta.total})`, detalhe: tempo(p.resposta.maisAntigoMin), cor: "bg-orange-600 ring-orange-300" })
  if (p.retornos.total > 0) selos.push({ chave: "ret", href: "/admin/retornos", texto: `Retorno atrasado (${p.retornos.total})`, detalhe: tempo(p.retornos.maisAntigoMin), cor: "bg-amber-600 ring-amber-300" })
  if (p.spam > 0) selos.push({ chave: "spam", href: "/admin/spam", texto: `🛡️ Analisar spam (${p.spam})`, detalhe: "", cor: "bg-zinc-900 ring-zinc-400" })
  if (selos.length === 0) return null

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-zinc-200 bg-zinc-50 px-3 py-2" role="status" aria-live="polite">
      {selos.map((s) => (
        <Link
          key={s.chave}
          href={s.href}
          className={`flex animate-pulse items-center gap-2 rounded-full px-3.5 py-1.5 text-[12.5px] font-bold uppercase tracking-wide text-white shadow ring-2 hover:[animation:none] ${s.cor}`}
        >
          <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-white" />
          </span>
          {s.texto}
          {s.detalhe && <span className="font-medium normal-case opacity-90">· {s.detalhe}</span>}
        </Link>
      ))}
    </div>
  )
}
