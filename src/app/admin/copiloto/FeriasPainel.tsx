"use client"

import { useEffect, useState } from "react"

// ─── Férias coletivas ───────────────────────────────────────────────────────
// Datas, cupons que o assistente pode oferecer e resumo diário. No período o
// assistente atende sozinho, o gerente virtual fica pausado e os retornos vão para a volta.

interface Estado {
  inicio: string; volta: string; cupons: string; resumo: boolean
  assistenteLigado: boolean; modoTeste: boolean
  loja?: "SEM_CHAVE" | "OK" | "FALHOU"
  cuponsNaEscada?: { codigo: string; beneficio: string; vale: boolean; motivo: string }[]
  cuponsForaDaEscada?: { codigo: string; beneficio: string }[]
  situacao: "DESLIGADO" | "PROGRAMADO" | "ATIVO" | "ENCERRADO"
  datas: { de: string; ate: string; volta: string } | null
  avisoFixo: string | null
}

const SITUACAO = {
  DESLIGADO: { r: "Desligado", c: "bg-zinc-100 text-zinc-600" },
  PROGRAMADO: { r: "Programado", c: "bg-sky-100 text-sky-800" },
  ATIVO: { r: "ATIVO AGORA", c: "bg-emerald-100 text-emerald-800" },
  ENCERRADO: { r: "Encerrado", c: "bg-zinc-100 text-zinc-600" },
}

