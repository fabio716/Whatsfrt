"use client"

import { useEffect, useRef, useState } from "react"

// ─── Encerrar o retorno: passo a passo + print da última tela ────────────────
// Qualquer tela que "conclui" um retorno dispara EVENTO_CONCLUIR; esta caixa
// (montada uma vez no AdminShell) ensina o passo a passo e pede: canal, relato e o
// PRINT da última tela, onde a pessoa encerrou o atendimento. O botão só libera com
// tudo pronto, e a lista "O que falta" mostra o que ainda está pendente.
// O administrador confere depois e fecha como Concluído ou Não concluído.

export const EVENTO_CONCLUIR = "retorno:concluir"
export const EVENTO_CONCLUIDO = "retorno:concluido"

export function pedirConclusaoRetorno(id: string, cliente: string): void {
  window.dispatchEvent(new CustomEvent(EVENTO_CONCLUIR, { detail: { id, cliente } }))
}

const CANAIS = [
  { id: "WHATSAPP", rotulo: "WhatsApp", dica: "pelo celular / WhatsApp fora do sistema" },
  { id: "FRTWHATS", rotulo: "frtwhats", dica: "pelo chat do sistema" },
  { id: "TELEFONE", rotulo: "Telefone", dica: "liguei para o cliente" },
  { id: "EMAIL", rotulo: "E-mail", dica: "enviei e-mail" },
] as const

const MIN_RELATO = 10

// Exemplo (dados fictícios) de como deve ser o print: a conversa terminando e o atendimento encerrado.
function ExemploDePrint() {
  return (
    <div className="overflow-hidden rounded-xl border-2 border-dashed border-emerald-300 bg-emerald-50/40 p-2" aria-label="Exemplo de print correto">
      <p className="mb-1 text-center text-[10.5px] font-bold uppercase tracking-wide text-emerald-700">Exemplo de print correto (dados fictícios)</p>
      <div className="overflow-hidden rounded-lg border border-zinc-200 bg-white text-[11px] shadow-sm">
        <div className="flex items-center justify-between border-b border-zinc-100 bg-zinc-50 px-2.5 py-1.5">
          <span className="font-semibold text-zinc-800">Cliente Exemplo Ltda</span>
          <span className="rounded-full bg-zinc-200 px-2 py-0.5 text-[9.5px] font-bold text-zinc-600">ATENDIMENTO ENCERRADO</span>
        </div>
        <div className="space-y-1 bg-[#efeae2] p-2">
          <p className="ml-auto w-fit max-w-[80%] rounded-lg bg-[#dcf8c6] px-2 py-1 text-zinc-800">Segue o orçamento que combinamos, qualquer dúvida é só chamar.</p>
          <p className="w-fit max-w-[80%] rounded-lg bg-white px-2 py-1 text-zinc-800">Recebi, obrigado! Boa tarde.</p>
          <p className="ml-auto w-fit max-w-[80%] rounded-lg bg-[#dcf8c6] px-2 py-1 text-zinc-800">Por nada! Atendimento encerrado. ✅</p>
        </div>
      </div>
      <p className="mt-1 text-center text-[10.5px] text-emerald-800">Aparece a conversa até o fim <b>e</b> o encerramento.</p>
    </div>
  )
}

