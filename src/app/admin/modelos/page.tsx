"use client"

import { useEffect, useState } from "react"

// ─── Modelos de mensagem (API oficial do WhatsApp) ───────────────────────────
// Depois de 24 h sem mensagem do cliente, a Meta só aceita MODELO aprovado.
// Aqui o administrador cria os modelos, manda para a análise da Meta e acompanha.

interface Modelo {
  id: string; nome: string; idioma: string; categoria: string; status: string; motivo: string | null
  corpo: string; rodape: string | null; cabecalho: string | null; botoes: { tipo: string; texto: string; url?: string }[]; variaveis: number
}

const STATUS: Record<string, { r: string; c: string }> = {
  APPROVED: { r: "Aprovado", c: "bg-emerald-100 text-emerald-800" },
  PENDING: { r: "Em análise", c: "bg-amber-100 text-amber-900" },
  REJECTED: { r: "Recusado", c: "bg-red-100 text-red-700" },
  PAUSED: { r: "Pausado", c: "bg-zinc-200 text-zinc-700" },
  DISABLED: { r: "Desativado", c: "bg-zinc-200 text-zinc-700" },
}

// Modelos prontos para os casos do dia a dia (o administrador revisa antes de enviar).
const SUGESTOES: { titulo: string; nome: string; categoria: "UTILITY" | "MARKETING"; corpo: string; exemplos: string[]; rodape?: string; botoes?: string[] }[] = [
  {
    titulo: "Retorno combinado", nome: "retorno_combinado", categoria: "UTILITY",
    corpo: "Olá, {{1}}! Aqui é {{2}}, da FRT Automação. Estou retornando o seu atendimento sobre {{3}}, como combinamos. Podemos continuar por aqui?",
    exemplos: ["Carlos", "Ana", "a contadora de cédulas"], botoes: ["Sim, pode falar", "Prefiro mais tarde"],
  },
  {
    titulo: "Continuar atendimento", nome: "continuar_atendimento", categoria: "UTILITY",
    corpo: "Olá, {{1}}! Aqui é {{2}}, da FRT Automação. Ficou alguma dúvida sobre o seu atendimento? É só responder esta mensagem que continuamos.",
    exemplos: ["Carlos", "Ana"],
  },
  {
    titulo: "Assistência técnica", nome: "retorno_assistencia", categoria: "UTILITY",
    corpo: "Olá, {{1}}! Aqui é a assistência técnica da FRT Automação, sobre o seu equipamento {{2}}. Podemos falar agora para seguir com o atendimento?",
    exemplos: ["Carlos", "HT-09 MIX"], botoes: ["Sim", "Mais tarde"],
  },
  {
    titulo: "Oferta (marketing)", nome: "oferta_frt", categoria: "MARKETING",
    corpo: "Olá, {{1}}! A FRT Automação preparou uma condição especial: {{2}}. Quer que eu te mande os detalhes?",
    exemplos: ["Carlos", "10% de desconto em contadoras até sexta-feira"], rodape: "Responda SAIR para não receber ofertas.", botoes: ["Quero saber", "SAIR"],
  },
]

const VAZIO = { nome: "", categoria: "UTILITY" as "UTILITY" | "MARKETING", cabecalho: "", corpo: "", exemplos: [] as string[], rodape: "", botoes: ["", "", ""], siteTexto: "", siteUrl: "" }