export default function FeriasPainel() {
  const [st, setSt] = useState<Estado | null>(null)
  const [f, setF] = useState({ inicio: "", volta: "", cupons: "", resumo: true })
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState("")
  const [ok, setOk] = useState("")

  const aplicar = (d: Estado) => { setSt(d); setF({ inicio: d.inicio, volta: d.volta, cupons: d.cupons, resumo: d.resumo }) }

  useEffect(() => {
    void (async () => {
      try {
        const r = await fetch("/api/admin/atendente-virtual/ferias", { cache: "no-store" })
        if (r.ok) aplicar((await r.json()) as Estado)
        else setErro("Não consegui carregar as férias.")
      } catch { setErro("Não consegui carregar as férias.") }
    })()
  }, [])

  async function salvar(dados: typeof f) {
    setErro(""); setOk(""); setSalvando(true)
    try {
      const r = await fetch("/api/admin/atendente-virtual/ferias", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(dados) })
      const d = (await r.json().catch(() => ({}))) as Estado & { erro?: string }
      if (!r.ok) { setErro(d.erro ?? "Não foi possível salvar."); return }
      aplicar(d); setOk("Férias salvas.")
    } catch { setErro("Falha de conexão. Nada foi salvo.") }
    finally { setSalvando(false) }
  }

  if (!st) return <p className="text-[13px] text-zinc-400">{erro || "Carregando férias…"}</p>
  const sit = SITUACAO[st.situacao]

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm" aria-label="Férias coletivas">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[16px] font-semibold text-zinc-900">🏖️ Férias coletivas</h2>
        <span className={`rounded-full px-3 py-1 text-[11.5px] font-bold ${sit.c}`}>{sit.r}{st.datas && st.situacao !== "DESLIGADO" ? ` · ${st.datas.de} a ${st.datas.ate}, volta ${st.datas.volta}` : ""}</span>
      </div>
      <p className="mt-1 text-[12.5px] leading-relaxed text-zinc-500">
        No período, o assistente virtual atende sozinho a qualquer hora: informa as férias, a data da volta e que os pedidos do site são enviados a partir da volta, oferece só os cupons abaixo e agenda os retornos para a volta. O gerente virtual fica pausado (ninguém é cobrado de férias).
      </p>

      {!st.assistenteLigado && <p role="alert" className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900">⚠️ O atendente virtual está <b>desligado</b>. Nas férias o cliente receberia só o aviso fixo. Ligue o atendente virtual acima para ele conversar.</p>}
      {st.modoTeste && <p role="alert" className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900">⚠️ O <b>modo teste</b> está ligado: as férias valem <b>só para os números de teste</b>. Os outros clientes seguem o atendimento normal e não recebem nada sobre férias. Para as férias de verdade, limpe a lista de teste.</p>}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-[12.5px] font-semibold text-zinc-700">Primeiro dia de férias
          <input type="date" value={f.inicio} onChange={(e) => setF({ ...f, inicio: e.target.value })} className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-[14px] font-normal" />
        </label>
        <label className="text-[12.5px] font-semibold text-zinc-700">Dia da volta ao trabalho
          <input type="date" value={f.volta} onChange={(e) => setF({ ...f, volta: e.target.value })} className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-[14px] font-normal" />
        </label>
      </div>

      <label className="mt-3 block text-[12.5px] font-semibold text-zinc-700">Escada de negociação: benefícios que o assistente pode oferecer, <u>em ordem</u> <span className="font-normal text-zinc-400">(opcional)</span>
        <textarea value={f.cupons} onChange={(e) => setF({ ...f, cupons: e.target.value })} rows={7} maxLength={3000}
          placeholder={"Um benefício por linha, do MENOR para o MAIOR, com a condição. Exemplo:\n1) FRETEGRATIS — frete grátis — pedidos acima de R$ 800\n2) CONTADORA5 — 5% em contadoras de cédulas e moedas\n3) CONTADORA8 — 8% em contadoras, só pedidos acima de R$ 3.000 (último recurso)\n4) FRAG7 — 7% em fragmentadoras\nVálidos até 03/01, só no site. Não somam."}
          className="mt-1 w-full resize-y rounded-lg border border-zinc-300 px-3 py-2 text-[13.5px] font-normal leading-relaxed" />
        <span className="mt-1 block text-[11.5px] font-normal leading-relaxed text-zinc-500">
          Como o assistente negocia: primeiro vende pelo preço do site, <b>sem oferecer nada</b>. Só oferece um benefício se o cliente pedir desconto, achar caro ou hesitar, e sempre <b>um degrau por vez, na ordem acima</b>, pedindo o fechamento em troca. Nunca oferece dois juntos, nunca conta que existem outros e nunca inventa. Em branco = não oferece nada. Os cupons (inclusive o de frete grátis) precisam existir no site.
        </span>
      </label>

      {st.loja === "FALHOU" && <p role="alert" className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900">⚠️ Não consegui consultar os cupons na loja agora. A escada continua valendo como está escrita, sem conferência.</p>}
      {st.loja === "OK" && (
        <div className="mt-3 rounded-lg bg-zinc-50 px-3 py-2 text-[12.5px] leading-relaxed text-zinc-700">
          <p className="font-semibold">Conferência com a loja (salve para atualizar)</p>
          {(st.cuponsNaEscada ?? []).length === 0 && <p className="mt-1 text-zinc-500">Nenhum cupom público da loja aparece na escada. Confira se os códigos estão escritos igual ao site.</p>}
          {(st.cuponsNaEscada ?? []).map((c) => (
            <p key={c.codigo} className="mt-1">{c.vale ? "✅" : "❌"} <b>{c.codigo}</b>: {c.vale ? `vale na loja (${c.beneficio})` : `não vale (${c.motivo}); o assistente não vai oferecer`}</p>
          ))}
          {(st.cuponsForaDaEscada ?? []).length > 0 && <p className="mt-2 text-zinc-500">Cupons públicos da loja que não estão na escada (o assistente não oferece): {(st.cuponsForaDaEscada ?? []).map((c) => `${c.codigo} (${c.beneficio})`).join("; ")}</p>}
        </div>
      )}

      <label className="mt-3 flex cursor-pointer items-start gap-2 text-[13px] text-zinc-700">
        <input type="checkbox" checked={f.resumo} onChange={(e) => setF({ ...f, resumo: e.target.checked })} className="mt-0.5 h-4 w-4 accent-emerald-600" />
        <span><b>Receber o resumo diário</b> das férias (depois das 18h, no chat interno e por notificação): clientes atendidos, retornos para a volta e urgências.</span>
      </label>

      {st.avisoFixo && (
        <details className="mt-3 rounded-lg bg-zinc-50 px-3 py-2 text-[12.5px] text-zinc-600">
          <summary className="cursor-pointer font-semibold text-zinc-700">Ver o aviso fixo que o cliente recebe se o assistente não puder conversar</summary>
          <p className="mt-2 whitespace-pre-wrap">{st.avisoFixo}</p>
        </details>
      )}

      {erro && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-700">{erro}</p>}
      {ok && <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-[13px] text-emerald-700">{ok}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <button onClick={() => void salvar(f)} disabled={salvando} className="rounded-lg bg-emerald-600 px-4 py-2 text-[14px] font-semibold text-white disabled:opacity-60">{salvando ? "Salvando…" : "Salvar férias"}</button>
        {(st.inicio || st.volta) && <button onClick={() => { if (window.confirm("Desligar o modo férias (apagar as datas)? Os cupons continuam guardados.")) void salvar({ ...f, inicio: "", volta: "" }) }} disabled={salvando} className="rounded-lg border border-zinc-300 px-4 py-2 text-[13px] font-medium text-zinc-700">Desligar férias</button>}
      </div>
    </section>
  )
}
