"use client"

import { useEffect, useState } from "react"

// ─── Ofertas do MAX (site e WhatsApp) ───────────────────────────────────────
// O MAX só oferece o que estiver ligado aqui, com as mesmas condições.
// Com a API da loja ligada, cada cupom é conferido na loja.

interface Cupom { ativo: boolean; codigo: string; desconto: string; produtos: string; validade: string }
interface Promocao { ativo: boolean; tipo: "desconto" | "frete"; categoria: string; desconto: string; condicao: string; codigo: string; validade: string }
interface Ofertas { cupom: Cupom; frete: { ativo: boolean; condicao: string; codigo: string }; fecharAgora: Cupom; promocoes: Promocao[]; observacoes: string }

// Sugestões de categoria (pode escrever qualquer outra).
const CATEGORIAS = ["Contadoras de cédulas", "Contadoras mistas (MIX)", "Validadora S8000", "Detectores de notas falsas", "Fragmentadoras", "Contadoras de moedas", "Peças e acessórios", "Toda a loja"]
const NOVA_PROMOCAO = (): Promocao => ({ ativo: true, tipo: "desconto", categoria: "", desconto: "", condicao: "", codigo: "", validade: "" })
interface Estado { ofertas: Ofertas; updatedAt: string | null; updatedBy: string | null; ligado: boolean; situacao: string; equipeOnline: boolean }

const campo = "mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-[13.5px] font-normal"

function Chave({ ligado, onChange, rotulo }: { ligado: boolean; onChange: (v: boolean) => void; rotulo: string }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-[14px] font-semibold text-zinc-800">
      <input type="checkbox" checked={ligado} onChange={(e) => onChange(e.target.checked)} className="h-5 w-5 accent-emerald-600" />
      {rotulo} <span className={`rounded-full px-2 py-0.5 text-[11px] ${ligado ? "bg-emerald-100 text-emerald-700" : "bg-zinc-100 text-zinc-500"}`}>{ligado ? "SIM" : "NÃO"}</span>
    </label>
  )
}

function CamposCupom({ c, set, exemploCodigo, exemploDesconto }: { c: Cupom; set: (c: Cupom) => void; exemploCodigo: string; exemploDesconto: string }) {
  if (!c.ativo) return null
  return (
    <div className="mt-2 grid gap-2 sm:grid-cols-2">
      <label className="text-[12.5px] font-semibold text-zinc-700">Código do cupom (igual ao da loja)
        <input value={c.codigo} onChange={(e) => set({ ...c, codigo: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, "") })} maxLength={30} placeholder={exemploCodigo} className={`${campo} font-mono uppercase`} />
      </label>
      <label className="text-[12.5px] font-semibold text-zinc-700">Desconto
        <input value={c.desconto} onChange={(e) => set({ ...c, desconto: e.target.value })} maxLength={60} placeholder={exemploDesconto} className={campo} />
      </label>
      <label className="text-[12.5px] font-semibold text-zinc-700">Produtos <span className="font-normal text-zinc-400">(vazio = toda a loja)</span>
        <input value={c.produtos} onChange={(e) => set({ ...c, produtos: e.target.value })} maxLength={300} placeholder="Ex.: Validadora S8000, HT 09 MIX" className={campo} />
      </label>
      <label className="text-[12.5px] font-semibold text-zinc-700">Válido até <span className="font-normal text-zinc-400">(vazio = sem data)</span>
        <input type="date" value={c.validade} onChange={(e) => set({ ...c, validade: e.target.value })} className={campo} />
      </label>
    </div>
  )
}

