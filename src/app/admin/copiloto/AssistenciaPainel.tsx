"use client"

import { useEffect, useState } from "react"

// ─── Base de assistência do atendente virtual ───────────────────────────────
// O assistente só orienta o cliente com o que está aqui: a base fixa (manuais e
// vídeos oficiais) e o complemento escrito pela equipe técnica.

interface Estado { content: string; updatedAt: string | null; updatedBy: string | null; max: number; base: string }

export default function AssistenciaPainel() {
  const [st, setSt] = useState<Estado | null>(null)
  const [texto, setTexto] = useState("")
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState("")
  const [ok, setOk] = useState("")

  useEffect(() => {
    void (async () => {
      try {
        const r = await fetch("/api/admin/atendente-virtual/assistencia", { cache: "no-store" })
        if (!r.ok) { setErro("Não consegui carregar a base de assistência."); return }
        const d = (await r.json()) as Estado
        setSt(d); setTexto(d.content)
      } catch { setErro("Não consegui carregar a base de assistência.") }
    })()
  }, [])

  async function salvar() {
    setErro(""); setOk(""); setSalvando(true)
    try {
      const r = await fetch("/api/admin/atendente-virtual/assistencia", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: texto }) })
      const d = (await r.json().catch(() => ({}))) as { erro?: string }
      if (!r.ok) { setErro(d.erro ?? "Não foi possível salvar."); return }
      setOk("Complemento salvo. O assistente já passa a usar.")
    } catch { setErro("Falha de conexão. Nada foi salvo.") }
    finally { setSalvando(false) }
  }

  if (!st) return <p className="text-[13px] text-zinc-400">{erro || "Carregando base de assistência…"}</p>

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm" aria-label="Base de assistência">
      <h2 className="text-[16px] font-semibold text-zinc-900">🔧 Assistência: o que o assistente pode orientar</h2>
      <p className="mt-1 text-[12.5px] leading-relaxed text-zinc-500">
        Quando o cliente relata um problema no equipamento, o assistente pergunta o modelo e o que aparece na tela, e só passa o que estiver escrito aqui, para aquele modelo. Se não resolver, ou se não estiver aqui, ele não inventa: agenda o retorno da equipe técnica (equipamento parado entra como urgente).
      </p>

      <details className="mt-3 rounded-lg bg-zinc-50 px-3 py-2 text-[12.5px] text-zinc-600">
        <summary className="cursor-pointer font-semibold text-zinc-700">Ver a base fixa (manuais da HT-08F PLUS e HT880 MIX e vídeos da HT-8000 Plus)</summary>
        <pre className="mt-2 max-h-80 overflow-y-auto whitespace-pre-wrap font-sans text-[12px] leading-relaxed">{st.base}</pre>
      </details>

      <label className="mt-3 block text-[12.5px] font-semibold text-zinc-700">Complemento da equipe técnica <span className="font-normal text-zinc-400">(o que os técnicos costumam ajustar para resolver)</span>
        <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={10} maxLength={st.max}
          placeholder={"Escreva por modelo, no formato problema → passo a passo. Exemplo:\nMODELO HT-8000 PLUS\nProblema: rejeita todas as cédulas de R$ 2.\nO que fazer: 1) Limpar o sensor CIS. 2) Se continuar, fazer o ajuste do sensor CIS.\n\nMODELO FRAGMENTADORA X\nProblema: papel preso, luz vermelha.\nO que fazer: 1) Apertar o botão REV por 3 segundos. 2) ..."}
          className="mt-1 w-full resize-y rounded-lg border border-zinc-300 px-3 py-2 text-[13.5px] font-normal leading-relaxed" />
        <span className="mt-1 block text-[11.5px] font-normal text-zinc-500">{texto.length.toLocaleString("pt-BR")} / {st.max.toLocaleString("pt-BR")} caracteres{st.updatedAt ? ` · salvo em ${new Date(st.updatedAt).toLocaleString("pt-BR")}${st.updatedBy ? ` por ${st.updatedBy}` : ""}` : ""}. Se algo aqui contrariar a base fixa, vale o que estiver escrito aqui. Escreva só o que o cliente pode fazer com segurança.</span>
      </label>

      {erro && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-700">{erro}</p>}
      {ok && <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-[13px] text-emerald-700">{ok}</p>}
      <button onClick={() => void salvar()} disabled={salvando} className="mt-3 rounded-lg bg-emerald-600 px-4 py-2 text-[14px] font-semibold text-white disabled:opacity-60">{salvando ? "Salvando…" : "Salvar complemento"}</button>
    </section>
  )
}
