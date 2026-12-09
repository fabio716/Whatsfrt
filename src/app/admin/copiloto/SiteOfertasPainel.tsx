"use client"

import { useEffect, useState } from "react"

// ─── MAX no site: ofertas para fechar venda ─────────────────────────────────
// O MAX só oferece cupom e frete grátis que estiverem escritos aqui. Com a API da
// loja ligada, o cupom ainda precisa estar valendo na loja.

interface Estado { content: string; updatedAt: string | null; updatedBy: string | null; max: number; ligado: boolean; codigos: string[]; situacao: string }

export default function SiteOfertasPainel() {
  const [st, setSt] = useState<Estado | null>(null)
  const [texto, setTexto] = useState("")
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState("")
  const [ok, setOk] = useState("")

  useEffect(() => {
    void (async () => {
      try {
        const r = await fetch("/api/admin/atendente-virtual/site", { cache: "no-store" })
        if (!r.ok) { setErro("Não consegui carregar as ofertas do MAX no site."); return }
        const d = (await r.json()) as Estado
        setSt(d); setTexto(d.content)
      } catch { setErro("Não consegui carregar as ofertas do MAX no site.") }
    })()
  }, [])

  async function salvar() {
    setErro(""); setOk(""); setSalvando(true)
    try {
      const r = await fetch("/api/admin/atendente-virtual/site", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: texto }) })
      const d = (await r.json().catch(() => ({}))) as { erro?: string; codigos?: string[]; situacao?: string }
      if (!r.ok) { setErro(d.erro ?? "Não foi possível salvar."); return }
      setSt((s) => s ? { ...s, codigos: d.codigos ?? [], situacao: d.situacao ?? "" } : s)
      setOk("Ofertas salvas. O MAX já passa a usar no site.")
    } catch { setErro("Falha de conexão. Nada foi salvo.") }
    finally { setSalvando(false) }
  }

  if (!st) return <p className="text-[13px] text-zinc-400">{erro || "Carregando ofertas do MAX no site…"}</p>

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm" aria-label="MAX no site: ofertas">
      <h2 className="text-[16px] font-semibold text-zinc-900">🛒 MAX no site: ofertas para fechar a venda</h2>
      <p className="mt-1 text-[12.5px] leading-relaxed text-zinc-500">
        Quando o visitante hesita, para de responder ou vai sair do site, o MAX tenta fechar: benefício, &quot;me ajuda com a minha meta&quot; e, se houver, uma oferta daqui. <strong>Ele só oferece o que estiver escrito aqui</strong>, com as mesmas condições. Vazio = nenhum desconto.
        {" "}Chat do site: <strong className={st.ligado ? "text-emerald-700" : "text-zinc-500"}>{st.ligado ? "ligado" : "desligado"}</strong>.
      </p>
      <label className="mt-3 block text-[12.5px] font-semibold text-zinc-700">Ofertas do MAX
        <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={6} maxLength={st.max}
          placeholder={"Uma por linha, com a condição. Exemplo:\nCupom MAX5: 5% de desconto em qualquer produto, válido até 31/12.\nFrete grátis para todo o Brasil em compras acima de R$ 1.500 (automático no carrinho)."}
          className="mt-1 w-full resize-y rounded-lg border border-zinc-300 px-3 py-2 text-[13.5px] font-normal leading-relaxed" />
        <span className="mt-1 block text-[11.5px] font-normal text-zinc-500">{texto.length.toLocaleString("pt-BR")} / {st.max.toLocaleString("pt-BR")} caracteres{st.updatedAt ? ` · salvo em ${new Date(st.updatedAt).toLocaleString("pt-BR")}${st.updatedBy ? ` por ${st.updatedBy}` : ""}` : ""}. Crie o cupom na loja antes de escrever aqui.</span>
      </label>
      {st.situacao && <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-zinc-50 px-3 py-2 font-sans text-[12.5px] text-zinc-700">Conferido na loja agora:{"\n"}{st.situacao}</pre>}
      {!st.situacao && st.codigos.length > 0 && <p className="mt-2 text-[12px] text-zinc-500">Cupons que o MAX pode oferecer: {st.codigos.join(", ")}</p>}
      {erro && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-700">{erro}</p>}
      {ok && <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-[13px] text-emerald-700">{ok}</p>}
      <button onClick={() => void salvar()} disabled={salvando} className="mt-3 rounded-lg bg-emerald-600 px-4 py-2 text-[14px] font-semibold text-white disabled:opacity-60">{salvando ? "Salvando…" : "Salvar ofertas"}</button>
    </section>
  )
}