export default function SiteOfertasPainel() {
  const [st, setSt] = useState<Estado | null>(null)
  const [o, setO] = useState<Ofertas | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState("")
  const [ok, setOk] = useState("")
  const [testeEmail, setTesteEmail] = useState("")
  const [testando, setTestando] = useState(false)

  async function testarEmail() {
    setTestando(true); setTesteEmail("")
    try {
      const r = await fetch("/api/admin/email-teste", { method: "POST" })
      const d = (await r.json().catch(() => ({}))) as { erro?: string; error?: string; para?: string }
      setTesteEmail(r.ok
        ? `✅ E-mail de teste enviado para ${d.para}. Confira a caixa de entrada (e o spam).`
        : `⚠️ ${d.erro ?? d.error ?? (r.status === 504 || r.status === 502 ? "O servidor de e-mail demorou demais para responder." : "Não foi possível enviar.")} (código ${r.status})`)
    } catch { setTesteEmail("⚠️ Falha de conexão.") }
    finally { setTestando(false) }
  }

  useEffect(() => {
    void (async () => {
      try {
        const r = await fetch("/api/admin/atendente-virtual/site", { cache: "no-store" })
        if (!r.ok) { setErro("Não consegui carregar as ofertas do MAX."); return }
        const d = (await r.json()) as Estado
        setSt(d); setO(d.ofertas)
      } catch { setErro("Não consegui carregar as ofertas do MAX.") }
    })()
  }, [])

  async function salvar() {
    if (!o) return
    setErro(""); setOk(""); setSalvando(true)
    try {
      const r = await fetch("/api/admin/atendente-virtual/site", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ofertas: o }) })
      const d = (await r.json().catch(() => ({}))) as Estado & { erro?: string }
      if (!r.ok) { setErro(d.erro ?? "Não foi possível salvar."); return }
      setSt(d); setO(d.ofertas)
      setOk("Ofertas salvas. O MAX já usa no site e no WhatsApp.")
    } catch { setErro("Falha de conexão. Nada foi salvo.") }
    finally { setSalvando(false) }
  }

  if (!st || !o) return <p className="text-[13px] text-zinc-400">{erro || "Carregando ofertas do MAX…"}</p>

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm" aria-label="Ofertas do MAX">
      <h2 className="text-[16px] font-semibold text-zinc-900">🛒 Ofertas do MAX para fechar a venda (site e WhatsApp)</h2>
      <p className="mt-1 text-[12.5px] leading-relaxed text-zinc-500">
        Quando o cliente hesita, o MAX usa uma carta de cada vez: benefício, &quot;me ajuda com a minha meta&quot; e, na ordem, as ofertas ligadas aqui. <strong>Ele só oferece o que estiver ligado aqui.</strong>{" "}
        Com a equipe fora do horário (ou de férias), ele fecha a venda no site sem mandar para o time de vendas. Agora a equipe está <strong className={st.equipeOnline ? "text-emerald-700" : "text-amber-700"}>{st.equipeOnline ? "atendendo" : "fora"}</strong>. Chat do site: <strong>{st.ligado ? "ligado" : "desligado"}</strong>.
      </p>

      <div className="mt-4 rounded-xl border border-zinc-200 p-3">
        <Chave ligado={o.cupom.ativo} onChange={(v) => setO({ ...o, cupom: { ...o.cupom, ativo: v } })} rotulo="1. MAX tem cupom" />
        <CamposCupom c={o.cupom} set={(c) => setO({ ...o, cupom: c })} exemploCodigo="MAX5" exemploDesconto="5%" />
      </div>

      <div className="mt-3 rounded-xl border border-zinc-200 p-3">
        <Chave ligado={o.frete.ativo} onChange={(v) => setO({ ...o, frete: { ...o.frete, ativo: v } })} rotulo="2. MAX tem frete grátis" />
        {o.frete.ativo && (
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <label className="text-[12.5px] font-semibold text-zinc-700">Condição
              <input value={o.frete.condicao} onChange={(e) => setO({ ...o, frete: { ...o.frete, condicao: e.target.value } })} maxLength={200} placeholder="Ex.: na Validadora S8000, para todo o Brasil" className={campo} />
            </label>
            <label className="text-[12.5px] font-semibold text-zinc-700">Cupom do frete <span className="font-normal text-zinc-400">(obrigatório — o mesmo criado na loja)</span>
              <input value={o.frete.codigo} onChange={(e) => setO({ ...o, frete: { ...o.frete, codigo: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, "") } })} maxLength={30} placeholder="FRETEGRATIS" className={`${campo} font-mono uppercase`} />
            </label>
          </div>
        )}
      </div>

      <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50/40 p-3">
        <Chave ligado={o.fecharAgora.ativo} onChange={(v) => setO({ ...o, fecharAgora: { ...o.fecharAgora, ativo: v } })} rotulo="3. MAX tem oferta para fechar agora" />
        <p className="mt-1 text-[12px] text-zinc-500">A última carta: só quando o cliente está quase desistindo, como condição &quot;só pra você, só agora&quot;. <strong>Cada cliente recebe uma vez só</strong> (não se repete com ele).</p>
        <CamposCupom c={o.fecharAgora} set={(c) => setO({ ...o, fecharAgora: c })} exemploCodigo="MAX10AGORA" exemploDesconto="10%" />
      </div>

      <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-3">
        <p className="text-[14px] font-semibold text-zinc-800">🏷️ Promoções por categoria</p>
        <p className="mt-1 text-[12px] text-zinc-500">O MAX oferece a promoção da categoria do produto que o cliente está olhando. Sem cupom = já aplicada no carrinho. Crie a promoção na loja antes.</p>
        <datalist id="max-categorias">{CATEGORIAS.map((c) => <option key={c} value={c} />)}</datalist>
        <div className="mt-2 space-y-2">
          {(o.promocoes ?? []).map((p, i) => {
            const mudar = (parte: Partial<Promocao>) => setO({ ...o, promocoes: o.promocoes.map((x, j) => (j === i ? { ...x, ...parte } : x)) })
            return (
              <div key={i} className={`grid gap-2 rounded-lg border bg-white p-2.5 sm:grid-cols-12 ${p.ativo ? "border-zinc-200" : "border-zinc-100 opacity-60"}`}>
                <label className="flex items-center gap-1.5 text-[12px] font-semibold text-zinc-700 sm:col-span-2">
                  <input type="checkbox" checked={p.ativo} onChange={(e) => mudar({ ativo: e.target.checked })} className="h-4 w-4 accent-emerald-600" /> Ligada
                </label>
                <select value={p.tipo} onChange={(e) => mudar({ tipo: e.target.value as Promocao["tipo"] })} className="rounded-lg border border-zinc-300 px-2 py-1.5 text-[13px] sm:col-span-3" aria-label="Tipo">
                  <option value="desconto">💸 Desconto</option>
                  <option value="frete">🚚 Frete grátis</option>
                </select>
                <input list="max-categorias" value={p.categoria} onChange={(e) => mudar({ categoria: e.target.value })} maxLength={120} placeholder="Categoria ou produtos" className="rounded-lg border border-zinc-300 px-2 py-1.5 text-[13px] sm:col-span-7" aria-label="Categoria" />
                {p.tipo === "desconto" && <input value={p.desconto} onChange={(e) => mudar({ desconto: e.target.value })} maxLength={60} placeholder="Desconto (ex.: 10%)" className="rounded-lg border border-zinc-300 px-2 py-1.5 text-[13px] sm:col-span-3" aria-label="Desconto" />}
                <input value={p.condicao} onChange={(e) => mudar({ condicao: e.target.value })} maxLength={160} placeholder="Condição (ex.: acima de R$ 1.000, só no Pix)" className={`rounded-lg border border-zinc-300 px-2 py-1.5 text-[13px] ${p.tipo === "desconto" ? "sm:col-span-4" : "sm:col-span-7"}`} aria-label="Condição" />
                <input value={p.codigo} onChange={(e) => mudar({ codigo: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, "") })} maxLength={30} placeholder={p.tipo === "frete" ? "Cupom (obrigatório)" : "Cupom (vazio = automático)"} className="rounded-lg border border-zinc-300 px-2 py-1.5 font-mono text-[13px] uppercase sm:col-span-3" aria-label="Cupom" />
                <input type="date" value={p.validade} onChange={(e) => mudar({ validade: e.target.value })} className="rounded-lg border border-zinc-300 px-2 py-1.5 text-[13px] sm:col-span-2" aria-label="Válido até" />
                <button type="button" onClick={() => setO({ ...o, promocoes: o.promocoes.filter((_, j) => j !== i) })} className="rounded-lg px-2 py-1.5 text-[12px] font-semibold text-red-600 hover:bg-red-50 sm:col-span-12 sm:justify-self-end">Remover</button>
              </div>
            )
          })}
        </div>
        {(o.promocoes ?? []).length < 20 && (
          <button type="button" onClick={() => setO({ ...o, promocoes: [...(o.promocoes ?? []), NOVA_PROMOCAO()] })} className="mt-2 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-[13px] font-semibold text-emerald-700 hover:bg-emerald-50">+ Adicionar promoção</button>
        )}
      </div>

      <label className="mt-3 block text-[12.5px] font-semibold text-zinc-700">Observações para o MAX <span className="font-normal text-zinc-400">(opcional)</span>
        <textarea value={o.observacoes} onChange={(e) => setO({ ...o, observacoes: e.target.value })} rows={2} maxLength={1000} placeholder="Ex.: o cupom não vale junto com o desconto do Pix." className={`${campo} resize-y`} />
      </label>

      {st.situacao && <pre className="mt-3 whitespace-pre-wrap rounded-lg bg-zinc-50 px-3 py-2 font-sans text-[12.5px] text-zinc-700">Conferido na loja agora:{"\n"}{st.situacao}</pre>}
      <p className="mt-2 text-[11.5px] text-zinc-500">Crie o cupom na loja antes de ligar aqui.{st.updatedAt ? ` Salvo em ${new Date(st.updatedAt).toLocaleString("pt-BR")}${st.updatedBy ? ` por ${st.updatedBy}` : ""}.` : ""}</p>
      {erro && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-700">{erro}</p>}
      {ok && <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-[13px] text-emerald-700">{ok}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button onClick={() => void salvar()} disabled={salvando} className="rounded-lg bg-emerald-600 px-4 py-2 text-[14px] font-semibold text-white disabled:opacity-60">{salvando ? "Salvando…" : "Salvar ofertas"}</button>
        <button onClick={() => void testarEmail()} disabled={testando} className="rounded-lg border border-zinc-300 px-4 py-2 text-[13px] font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-60">{testando ? "Enviando…" : "📧 Enviar e-mail de teste"}</button>
      </div>
      {testeEmail && <p role="status" className="mt-2 text-[12.5px] text-zinc-700">{testeEmail}</p>}
      <p className="mt-1 text-[11.5px] text-zinc-500">Pedidos de proposta do site também chegam por e-mail para a vendedora da vez e para os administradores.</p>
    </section>
  )
}
