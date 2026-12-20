"use client"

import { useCallback, useEffect, useState } from "react"
import { usePathname, useRouter } from "next/navigation"
import Mascote from "@/components/ui/Mascote"

// ─── Conferência de spam: apresentação + selo ───────────────────────────────
// Só para quem pode conferir (administradores e a Júlia). Na primeira vez que a
// pessoa abre o sistema depois da novidade, aparece a apresentação da função.
// Depois, um selo no canto mostra quantos casos esperam conferência.

interface Resumo { pode: boolean; pendentes: number; apresentado: boolean }

const CHECAR_A_CADA_MS = 60_000

export default function SpamConferencia() {
  const [r, setR] = useState<Resumo | null>(null)
  const [fechando, setFechando] = useState(false)
  const router = useRouter()
  const pathname = usePathname()

  const carregar = useCallback(async () => {
    try {
      const res = await fetch("/api/spam?resumo=1", { cache: "no-store" })
      if (res.ok) setR((await res.json()) as Resumo)
    } catch {
      // sem conexão: tenta no próximo ciclo
    }
  }, [])

  useEffect(() => {
    void (async () => { await carregar() })()
    const timer = setInterval(() => void carregar(), CHECAR_A_CADA_MS)
    const aoConferir = () => void carregar()
    window.addEventListener("spam-conferido", aoConferir)
    return () => {
      clearInterval(timer)
      window.removeEventListener("spam-conferido", aoConferir)
    }
  }, [carregar])

  if (!r?.pode) return null

  const marcarVisto = async (abrir: boolean) => {
    setFechando(true)
    await fetch("/api/spam", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ apresentado: true }) }).catch(() => null)
    setR((x) => (x ? { ...x, apresentado: true } : x))
    setFechando(false)
    if (abrir) router.push("/admin/spam")
  }

  if (!r.apresentado) {
    return (
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-3 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="spam-novidade">
        <div className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl">
          <div className="flex items-center gap-3 bg-zinc-900 px-5 py-4 text-white">
            <Mascote className="h-12 w-12 shrink-0 rounded-2xl" title="MAX, da FRT" humor="feliz" />
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-wide text-emerald-300">Nova função para você</p>
              <p id="spam-novidade" className="text-[17px] font-bold leading-tight">Conferência de spam do MAX</p>
            </div>
          </div>
          <div className="space-y-3 px-5 py-5 text-[14px] leading-relaxed text-zinc-700">
            <p>Fora do horário, quando chega propaganda, golpe ou bolão, o MAX agora responde <i>&quot;Este canal é somente para atendimento da FRT Automação&quot;</i> e encerra a conversa, sem passar para ninguém.</p>
            <p><b>Você confere cada caso:</b></p>
            <ul className="list-disc space-y-1 pl-5">
              <li><b>Confirmar spam</b>: estava certo, fica encerrado.</li>
              <li><b>Não é spam</b>: o cliente volta para a fila de espera, e o MAX aprende a atender mensagens parecidas.</li>
            </ul>
            <p className="text-[13px] text-zinc-500">Quando houver casos para conferir, aparece um selo 🛡️ no canto da tela.</p>
            <div className="flex flex-col gap-2 pt-1 sm:flex-row">
              <button type="button" disabled={fechando} onClick={() => void marcarVisto(true)} className="flex-1 rounded-xl bg-emerald-600 px-4 py-3 text-[14.5px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">
                Abrir a conferência
              </button>
              <button type="button" disabled={fechando} onClick={() => void marcarVisto(false)} className="rounded-xl border border-zinc-300 px-4 py-3 text-[14px] font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-60">
                Entendi
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (r.pendentes === 0 || pathname === "/admin/spam") return null
  return (
    <button
      type="button"
      onClick={() => router.push("/admin/spam")}
      className="fixed bottom-4 left-4 z-[60] flex animate-pulse items-center gap-2 rounded-full bg-red-600 px-5 py-3 text-[15px] font-bold uppercase tracking-wide text-white shadow-xl ring-4 ring-red-300 hover:bg-red-700 hover:[animation:none] md:left-[296px]"
      aria-label={`Analisar spam: ${r.pendentes} conversas para conferir`}
    >
      <span className="relative flex h-3 w-3" aria-hidden="true">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" />
        <span className="relative inline-flex h-3 w-3 rounded-full bg-white" />
      </span>
      🛡️ Analisar spam ({r.pendentes})
    </button>
  )
}
