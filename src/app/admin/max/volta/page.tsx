"use client"

import { useCallback, useEffect, useState } from "react"
import MaxPagina from "../MaxPagina"

// Organizar os retornos da volta: cada cliente recebe 3 horários livres da agenda da pessoa
// dona do retorno (6 no mesmo dia, 3 de manhã e 3 à tarde, reservados só para ele) e escolhe de 1 a 6.
interface Item { reminderId: string; cliente: string; dono: string; urgente: boolean; horariosTexto: string[]; via: "texto" | "modelo" }
interface Dados { plano: Item[]; modelo: { status: string | null; erro: string | null } }

const STATUS: Record<string, string> = { APPROVED: "✅ Aprovado pela Meta", PENDING: "⏳ Em análise na Meta", REJECTED: "❌ Recusado pela Meta", PAUSED: "⏸️ Pausado pela Meta" }

export default function Pagina() {
  const [d, setD] = useState<Dados | null>(null)
  const [msg, setMsg] = useState("")
  const [ocupado, setOcupado] = useState(false)
  const [telefone, setTelefone] = useState("")

  const carregar = useCallback(async () => {
    const r = await fetch("/api/admin/max/volta", { cache: "no-store" })
    if (r.ok) setD((await r.json()) as Dados)
    else setMsg("Não consegui carregar o plano.")
  }, [])
  useEffect(() => {
    let vivo = true
    fetch("/api/admin/max/volta", { cache: "no-store" })
      .then(async (r) => { if (!vivo) return; if (r.ok) setD((await r.json()) as Dados); else setMsg("Não consegui carregar o plano.") })
      .catch(() => { if (vivo) setMsg("Sem conexão.") })
    return () => { vivo = false }
  }, [])

  const acao = async (a: "criar-modelo" | "enviar") => {
    if (a === "enviar" && !window.confirm(`Enviar a oferta de horário para ${d?.plano.length ?? 0} cliente(s), um a cada 30 segundos? Quem está fora da janela de 24 h recebe o modelo da Meta (tem custo por mensagem).`)) return
    setOcupado(true); setMsg("")
    try {
      const r = await fetch("/api/admin/max/volta", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: a }) })
      const p = (await r.json().catch(() => ({}))) as { erro?: string; total?: number; status?: string }
      setMsg(r.ok ? (a === "enviar" ? `Enviando para ${p.total} cliente(s), um a cada 30 s. Pode fechar esta tela.` : "Modelo enviado para a Meta aprovar. Costuma levar algumas horas.") : p.erro || "Não deu certo.")
      await carregar()
    } catch { setMsg("Sem conexão. Tente de novo.") }
    setOcupado(false)
  }

  const testar = async () => {
    setOcupado(true); setMsg("")
    try {
      const r = await fetch("/api/admin/max/volta", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "testar", telefone }) })
      const p = (await r.json().catch(() => ({}))) as { erro?: string; horarios?: string[] }
      setMsg(r.ok ? `Teste enviado! Responda no WhatsApp com um número de 1 a 6. Horários oferecidos: ${(p.horarios ?? []).join(" · ")}. Depois confira o retorno de teste na Agenda de retornos.` : p.erro || "Não deu certo.")
    } catch { setMsg("Sem conexão. Tente de novo.") }
    setOcupado(false)
  }

  const precisaModelo = (d?.plano ?? []).some((p) => p.via === "modelo")
  const st = d?.modelo.status
  return (
    <MaxPagina titulo="Organizar retornos da volta" descricao="Cada cliente que o MAX deixou para retorno recebe 6 horários livres no mesmo dia, 3 de manhã e 3 à tarde, da agenda da pessoa dele (reservados só para ele) e escolhe respondendo de 1 a 6. O retorno muda sozinho para o horário escolhido.">
      {msg && <p role="status" className="rounded-lg bg-zinc-100 px-3 py-2 text-[13px] text-zinc-800">{msg}</p>}
      {!d && !msg && <p className="text-[13px] text-zinc-400">Carregando…</p>}
      {d && (
        <>
          <section className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
            <p className="text-[13px] font-semibold text-zinc-800">🧪 Testar primeiro (só para um número da equipe)</p>
            <p className="mt-1 text-[12.5px] text-zinc-600">Mande um &quot;oi&quot; para o WhatsApp da FRT pelo número de teste, coloque o número aqui e envie. Nenhum cliente recebe nada. O teste cria um retorno de teste na sua agenda.</p>
            <div className="mt-2 flex gap-2">
              <input value={telefone} onChange={(e) => setTelefone(e.target.value)} inputMode="tel" placeholder="55 43 99999-9999" aria-label="Número de teste" className="min-w-0 flex-1 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-[13px]" />
              <button type="button" disabled={ocupado || telefone.replace(/\D/g, "").length < 12} onClick={() => void testar()} className="rounded-xl bg-amber-600 px-3 py-2 text-[13px] font-semibold text-white hover:bg-amber-700 disabled:opacity-40">Enviar teste</button>
            </div>
          </section>

          <section className="rounded-2xl border border-zinc-200 bg-white p-4">
            <p className="text-[13px] font-semibold text-zinc-800">Modelo da mensagem (para quem falou com a FRT há mais de 24 h)</p>
            <p className="mt-1 text-[13px] text-zinc-600">{d.modelo.erro ? `Não consegui consultar a Meta: ${d.modelo.erro}` : st ? STATUS[st] ?? st : "Ainda não criado."}</p>
            {!st && !d.modelo.erro && (
              <button type="button" disabled={ocupado} onClick={() => void acao("criar-modelo")} className="mt-2 rounded-xl border border-emerald-600 bg-white px-3 py-2 text-[13px] font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50">
                Criar o modelo na Meta
              </button>
            )}
          </section>

          <section className="rounded-2xl border border-zinc-200 bg-white">
            <p className="border-b border-zinc-100 px-4 py-2.5 text-[13px] font-semibold text-zinc-800">{d.plano.length} cliente(s) vão receber horários</p>
            {d.plano.length === 0 ? (
              <p className="px-4 py-3 text-[13px] text-zinc-500">Nenhum retorno do MAX esperando horário (ou todos já receberam a oferta).</p>
            ) : (
              <ul className="divide-y divide-zinc-100">
                {d.plano.map((p) => (
                  <li key={p.reminderId} className="px-4 py-2.5 text-[13px]">
                    <p className="font-semibold text-zinc-900">{p.urgente && <span className="mr-1 rounded bg-red-50 px-1.5 py-0.5 text-[11px] text-red-700">URGENTE</span>}{p.cliente} <span className="font-normal text-zinc-500">· com {p.dono} · {p.via === "texto" ? "texto (dentro de 24 h)" : "modelo da Meta"}</span></p>
                    <p className="mt-0.5 text-zinc-600">{p.horariosTexto[0]?.replace(/ às .*/, "")} · manhã: {p.horariosTexto.slice(0, 3).map((h) => h.replace(/.* às /, "")).join(", ")} · tarde: {p.horariosTexto.slice(3).map((h) => h.replace(/.* às /, "")).join(", ")}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <button type="button" disabled={ocupado || d.plano.length === 0 || (precisaModelo && st !== "APPROVED")} onClick={() => void acao("enviar")}
            className="w-full rounded-2xl bg-emerald-600 px-4 py-3 text-[14px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-40">
            Enviar os horários (um cliente a cada 30 s)
          </button>
          {precisaModelo && st !== "APPROVED" && <p className="text-[12px] text-zinc-500">O envio libera quando o modelo estiver aprovado pela Meta.</p>}
        </>
      )}
    </MaxPagina>
  )
}
