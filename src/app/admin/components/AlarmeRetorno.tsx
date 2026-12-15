"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import Mascote from "@/components/ui/Mascote"

// ─── Alarme do retorno na hora marcada ───────────────────────────────────────
// Em qualquer tela do sistema: quando chega a hora de um retorno da pessoa, abre
// um alarme em tela cheia, com som repetindo, que só fecha quando ela responde
// ("Vou atender agora" abre a conversa; "Adiar 10 min" toca de novo depois).

interface Alarme {
  id: string
  dueAt: string
  note: string
  contact: { id: string; name: string; empresa: string | null }
}

const CHECAR_A_CADA_MS = 30_000
const BIPE_A_CADA_MS = 2_500

function hora(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
}

// Três bipes curtos (sem arquivo de áudio). O navegador só toca depois que a pessoa
// clicou em algo na página; se ainda não deixou, o alarme aparece sem som.
function tocarBipe(ctx: AudioContext): void {
  const inicio = ctx.currentTime
  for (let i = 0; i < 3; i++) {
    const osc = ctx.createOscillator()
    const vol = ctx.createGain()
    osc.type = "square"
    osc.frequency.value = i === 1 ? 1050 : 880
    vol.gain.setValueAtTime(0.0001, inicio + i * 0.25)
    vol.gain.exponentialRampToValueAtTime(0.25, inicio + i * 0.25 + 0.02)
    vol.gain.exponentialRampToValueAtTime(0.0001, inicio + i * 0.25 + 0.18)
    osc.connect(vol).connect(ctx.destination)
    osc.start(inicio + i * 0.25)
    osc.stop(inicio + i * 0.25 + 0.2)
  }
}

export default function AlarmeRetorno() {
  const [alarmes, setAlarmes] = useState<Alarme[]>([])
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState("")
  const audio = useRef<AudioContext | null>(null)
  const router = useRouter()

  const carregar = useCallback(async () => {
    try {
      const res = await fetch("/api/reminders/alarme", { cache: "no-store" })
      if (!res.ok) return
      setAlarmes((await res.json()) as Alarme[])
    } catch {
      // sem conexão: tenta de novo no próximo ciclo
    }
  }, [])

  useEffect(() => {
    void (async () => { await carregar() })()
    const timer = setInterval(() => void carregar(), CHECAR_A_CADA_MS)
    const aoVoltar = () => { if (document.visibilityState === "visible") void carregar() }
    document.addEventListener("visibilitychange", aoVoltar)
    // Destrava o som no primeiro clique da pessoa na página.
    const destravar = () => {
      try {
        audio.current ??= new AudioContext()
        void audio.current.resume()
      } catch { /* navegador sem áudio */ }
    }
    window.addEventListener("pointerdown", destravar)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", aoVoltar)
      window.removeEventListener("pointerdown", destravar)
    }
  }, [carregar])

  const atual = alarmes[0]

  // Som + vibração + título piscando enquanto houver alarme aberto.
  useEffect(() => {
    if (!atual) return
    const tituloOriginal = document.title
    let pisca = false
    const tocar = () => {
      try {
        audio.current ??= new AudioContext()
        if (audio.current.state === "running") tocarBipe(audio.current)
        else void audio.current.resume()
      } catch { /* sem áudio */ }
      navigator.vibrate?.([300, 150, 300])
      pisca = !pisca
      document.title = pisca ? `⏰ RETORNO: ${atual.contact.name}` : tituloOriginal
    }
    tocar()
    const timer = setInterval(tocar, BIPE_A_CADA_MS)
    return () => {
      clearInterval(timer)
      document.title = tituloOriginal
    }
  }, [atual])

  if (!atual) return null

  const responder = async (adiar: boolean) => {
    if (enviando) return
    setEnviando(true)
    setErro("")
    try {
      const res = await fetch("/api/reminders/alarme", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: atual.id, adiar }),
      })
      if (!res.ok) {
        setErro("Não foi possível registrar. Confira a internet e tente de novo.")
        return
      }
      setAlarmes((a) => a.filter((x) => x.id !== atual.id))
      if (!adiar) router.push(`/admin/chats?contact=${atual.contact.id}`)
    } catch {
      setErro("Sem conexão. Tente de novo.")
    } finally {
      setEnviando(false)
    }
  }

  const resumo = atual.note.replace(/^🤖\s*/, "")

  return (
    <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-4" role="alertdialog" aria-modal="true" aria-labelledby="alarme-titulo">
      <div className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="flex items-center gap-3 bg-red-600 px-5 py-4 text-white">
          <span className="animate-pulse text-3xl" aria-hidden="true">⏰</span>
          <div>
            <p id="alarme-titulo" className="text-lg font-bold leading-tight">Hora do retorno!</p>
            <p className="text-[13px] text-red-100">Marcado para as {hora(atual.dueAt)}</p>
          </div>
        </div>
        <div className="space-y-4 px-5 py-5">
          <div className="flex items-start gap-3">
            <Mascote className="h-14 w-14 shrink-0 rounded-2xl" title="MAX, da FRT" humor="surpreso" />
            <div className="min-w-0">
              <p className="text-[17px] font-semibold text-zinc-900">{atual.contact.name}</p>
              {atual.contact.empresa && <p className="text-[13px] text-zinc-500">{atual.contact.empresa}</p>}
              {resumo && <p className="mt-2 whitespace-pre-wrap text-[14px] leading-snug text-zinc-700">{resumo}</p>}
            </div>
          </div>
          {alarmes.length > 1 && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800">Depois deste, mais {alarmes.length - 1} retorno(s) na hora.</p>
          )}
          {erro && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-[12.5px] text-red-700">{erro}</p>}
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => void responder(false)}
              disabled={enviando}
              className="flex-1 rounded-xl bg-emerald-600 px-4 py-3 text-[15px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              Vou atender agora
            </button>
            <button
              type="button"
              onClick={() => void responder(true)}
              disabled={enviando}
              className="rounded-xl border border-zinc-300 px-4 py-3 text-[14px] font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-60"
            >
              Adiar 10 min
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
