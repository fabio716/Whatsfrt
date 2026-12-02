"use client"

import { useEffect, useState } from "react"

// Seção MAX: o personagem do assistente virtual e as figurinhas dele no WhatsApp.
// Liga/desliga geral, lista de teste, teto por conversa e cada figurinha (ligada, estática ou animada).

interface Figurinha {
  id: string; nome: string; quando: string; arquivo: string
  ativa: boolean; animada: boolean
  maximoPorConversa: number; bloqueiaEmDelicado: boolean; exigePedido: boolean
  enviadas30d: number; problemas30d: number
}
interface Estado {
  ativo: boolean; numerosTeste: string; porConversa: number
  assistenteLigado: boolean; provedorOk: boolean; intervaloGlobal: number
  figurinhas: Figurinha[]
  recentes: { id: string; figurinha: string; estado: string; animada: boolean; quando: string; contato: string }[]
}

const ESTADO: Record<string, string> = { ENVIADA: "enviada", RESERVADA: "em envio", FALHOU: "recusada pelo provedor", INCERTA: "sem confirmação do provedor" }

export default function MaxPainel() {
  const [st, setSt] = useState<Estado | null>(null)
  const [f, setF] = useState<{ ativo: boolean; numerosTeste: string; porConversa: number; figurinhas: Record<string, { ativa: boolean; animada: boolean }> } | null>(null)
  const [numeroTeste, setNumeroTeste] = useState("")
  const [salvando, setSalvando] = useState(false)
  const [testando, setTestando] = useState("")
  const [erro, setErro] = useState("")
  const [ok, setOk] = useState("")

  const aplicar = (d: Estado) => {
    setSt(d)
    setF({ ativo: d.ativo, numerosTeste: d.numerosTeste, porConversa: d.porConversa, figurinhas: Object.fromEntries(d.figurinhas.map((x) => [x.id, { ativa: x.ativa, animada: x.animada }])) })
  }

  useEffect(() => {
    void (async () => {
      try {
        const r = await fetch("/api/admin/atendente-virtual/max", { cache: "no-store" })
        if (r.ok) aplicar((await r.json()) as Estado)
        else setErro("Não consegui carregar o MAX.")
      } catch { setErro("Não consegui carregar o MAX.") }
    })()
  }, [])

  async function salvar() {
    if (!f) return
    setErro(""); setOk(""); setSalvando(true)
    try {
      const r = await fetch("/api/admin/atendente-virtual/max", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) })
      const d = (await r.json().catch(() => ({}))) as Estado & { erro?: string }
      if (!r.ok) { setErro(d.erro ?? "Não foi possível salvar."); return }
      aplicar(d); setOk("MAX salvo.")
    } catch { setErro("Falha de conexão. Nada foi salvo.") }
    finally { setSalvando(false) }
  }

  async function testar(id: string, animada: boolean) {
    setErro(""); setOk("")
    if (numeroTeste.replace(/\D/g, "").length < 10) { setErro("Informe abaixo o número de teste (com DDD) para receber a figurinha."); return }
    setTestando(id)
    try {
      const r = await fetch("/api/admin/atendente-virtual/max/teste", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, animada, numero: numeroTeste }) })
      const d = (await r.json().catch(() => ({}))) as { erro?: string }
      if (!r.ok) { setErro(d.erro ?? "Não foi possível enviar o teste."); return }
      setOk("Figurinha de teste enviada. Confira no WhatsApp do número de teste e no histórico da conversa.")
    } catch { setErro("Falha de conexão. O teste não foi enviado.") }
    finally { setTestando("") }
  }

  if (!st || !f) return <p className="text-[13px] text-zinc-400">{erro || "Carregando MAX…"}</p>
  const soTeste = Boolean(f.numerosTeste.trim())
  const mudar = (id: string, parte: Partial<{ ativa: boolean; animada: boolean }>) => setF({ ...f, figurinhas: { ...f.figurinhas, [id]: { ...f.figurinhas[id], ...parte } } })

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm" aria-label="MAX, assistente virtual">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[16px] font-semibold text-zinc-900">🤖 MAX — figurinhas do assistente</h2>
        <span className={`rounded-full px-3 py-1 text-[11.5px] font-bold ${st.ativo ? (st.numerosTeste.trim() ? "bg-amber-100 text-amber-900" : "bg-emerald-100 text-emerald-800") : "bg-zinc-100 text-zinc-600"}`}>
          {st.ativo ? (st.numerosTeste.trim() ? "Ligado só para teste" : "LIGADO PARA TODOS") : "Desligado"}
        </span>
      </div>
      <p className="mt-1 text-[12.5px] leading-relaxed text-zinc-500">
        O MAX é o nome e o personagem do assistente virtual. Com as figurinhas ligadas, a IA sugere no máximo uma por resposta e o sistema confere antes de enviar: momento certo, assunto, limite por conversa e intervalo mínimo de {st.intervaloGlobal} segundos. A figurinha sai depois do texto e fica no histórico da conversa.
      </p>

      {!st.provedorOk && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-[12.5px] text-red-700">⚠️ O envio de figurinha só funciona pela Z-API, e o sistema não está usando a Z-API agora. Nenhuma figurinha será enviada.</p>}
      {!st.assistenteLigado && <p role="alert" className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900">⚠️ O atendente virtual está desligado. As figurinhas só saem junto das respostas dele.</p>}

      <label className="mt-4 flex cursor-pointer items-start gap-2 text-[13.5px] text-zinc-800">
        <input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} className="mt-0.5 h-4 w-4 accent-emerald-600" />
        <span><b>Ligar as figurinhas do MAX.</b> Desligado, o assistente atende exatamente como antes, só com texto.</span>
      </label>

      <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_220px]">
        <label className="text-[12.5px] font-semibold text-zinc-700">Números de teste do MAX <span className="font-normal text-zinc-400">(separados por vírgula)</span>
          <input value={f.numerosTeste} onChange={(e) => setF({ ...f, numerosTeste: e.target.value })} placeholder="Ex.: 43 99999-0000" className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-[14px] font-normal" />
          <span className="mt-1 block text-[11.5px] font-normal leading-relaxed text-zinc-500">{soTeste ? "Preenchido: só esses números recebem figurinha. Os outros clientes continuam recebendo só texto." : "Vazio: ao ligar, as figurinhas valem para todos os clientes atendidos pelo assistente."}</span>
        </label>
        <label className="text-[12.5px] font-semibold text-zinc-700">Máximo por conversa <span className="font-normal text-zinc-400">(a cada 12 h)</span>
          <input type="number" min={0} max={6} value={f.porConversa} onChange={(e) => setF({ ...f, porConversa: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-[14px] font-normal" />
          <span className="mt-1 block text-[11.5px] font-normal text-zinc-500">Recomendado: 3. Protege o número e evita exagero.</span>
        </label>
      </div>

      <p className="mt-4 text-[12.5px] font-semibold text-zinc-700">As 12 figurinhas</p>
      <ul className="mt-2 grid gap-2 sm:grid-cols-2">
        {st.figurinhas.map((x) => {
          const o = f.figurinhas[x.id]
          return (
            <li key={x.id} className={`flex gap-3 rounded-xl border p-3 ${o.ativa && !x.exigePedido ? "border-zinc-200" : "border-zinc-200 bg-zinc-50"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/max/${o.animada ? "animated" : "static"}/${x.arquivo}`} alt={`Figurinha ${x.nome}`} width={72} height={72} loading="lazy" className="h-[72px] w-[72px] shrink-0 rounded-lg bg-[#17313f] object-contain" />
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-semibold text-zinc-900">{x.nome}</p>
                <p className="text-[11.5px] leading-snug text-zinc-500">{x.quando}. Até {x.maximoPorConversa} por conversa.{x.bloqueiaEmDelicado ? " Não sai em assunto delicado." : ""}</p>
                {x.exigePedido && <p className="mt-1 rounded bg-amber-50 px-2 py-1 text-[11.5px] leading-snug text-amber-900">Bloqueada: só sai com pedido confirmado pelo sistema de pedidos, que ainda não está ligado ao WhatsFRT. A IA não consegue enviar esta.</p>}
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-zinc-700">
                  <label className="flex cursor-pointer items-center gap-1"><input type="checkbox" checked={o.ativa} onChange={(e) => mudar(x.id, { ativa: e.target.checked })} className="h-3.5 w-3.5 accent-emerald-600" /> Ligada</label>
                  <label className="flex cursor-pointer items-center gap-1"><input type="checkbox" checked={o.animada} onChange={(e) => mudar(x.id, { animada: e.target.checked })} className="h-3.5 w-3.5 accent-emerald-600" /> Animada</label>
                  <button type="button" onClick={() => void testar(x.id, o.animada)} disabled={testando !== ""} className="rounded border border-zinc-300 px-2 py-0.5 text-[11.5px] font-medium text-zinc-700 disabled:opacity-50">{testando === x.id ? "Enviando…" : "Enviar teste"}</button>
                </div>
                <p className="mt-1 text-[11px] text-zinc-400">Últimos 30 dias: {x.enviadas30d} enviada(s){x.problemas30d ? `, ${x.problemas30d} com problema` : ""}</p>
              </div>
            </li>
          )
        })}
      </ul>

      <label className="mt-4 block text-[12.5px] font-semibold text-zinc-700">Número para o botão “Enviar teste” <span className="font-normal text-zinc-400">(precisa estar na lista de teste salva e já ter conversa no sistema)</span>
        <input value={numeroTeste} onChange={(e) => setNumeroTeste(e.target.value)} placeholder="Ex.: 43 99999-0000" className="mt-1 w-full max-w-xs rounded-lg border border-zinc-300 px-3 py-2 text-[14px] font-normal" />
      </label>

      {st.recentes.length > 0 && (
        <details className="mt-3 rounded-lg bg-zinc-50 px-3 py-2 text-[12.5px] text-zinc-600">
          <summary className="cursor-pointer font-semibold text-zinc-700">Últimas figurinhas enviadas</summary>
          <ul className="mt-2 space-y-1">
            {st.recentes.map((r) => (
              <li key={r.id}>{new Date(r.quando).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} · {r.contato} · {r.figurinha}{r.animada ? " (animada)" : ""} · {ESTADO[r.estado] ?? r.estado}</li>
            ))}
          </ul>
        </details>
      )}

      {erro && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-700">{erro}</p>}
      {ok && <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-[13px] text-emerald-700">{ok}</p>}
      <div className="mt-4">
        <button onClick={() => void salvar()} disabled={salvando} className="rounded-lg bg-emerald-600 px-4 py-2 text-[14px] font-semibold text-white disabled:opacity-60">{salvando ? "Salvando…" : "Salvar MAX"}</button>
      </div>
    </section>
  )
}