export default function ConcluirRetorno() {
  const [alvo, setAlvo] = useState<{ id: string; cliente: string } | null>(null)
  const [canal, setCanal] = useState("")
  const [relato, setRelato] = useState("")
  const [print, setPrint] = useState<{ url: string; previa: string } | null>(null)
  const [subindo, setSubindo] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState("")
  const seletor = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const abrir = (e: Event) => {
      const d = (e as CustomEvent<{ id: string; cliente: string }>).detail
      if (!d?.id) return
      setAlvo(d); setCanal(""); setRelato(""); setPrint(null); setErro("")
    }
    window.addEventListener(EVENTO_CONCLUIR, abrir)
    return () => window.removeEventListener(EVENTO_CONCLUIR, abrir)
  }, [])

  // Ctrl+V com a caixa aberta cola o print (sem precisar clicar em nada).
  useEffect(() => {
    if (!alvo) return
    const colar = (e: ClipboardEvent) => {
      const item = [...(e.clipboardData?.items ?? [])].find((i) => i.kind === "file" && i.type.startsWith("image/"))
      const arq = item?.getAsFile()
      if (arq) { e.preventDefault(); void enviarPrint(arq) }
    }
    window.addEventListener("paste", colar)
    return () => window.removeEventListener("paste", colar)
  })

  async function enviarPrint(arq: File) {
    setErro(""); setSubindo(true)
    try {
      const f = new FormData(); f.append("file", arq, arq.name || "print.png")
      const r = await fetch("/api/reminders/evidencia", { method: "POST", body: f })
      const d = (await r.json().catch(() => ({}))) as { error?: string; mediaUrl?: string }
      if (!r.ok || !d.mediaUrl) { setErro(d.error ?? "Não foi possível enviar o print. Tente de novo."); return }
      setPrint({ url: d.mediaUrl, previa: URL.createObjectURL(arq) })
    } catch { setErro("Sem conexão ao enviar o print. Tente de novo.") }
    finally { setSubindo(false) }
  }

  if (!alvo) return null
  const temRelato = relato.trim().length >= MIN_RELATO
  const pronto = canal !== "" && temRelato && print !== null

  const salvar = async () => {
    if (!pronto || salvando || !print) return
    setSalvando(true); setErro("")
    try {
      const res = await fetch(`/api/reminders/${alvo.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ done: true, canal, relato: relato.trim(), evidenciaUrl: print.url }),
      })
      const d = (await res.json().catch(() => ({}))) as { error?: string }
      if (!res.ok) { setErro(d.error ?? "Não foi possível registrar. Tente de novo."); return }
      window.dispatchEvent(new CustomEvent(EVENTO_CONCLUIDO, { detail: { id: alvo.id } }))
      setAlvo(null)
    } catch {
      setErro("Sem conexão. Confira a internet e tente de novo.")
    } finally { setSalvando(false) }
  }

  const falta = [
    { ok: canal !== "", txt: "Escolher por onde você falou com o cliente" },
    { ok: temRelato, txt: `Escrever o que foi conversado (mínimo ${MIN_RELATO} letras)` },
    { ok: print !== null, txt: "Anexar o print da última tela (onde você encerrou)" },
  ]

  return (
    <div className="fixed inset-0 z-[130] flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="concluir-titulo">
      <div className="flex max-h-[94vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl">
        <div className="border-b border-zinc-100 px-5 py-4">
          <h2 id="concluir-titulo" className="text-[16px] font-semibold text-zinc-900">Encerrar o retorno de {alvo.cliente}</h2>
          <p className="mt-1 text-[12px] text-zinc-500">Faça os 4 passos abaixo. O botão só libera quando tudo estiver pronto.</p>
        </div>
        <div className="space-y-4 overflow-y-auto px-5 py-4">
          <ol className="space-y-2 rounded-xl bg-sky-50 p-3 text-[12.5px] leading-snug text-sky-950">
            <li><b>1.</b> <b>Termine o atendimento</b> com o cliente (responda e, se for o caso, encerre a conversa).</li>
            <li><b>2.</b> <b>Tire um print da última tela</b> onde você encerrou. No computador: aperte <kbd className="rounded border border-sky-300 bg-white px-1">Windows</kbd> + <kbd className="rounded border border-sky-300 bg-white px-1">Shift</kbd> + <kbd className="rounded border border-sky-300 bg-white px-1">S</kbd> e selecione a conversa.</li>
            <li><b>3.</b> <b>Cole o print aqui</b> apertando <kbd className="rounded border border-sky-300 bg-white px-1">Ctrl</kbd> + <kbd className="rounded border border-sky-300 bg-white px-1">V</kbd>, ou clique no quadro abaixo para escolher o arquivo.</li>
            <li><b>4.</b> <b>Conte por onde falou</b> e o que foi combinado. Depois clique em <b>Encerrar retorno</b>.</li>
          </ol>

          <div>
            <p className="mb-1.5 text-[12.5px] font-semibold text-zinc-800">Print da última tela *</p>
            {print ? (
              <div className="relative inline-block">
                {/* eslint-disable-next-line @next/next/no-img-element -- prévia local do print */}
                <img src={print.previa} alt="Print anexado" className="max-h-44 rounded-xl border border-zinc-200" />
                <button type="button" onClick={() => setPrint(null)} className="absolute right-1 top-1 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white">Trocar</button>
                <p className="mt-1 text-[11.5px] font-medium text-emerald-700">✅ Print anexado. Confira se aparece o fim da conversa e o encerramento.</p>
              </div>
            ) : (
              <>
                <button type="button" onClick={() => seletor.current?.click()} disabled={subindo} className="flex w-full flex-col items-center gap-1 rounded-xl border-2 border-dashed border-zinc-300 px-3 py-5 text-[12.5px] text-zinc-600 hover:bg-zinc-50 disabled:opacity-60">
                  <span aria-hidden className="text-[20px]">🖼️</span>
                  <span className="font-semibold">{subindo ? "Enviando o print…" : "Cole o print aqui (Ctrl + V)"}</span>
                  <span className="text-[11px] text-zinc-500">ou clique para escolher o arquivo</span>
                </button>
                <input ref={seletor} type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="hidden" onChange={(e) => { const a = e.target.files?.[0]; if (a) void enviarPrint(a); e.target.value = "" }} />
                <div className="mt-2"><ExemploDePrint /></div>
              </>
            )}
          </div>

          <fieldset>
            <legend className="text-[12.5px] font-semibold text-zinc-800">Por onde você falou com o cliente? *</legend>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {CANAIS.map((c) => (
                <label key={c.id} className={`cursor-pointer rounded-xl border px-3 py-2 text-[12.5px] ${canal === c.id ? "border-[#002d6b] bg-[#002d6b]/5 font-semibold text-[#002d6b]" : "border-zinc-200 text-zinc-700 hover:bg-zinc-50"}`}>
                  <input type="radio" name="canal-retorno" value={c.id} checked={canal === c.id} onChange={() => setCanal(c.id)} className="sr-only" />
                  <span className="block">{c.rotulo}</span>
                  <span className="block text-[10.5px] font-normal text-zinc-500">{c.dica}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <label className="block">
            <span className="text-[12.5px] font-semibold text-zinc-800">O que foi conversado / combinado? *</span>
            <textarea
              value={relato} onChange={(e) => setRelato(e.target.value.slice(0, 500))} rows={3}
              placeholder="Ex.: Falei com o Sr. João, ele vai aprovar o orçamento até sexta."
              className="mt-1.5 w-full rounded-xl border border-zinc-300 px-3 py-2 text-[13px] text-zinc-800 outline-none focus:border-[#0b3f8a]"
            />
            <span className="text-[11px] text-zinc-500">{relato.trim().length < MIN_RELATO ? `Escreva pelo menos ${MIN_RELATO} letras.` : `${relato.length}/500`}</span>
          </label>

          <ul className="space-y-1 rounded-xl border border-zinc-200 p-3 text-[12px]" aria-label="O que falta">
            <li className="text-[11px] font-bold uppercase tracking-wide text-zinc-500">{pronto ? "Tudo pronto" : "O que falta para encerrar"}</li>
            {falta.map((f) => (
              <li key={f.txt} className={f.ok ? "text-emerald-700" : "text-zinc-700"}>{f.ok ? "✅" : "⬜"} {f.txt}</li>
            ))}
          </ul>
          {erro && <p role="alert" className="text-[12px] font-medium text-red-600">⚠️ {erro}</p>}
        </div>
        <div className="flex gap-2 border-t border-zinc-100 px-5 py-3">
          <button type="button" onClick={() => setAlvo(null)} className="flex-1 rounded-xl border border-zinc-300 px-3 py-2 text-[13px] font-semibold text-zinc-700 hover:bg-zinc-50">Cancelar</button>
          <button type="button" onClick={() => void salvar()} disabled={!pronto || salvando} className="flex-1 rounded-xl bg-[#002d6b] px-3 py-2 text-[13px] font-semibold text-white hover:bg-[#0b3f8a] disabled:cursor-not-allowed disabled:opacity-40">
            {salvando ? "Registrando…" : "Encerrar retorno"}
          </button>
        </div>
      </div>
    </div>
  )
}
