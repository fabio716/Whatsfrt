"use client"

import { useEffect, useState } from "react"
import Mascote from "@/components/ui/Mascote"

// ─── Boas-vindas da volta das férias ───────────────────────────────────────
// Nos 3 primeiros dias depois das férias coletivas, a primeira vez que cada pessoa abre o
// sistema aparece esta mensagem (uma vez por pessoa e por férias, guardado no navegador).
// Ao continuar, segue a tela de retornos de sempre ("Estou ciente"), com o que o MAX agendou.
export default function BoasVindasVolta() {
  const [dados, setDados] = useState<{ nome: string; ano: number; chave: string } | null>(null)

  useEffect(() => {
    let vivo = true
    fetch("/api/me/volta", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { mostrar?: boolean; volta?: string; ano?: number; nome?: string; usuario?: string } | null) => {
        if (!vivo || !d?.mostrar || !d.volta || !d.usuario) return
        const chave = `frtVoltaVista:${d.usuario}:${d.volta.slice(0, 10)}`
        try { if (localStorage.getItem(chave)) return } catch { /* sem localStorage: mostra */ }
        setDados({ nome: d.nome ?? "", ano: d.ano ?? new Date().getFullYear(), chave })
      })
      .catch(() => {})
    return () => { vivo = false }
  }, [])

  if (!dados) return null
  const continuar = () => {
    try { localStorage.setItem(dados.chave, "1") } catch { /* ok */ }
    setDados(null)
  }
  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="volta-titulo">
      <div className="w-full max-w-lg overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="bg-gradient-to-br from-emerald-500 to-emerald-700 px-6 pb-5 pt-6 text-white">
          <div className="flex items-center gap-3">
            <Mascote className="h-14 w-14 rounded-2xl bg-white/15" humor="feliz" />
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-wider text-emerald-100">De volta das férias 🌅</p>
              <h2 id="volta-titulo" className="text-[22px] font-bold leading-tight">Que bom ter você de volta{dados.nome ? `, ${dados.nome}` : ""}!</h2>
            </div>
          </div>
        </div>
        <div className="space-y-3 px-6 py-5 text-[14.5px] leading-relaxed text-zinc-700">
          <p>Que <b>{dados.ano}</b> seja um ano <b>abençoado por Deus</b>, com saúde, paz e muitas conquistas para você e para a sua família. 🙏</p>
          <p>Enquanto você descansava, o <b>MAX</b> cuidou dos nossos clientes: respondeu, vendeu pelo site e deixou anotado, com horário, cada pessoa que precisa de você.</p>
          <p>Agora é com a gente. Cada cliente atendido com carinho é uma semente plantada, e juntos vamos fazer deste o <b>nosso melhor ano</b>! 💚</p>
          <p className="rounded-xl bg-emerald-50 px-3 py-2 text-[13px] text-emerald-800">Na próxima tela estão os <b>retornos que o MAX agendou para você</b>, em horários diferentes. Confira e assuma cada um. 😉</p>
        </div>
        <div className="border-t border-zinc-100 px-6 py-4">
          <button type="button" onClick={continuar} autoFocus className="w-full rounded-2xl bg-emerald-600 px-4 py-3 text-[15px] font-semibold text-white hover:bg-emerald-700">
            Vamos começar! 💪
          </button>
        </div>
      </div>
    </div>
  )
}
