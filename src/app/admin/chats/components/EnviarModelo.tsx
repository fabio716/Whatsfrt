"use client"

import { useEffect, useState } from "react"

// Botão "Modelo" no chat. Só aparece com a API oficial do WhatsApp (Meta) ativa.
// Depois de 24 h sem mensagem do cliente, a Meta só aceita MODELO aprovado: aqui a
// pessoa escolhe o modelo, preenche os campos, vê a prévia e envia.

interface Modelo { nome: string; idioma: string; categoria: string; corpo: string; variaveis: number }

const ROTULO_CATEGORIA: Record<string, string> = { UTILITY: "Utilidade", MARKETING: "Oferta" }

function preencher(texto: string, valores: string[]): string {
  return texto.replace(/\{\{\s*(\d+)\s*\}\}/g, (_, n: string) => valores[Number(n) - 1]?.trim() || `[campo ${n}]`)
}

export default function EnviarModelo({ contactId, nomeCliente, foraDaJanela }: Readonly<{ contactId: string; nomeCliente: string; foraDaJanela: boolean }>) {
  const [ativo, setAtivo] = useState(false)
  const [aberto, setAberto] = useState(false)
  const [modelos, setModelos] = useState<Modelo[] | null>(null)
  const [escolhido, setEscolhido] = useState<Modelo | null>(null)
  const [valores, setValores] = useState<string[]>([])
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState("")

  useEffect(() => {
    void fetch("/api/whatsapp/status", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { provider?: string } | null) => setAtivo(d?.provider === "meta"))
      .catch(() => {})
  }, [])

  async function abrir() {
    setAberto(true); setErro(""); setEscolhido(null)
    try {
      const r = await fetch("/api/modelos", { cache: "no-store" })
      const d = (await r.json()) as { modelos?: Modelo[]; erro?: string | null }
      setModelos(d.modelos ?? [])
      if (d.erro) setErro(d.erro)
    } catch { setErro("Não consegui carregar os modelos."); setModelos([]) }
  }

  function escolher(m: Modelo) {
    setEscolhido(m)
    // O 1º campo costuma ser o nome do cliente: já vem preenchido (pode trocar).
    setValores(Array.from({ length: m.variaveis }, (_, i) => (i === 0 ? nomeCliente.split(" ")[0] ?? "" : "")))
  }

  async function enviar() {
    if (!escolhido) return
    if (valores.slice(0, escolhido.variaveis).some((v) => !v.trim())) { setErro("Preencha todos os campos."); return }
    setEnviando(true); setErro("")
    try {
      const r = await fetch("/api/messages/send-template", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contactId, nome: escolhido.nome, idioma: escolhido.idioma, valores }),
      })
      const d = (await r.json().catch(() => ({}))) as { error?: string | null }
      if (!r.ok) { setErro(d.error ?? "Não foi possível enviar."); return }
      setAberto(false)
    } catch { setErro("Falha de conexão. O modelo não foi enviado.") }
    finally { setEnviando(false) }
  }

  if (!ativo) return null

  return (
    <>
      <button
        type="button" onClick={() => void abrir()}
        title={foraDaJanela ? "Mais de 24 h sem mensagem do cliente: só modelo aprovado" : "Enviar um modelo de mensagem aprovado"}
        className={`flex h-10 flex-shrink-0 items-center justify-center rounded-full border px-3 text-[12px] font-semibold transition-colors ${foraDaJanela ? "border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100" : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"}`}
      >
        📋 Modelo
      </button>

      {aberto && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/40 p-3 sm:items-center" role="dialog" aria-modal="true" aria-label="Enviar modelo de mensagem">
          <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3">
              <h2 className="text-[15px] font-semibold text-zinc-900">📋 Enviar modelo para {nomeCliente}</h2>
              <button type="button" onClick={() => setAberto(false)} aria-label="Fechar" className="rounded-lg px-2 py-1 text-zinc-500 hover:bg-zinc-100">✕</button>
            </div>
            <div className="overflow-y-auto px-5 py-4">
              {foraDaJanela && <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] leading-relaxed text-amber-900">O cliente não escreve há mais de 24 horas. Pela regra do WhatsApp oficial, só dá para chamar com um modelo aprovado. Quando ele responder, a conversa volta a ser livre.</p>}
              {modelos === null && <p className="text-[13px] text-zinc-400">Carregando modelos…</p>}
              {modelos?.length === 0 && !erro && <p className="text-[13px] text-zinc-500">Nenhum modelo aprovado ainda. O administrador cria em “Modelos de mensagem”.</p>}

              {!escolhido && modelos && modelos.length > 0 && (
                <ul className="space-y-2">
                  {modelos.map((m) => (
                    <li key={`${m.nome}-${m.idioma}`}>
                      <button type="button" onClick={() => escolher(m)} className="w-full rounded-xl border border-zinc-200 p-3 text-left hover:border-emerald-400 hover:bg-emerald-50/40">
                        <span className="text-[12px] font-semibold text-zinc-800">{m.nome.replace(/_/g, " ")}</span>
                        <span className={`ml-2 rounded px-1.5 py-0.5 text-[10.5px] font-semibold ${m.categoria === "MARKETING" ? "bg-violet-50 text-violet-700" : "bg-sky-50 text-sky-700"}`}>{ROTULO_CATEGORIA[m.categoria] ?? m.categoria}</span>
                        <span className="mt-1 block whitespace-pre-line text-[12.5px] leading-snug text-zinc-500">{m.corpo}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {escolhido && (
                <div>
                  <button type="button" onClick={() => setEscolhido(null)} className="mb-3 text-[12px] font-medium text-zinc-500 hover:text-zinc-800">← Escolher outro modelo</button>
                  {Array.from({ length: escolhido.variaveis }, (_, i) => (
                    <label key={i} className="mb-2 block text-[12.5px] font-semibold text-zinc-700">Campo {i + 1}{i === 0 ? " (normalmente o nome do cliente)" : ""}
                      <input value={valores[i] ?? ""} maxLength={300} onChange={(e) => setValores((v) => { const n = [...v]; n[i] = e.target.value; return n })} className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-[14px] font-normal" />
                    </label>
                  ))}
                  <p className="mt-3 text-[11.5px] font-semibold uppercase tracking-wide text-zinc-400">Como o cliente vai receber</p>
                  <p className="mt-1 whitespace-pre-line rounded-xl bg-[#d9fdd3] px-3 py-2 text-[13.5px] leading-relaxed text-zinc-800">{preencher(escolhido.corpo, valores)}</p>
                </div>
              )}
              {erro && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-700">{erro}</p>}
            </div>
            {escolhido && (
              <div className="border-t border-zinc-100 px-5 py-3">
                <button type="button" onClick={() => void enviar()} disabled={enviando} className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-[14px] font-semibold text-white disabled:opacity-60">{enviando ? "Enviando…" : "Enviar modelo"}</button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