function contar(texto: string): number {
  return Math.max(0, ...[...texto.matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map((m) => Number(m[1])))
}

export default function ModelosPage() {
  const [lista, setLista] = useState<Modelo[] | null>(null)
  const [erroLista, setErroLista] = useState("")
  const [f, setF] = useState(VAZIO)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState("")
  const [ok, setOk] = useState("")

  async function carregar() {
    try {
      const r = await fetch("/api/admin/modelos", { cache: "no-store" })
      const d = (await r.json()) as { modelos?: Modelo[]; erro?: string | null }
      setLista(d.modelos ?? []); setErroLista(d.erro ?? "")
    } catch { setErroLista("Não consegui carregar os modelos."); setLista([]) }
  }
  useEffect(() => {
    void (async () => { await carregar() })()
  }, [])

  const n = contar(f.corpo)

  async function enviar() {
    setErro(""); setOk(""); setEnviando(true)
    try {
      const r = await fetch("/api/admin/modelos", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...f, exemplos: f.exemplos.slice(0, n), botoesResposta: f.botoes }),
      })
      const d = (await r.json().catch(() => ({}))) as { erro?: string; status?: string }
      if (!r.ok) { setErro(d.erro ?? "Não foi possível enviar."); return }
      setOk(`Modelo enviado para a Meta (${STATUS[d.status ?? ""]?.r ?? d.status ?? "em análise"}). A análise costuma levar de minutos a poucas horas.`)
      setF(VAZIO); await carregar()
    } catch { setErro("Falha de conexão. Nada foi enviado.") }
    finally { setEnviando(false) }
  }

  async function apagar(nome: string) {
    if (!window.confirm(`Apagar o modelo "${nome}" na Meta? Isso não pode ser desfeito.`)) return
    const r = await fetch(`/api/admin/modelos?nome=${encodeURIComponent(nome)}`, { method: "DELETE" })
    const d = (await r.json().catch(() => ({}))) as { erro?: string }
    if (!r.ok) { setErroLista(d.erro ?? "Não foi possível apagar."); return }
    await carregar()
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-6">
      <h1 className="text-xl font-bold text-zinc-900">📋 Modelos de mensagem</h1>
      <p className="mt-1 text-[13px] leading-relaxed text-zinc-500">
        Na API oficial do WhatsApp, depois de 24 horas sem mensagem do cliente só dá para chamá-lo com um <b>modelo aprovado pela Meta</b>. Quando ele responde, a conversa volta a ser livre. <b>Utilidade</b> (retorno, aviso) custa menos; <b>Oferta</b> (marketing) é paga por mensagem entregue e precisa permitir que o cliente peça para sair.
      </p>

      <section className="mt-5 rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
        <h2 className="text-[15px] font-semibold text-zinc-900">Modelos na Meta</h2>
        {erroLista && <p role="alert" className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900">{erroLista}</p>}
        {lista === null && <p className="mt-2 text-[13px] text-zinc-400">Carregando…</p>}
        {lista?.length === 0 && !erroLista && <p className="mt-2 text-[13px] text-zinc-500">Nenhum modelo ainda. Use um dos prontos abaixo.</p>}
        <ul className="mt-3 space-y-2">
          {(lista ?? []).map((m) => (
            <li key={m.id} className="rounded-xl border border-zinc-200 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[13px] font-semibold text-zinc-900">{m.nome}</span>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS[m.status]?.c ?? "bg-zinc-100 text-zinc-600"}`}>{STATUS[m.status]?.r ?? m.status}</span>
                <span className="text-[11px] text-zinc-400">{m.categoria === "MARKETING" ? "Oferta" : "Utilidade"} · {m.idioma}</span>
                <button type="button" onClick={() => void apagar(m.nome)} className="ml-auto text-[11.5px] font-medium text-red-500 hover:underline">Apagar</button>
              </div>
              <p className="mt-1 whitespace-pre-line text-[12.5px] text-zinc-600">{m.corpo}</p>
              {m.motivo && <p className="mt-1 text-[12px] text-red-600">Motivo da recusa: {m.motivo}</p>}
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-5 rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
        <h2 className="text-[15px] font-semibold text-zinc-900">Criar modelo</h2>
        <p className="mt-1 text-[12.5px] text-zinc-500">Comece por um pronto e ajuste o texto:</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {SUGESTOES.map((s) => (
            <button key={s.nome} type="button" onClick={() => setF({ ...VAZIO, nome: s.nome, categoria: s.categoria, corpo: s.corpo, exemplos: s.exemplos, rodape: s.rodape ?? "", botoes: [...(s.botoes ?? []), "", "", ""].slice(0, 3) })} className="rounded-lg border border-zinc-300 px-3 py-1.5 text-[12.5px] font-medium text-zinc-700 hover:bg-zinc-50">{s.titulo}</button>
          ))}
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-[12.5px] font-semibold text-zinc-700">Nome (minúsculas, números e _)
            <input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_") })} placeholder="retorno_combinado" className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-[14px] font-normal" />
          </label>
          <label className="text-[12.5px] font-semibold text-zinc-700">Categoria
            <select value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value as "UTILITY" | "MARKETING" })} className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-[14px] font-normal">
              <option value="UTILITY">Utilidade (retorno, aviso, pedido)</option>
              <option value="MARKETING">Oferta (marketing, transmissão)</option>
            </select>
          </label>
        </div>
        <label className="mt-3 block text-[12.5px] font-semibold text-zinc-700">Título em negrito <span className="font-normal text-zinc-400">(opcional, até 60)</span>
          <input value={f.cabecalho} maxLength={60} onChange={(e) => setF({ ...f, cabecalho: e.target.value })} className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-[14px] font-normal" />
        </label>
        <label className="mt-3 block text-[12.5px] font-semibold text-zinc-700">Texto <span className="font-normal text-zinc-400">(use {"{{1}}"}, {"{{2}}"}… para os campos que mudam; não comece nem termine com um campo)</span>
          <textarea value={f.corpo} maxLength={1024} rows={4} onChange={(e) => setF({ ...f, corpo: e.target.value })} className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-[14px] font-normal leading-relaxed" />
        </label>
        {n > 0 && (
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {Array.from({ length: n }, (_, i) => (
              <label key={i} className="text-[12px] font-semibold text-zinc-700">Exemplo do campo {`{{${i + 1}}}`} <span className="font-normal text-zinc-400">(a Meta usa na análise)</span>
                <input value={f.exemplos[i] ?? ""} onChange={(e) => setF({ ...f, exemplos: Object.assign([...f.exemplos], { [i]: e.target.value }) })} className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-[13.5px] font-normal" />
              </label>
            ))}
          </div>
        )}
        <label className="mt-3 block text-[12.5px] font-semibold text-zinc-700">Rodapé <span className="font-normal text-zinc-400">(opcional; em oferta, use “Responda SAIR para não receber ofertas.”)</span>
          <input value={f.rodape} maxLength={60} onChange={(e) => setF({ ...f, rodape: e.target.value })} className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-[14px] font-normal" />
        </label>
        <p className="mt-3 text-[12.5px] font-semibold text-zinc-700">Botões de resposta <span className="font-normal text-zinc-400">(opcional, até 3, até 25 letras)</span></p>
        <div className="mt-1 grid gap-2 sm:grid-cols-3">
          {f.botoes.map((b, i) => (
            <input key={i} value={b} maxLength={25} onChange={(e) => setF({ ...f, botoes: Object.assign([...f.botoes], { [i]: e.target.value }) })} placeholder={`Botão ${i + 1}`} className="rounded-lg border border-zinc-300 px-3 py-1.5 text-[13.5px]" />
          ))}
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_2fr]">
          <input value={f.siteTexto} maxLength={25} onChange={(e) => setF({ ...f, siteTexto: e.target.value })} placeholder="Texto do botão de site (opcional)" className="rounded-lg border border-zinc-300 px-3 py-1.5 text-[13.5px]" />
          <input value={f.siteUrl} onChange={(e) => setF({ ...f, siteUrl: e.target.value })} placeholder="https://frtautomacao.com.br/…" className="rounded-lg border border-zinc-300 px-3 py-1.5 text-[13.5px]" />
        </div>

        {erro && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-700">{erro}</p>}
        {ok && <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-[13px] text-emerald-700">{ok}</p>}
        <button type="button" onClick={() => void enviar()} disabled={enviando || !f.nome || !f.corpo} className="mt-4 rounded-lg bg-emerald-600 px-4 py-2 text-[14px] font-semibold text-white disabled:opacity-60">{enviando ? "Enviando…" : "Enviar para análise da Meta"}</button>
      </section>
    </div>
  )
}
