"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { QUIZ, FRASE_FINAL, normalizarFrase } from "@/lib/treinamentoMeta"

// ═══════════════════════════════════════════════════════════════════════════
// Trilha de treinamento do WhatsApp oficial — OBRIGATÓRIA para a equipe.
//
// Simulador: clientes, modelos e transmissão são de EXEMPLO. Nada é enviado.
// Não dá para fechar nem pular: cada etapa só libera depois que a pessoa
// faz o exercício certo (digitando, escolhendo, trocando modelo…). No fim o
// servidor confere a prova e grava a conclusão (o admin acompanha em
// Equipe → Treinamento). O admin também pode abrir pelo evento abaixo.
// ═══════════════════════════════════════════════════════════════════════════

export const EVENTO_ABRIR_TREINAMENTO = "whatsfrt:abrir-treinamento"
const CHAVE_ETAPA = "whatsfrt.treino.etapa"

interface ModeloTreino { nome: string; categoria: "UTILITY" | "MARKETING"; corpo: string; campos: string[] }

// Os mesmos modelos aprovados da FRT (mais um de oferta, só para o treino).
const MODELOS: ModeloTreino[] = [
  { nome: "retorno_combinado", categoria: "UTILITY", corpo: "Olá, {{1}}! Aqui é {{2}}, da FRT Automação. Estou retornando o seu atendimento sobre {{3}}, como combinamos. Podemos continuar por aqui?", campos: ["Nome do cliente", "Seu nome", "Assunto"] },
  { nome: "continuar_atendimento", categoria: "UTILITY", corpo: "Olá, {{1}}! Aqui é {{2}}, da FRT Automação. Ficou alguma dúvida sobre o seu atendimento? É só responder esta mensagem que continuamos.", campos: ["Nome do cliente", "Seu nome"] },
  { nome: "retorno_assistencia", categoria: "UTILITY", corpo: "Olá, {{1}}! Aqui é a assistência técnica da FRT Automação, sobre o seu equipamento {{2}}. Podemos falar agora para seguir com o atendimento?", campos: ["Nome do cliente", "Equipamento"] },
  { nome: "orcamento_pronto", categoria: "UTILITY", corpo: "Olá, {{1}}! O orçamento nº {{2}} que você solicitou à FRT Automação está pronto. Posso te enviar os detalhes por aqui?", campos: ["Nome do cliente", "Número do orçamento"] },
  { nome: "proposta_site", categoria: "UTILITY", corpo: "Olá, {{1}}! Recebemos pelo site da FRT Automação o seu pedido de proposta sobre {{2}}. Sou {{3}} e vou te atender. Podemos seguir por aqui?", campos: ["Nome do cliente", "Produto", "Seu nome"] },
]
const MODELO_OFERTA: ModeloTreino = { nome: "oferta_frt", categoria: "MARKETING", corpo: "Olá, {{1}}! A FRT Automação preparou uma condição especial: {{2}}. Quer que eu te mande os detalhes?", campos: ["Nome do cliente", "A condição especial"] }
const PRECO_MARKETING = 0.0625

const preencher = (corpo: string, v: string[]) => corpo.replace(/\{\{(\d+)\}\}/g, (_, n: string) => v[Number(n) - 1]?.trim() || `{{${n}}}`)
const norm = (t: string) => normalizarFrase(t)
const usd = (v: number) => `US$ ${v.toFixed(2).replace(".", ",")}`

const ETAPAS = ["Boas-vindas", "Por que mudou", "Regra das 24 h", "Escolher modelo", "Trocar modelo", "Transmissão", "Prova", "Conclusão"]

// ─── Certificado (assinado pelo MAX) ─────────────────────────────────────────
const MAX_CERTIFICADO = "/max/animated/04-joinha-piscando.webp"
const dataBr = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" })

// Diploma enrolado na mão do MAX (ele "entrega" o certificado).
function Diploma({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 40" className={className} aria-hidden>
      <rect x="6" y="8" width="52" height="24" rx="3" fill="#fffaf0" stroke="#c9a227" strokeWidth="2" />
      <ellipse cx="6" cy="20" rx="5" ry="12" fill="#f3e6c4" stroke="#c9a227" strokeWidth="2" />
      <ellipse cx="58" cy="20" rx="5" ry="12" fill="#f3e6c4" stroke="#c9a227" strokeWidth="2" />
      <rect x="28" y="6" width="8" height="28" fill="#0d5fb3" />
      <circle cx="32" cy="20" r="6" fill="#c9a227" stroke="#a37f12" strokeWidth="1.5" />
    </svg>
  )
}

export function Certificado({ nome, data }: { nome: string; data: string }) {
  return (
    <div className="relative mx-auto max-w-xl overflow-hidden rounded-2xl border-[6px] border-double border-[#c9a227] bg-gradient-to-br from-[#fffdf6] to-[#f6f0dc] px-6 pb-5 pt-6 text-center shadow-lg">
      <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-[#0d5fb3]">FRT Automação</p>
      <p className="mt-1 font-serif text-[26px] font-bold text-zinc-900">Certificado de Treinamento</p>
      <p className="mt-3 text-[13px] text-zinc-600">Certificamos que</p>
      <p className="mt-1 font-serif text-[24px] font-bold text-[#0d5fb3]">{nome}</p>
      <p className="mx-auto mt-2 max-w-md text-[13px] leading-relaxed text-zinc-700">concluiu o treinamento <strong>WhatsApp oficial da FRT</strong>: regra das 24 horas, uso de modelos aprovados, transmissão com aprovação e boas práticas para proteger o número da empresa.</p>
      <p className="mt-2 text-[12px] text-zinc-500">{dataBr(data)}</p>
      <div className="mt-3 flex items-end justify-between gap-3">
        <div className="relative h-28 w-28 shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element -- imagem animada pequena */}
          <img src={MAX_CERTIFICADO} alt="MAX entregando o certificado" className="h-28 w-28 object-contain" />
          <Diploma className="absolute -right-3 bottom-10 h-8 w-12 -rotate-[18deg] drop-shadow" />
        </div>
        <div className="flex-1 pb-2 text-right">
          <p className="text-[30px] leading-none text-[#0d5fb3]" style={{ fontFamily: "'Brush Script MT', 'Segoe Script', cursive" }}>Max</p>
          <div className="ml-auto mt-1 w-44 border-t border-zinc-400" />
          <p className="mt-1 text-[11px] text-zinc-600">MAX — assistente virtual da FRT</p>
        </div>
      </div>
    </div>
  )
}

// Abre o certificado sozinho numa janela para imprimir ou salvar em PDF.
export function imprimirCertificado(nome: string, data: string) {
  const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c)
  const w = window.open("", "_blank", "width=900,height=700")
  if (!w) { alert("Libere as janelas (pop-up) do navegador para imprimir o certificado."); return }
  const max = location.origin + MAX_CERTIFICADO
  w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Certificado - ${esc(nome)}</title>
<style>@page{size:A4 landscape;margin:12mm}body{margin:0;font-family:Arial,sans-serif;background:#fff}
.c{box-sizing:border-box;height:180mm;border:10px double #c9a227;border-radius:16px;background:linear-gradient(135deg,#fffdf6,#f6f0dc);padding:18mm 22mm;text-align:center;position:relative;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.k{color:#0d5fb3;letter-spacing:.3em;font-size:13px;font-weight:bold;text-transform:uppercase}.t{font-family:Georgia,serif;font-size:40px;font-weight:bold;margin:6px 0 18px}
.n{font-family:Georgia,serif;font-size:36px;color:#0d5fb3;font-weight:bold;margin:6px 0 12px}.x{font-size:16px;color:#333;max-width:180mm;margin:0 auto;line-height:1.5}
.d{color:#666;margin-top:12px}.r{position:absolute;left:22mm;right:22mm;bottom:14mm;display:flex;justify-content:space-between;align-items:flex-end}
.s{text-align:right}.a{font-family:'Brush Script MT','Segoe Script',cursive;font-size:48px;color:#0d5fb3;line-height:1}.l{border-top:1px solid #888;width:70mm;margin:4px 0 4px auto}
.m{position:relative;width:55mm;height:55mm}.m img{width:55mm;height:55mm;object-fit:contain}.m svg{position:absolute;right:-9mm;bottom:22mm;width:24mm;transform:rotate(-18deg)}</style></head>
<body><div class="c"><div class="k">FRT Automação</div><div class="t">Certificado de Treinamento</div><div>Certificamos que</div>
<div class="n">${esc(nome)}</div><div class="x">concluiu o treinamento <b>WhatsApp oficial da FRT</b>: regra das 24 horas, uso de modelos aprovados, transmissão com aprovação e boas práticas para proteger o número da empresa.</div>
<div class="d">${esc(dataBr(data))}</div><div class="r"><div class="m"><img src="${max}" alt="MAX">
<svg viewBox="0 0 64 40"><rect x="6" y="8" width="52" height="24" rx="3" fill="#fffaf0" stroke="#c9a227" stroke-width="2"/><ellipse cx="6" cy="20" rx="5" ry="12" fill="#f3e6c4" stroke="#c9a227" stroke-width="2"/><ellipse cx="58" cy="20" rx="5" ry="12" fill="#f3e6c4" stroke="#c9a227" stroke-width="2"/><rect x="28" y="6" width="8" height="28" fill="#0d5fb3"/><circle cx="32" cy="20" r="6" fill="#c9a227"/></svg></div>
<div class="s"><div class="a">Max</div><div class="l"></div><div style="font-size:13px;color:#555">MAX — assistente virtual da FRT</div></div></div></div>
<script>window.onload=function(){setTimeout(function(){window.print()},400)}</script></body></html>`)
  w.document.close()
}

// ─── Peças visuais ───────────────────────────────────────────────────────────
function Tarefa({ children }: { children: React.ReactNode }) {
  return <div className="rounded-xl border-2 border-sky-300 bg-sky-50 px-4 py-3 text-[13.5px] leading-relaxed text-sky-900"><strong>👉 Sua tarefa: </strong>{children}</div>
}
function Erro({ children }: { children: React.ReactNode }) {
  return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-[13px] leading-relaxed text-red-700">❌ {children}</p>
}
function Certo({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg bg-emerald-50 px-3 py-2 text-[13px] leading-relaxed text-emerald-800">✅ {children}</p>
}
function Botao({ onClick, disabled, children, cor = "zinc" }: { onClick: () => void; disabled?: boolean; children: React.ReactNode; cor?: "zinc" | "verde" }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className={`rounded-xl px-5 py-2.5 text-[14px] font-semibold text-white disabled:opacity-40 ${cor === "verde" ? "bg-emerald-600 hover:bg-emerald-700" : "bg-zinc-900 hover:bg-zinc-700"}`}>
      {children}
    </button>
  )
}

// Seletor de modelo igual ao do chat: lista → campos → prévia → enviar.
function SeletorModelo({ cliente, modelos, inicial, validar, aoEnviar, aoErrar }: {
  cliente: string
  modelos: ModeloTreino[]
  inicial?: string
  validar: (m: ModeloTreino, v: string[]) => string | null
  aoEnviar: (texto: string) => void
  aoErrar: () => void
}) {
  const [escolhido, setEscolhido] = useState<ModeloTreino | null>(modelos.find((m) => m.nome === inicial) ?? null)
  const [valores, setValores] = useState<string[]>([])
  const [erro, setErro] = useState("")
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white shadow-xl">
      <div className="border-b border-zinc-100 px-4 py-3 text-[14px] font-semibold text-zinc-900">📋 Enviar modelo para {cliente}</div>
      <div className="max-h-[42vh] overflow-y-auto px-4 py-3">
        {!escolhido ? (
          <ul className="space-y-2">
            {modelos.map((m) => (
              <li key={m.nome}>
                <button type="button" onClick={() => { setEscolhido(m); setValores([]); setErro("") }} className="w-full rounded-xl border border-zinc-200 p-3 text-left hover:border-emerald-400 hover:bg-emerald-50/40">
                  <span className="text-[12px] font-semibold text-zinc-800">{m.nome.replace(/_/g, " ")}</span>
                  <span className={`ml-2 rounded px-1.5 py-0.5 text-[10.5px] font-semibold ${m.categoria === "MARKETING" ? "bg-violet-50 text-violet-700" : "bg-sky-50 text-sky-700"}`}>{m.categoria === "MARKETING" ? "Oferta" : "Utilidade"}</span>
                  <span className="mt-1 block text-[12.5px] leading-snug text-zinc-500">{m.corpo}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div>
            <button type="button" onClick={() => { setEscolhido(null); setErro("") }} className="mb-3 rounded-lg border border-zinc-300 px-2.5 py-1 text-[12px] font-semibold text-zinc-600 hover:bg-zinc-50">← Escolher outro modelo</button>
            <p className="mb-2 text-[12px] font-semibold text-zinc-800">{escolhido.nome.replace(/_/g, " ")}</p>
            {escolhido.campos.map((rotulo, i) => (
              <label key={rotulo} className="mb-2 block text-[12.5px] font-semibold text-zinc-700">Campo {i + 1} — {rotulo}
                <input value={valores[i] ?? ""} onChange={(e) => { setErro(""); setValores((v) => { const n = [...v]; n[i] = e.target.value; return n }) }} className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-[14px] font-normal" />
              </label>
            ))}
            <p className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-zinc-400">Como o cliente vai receber</p>
            <p className="mt-1 rounded-xl bg-[#d9fdd3] px-3 py-2 text-[13.5px] leading-relaxed text-zinc-800">{preencher(escolhido.corpo, valores)}</p>
          </div>
        )}
        {erro && <div className="mt-3"><Erro>{erro}</Erro></div>}
      </div>
      {escolhido && (
        <div className="border-t border-zinc-100 px-4 py-3">
          <button type="button" className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-[14px] font-semibold text-white" onClick={() => {
            const problema = validar(escolhido, valores)
            if (problema) { setErro(problema); aoErrar(); return }
            aoEnviar(preencher(escolhido.corpo, valores))
          }}>Enviar modelo</button>
        </div>
      )}
    </div>
  )
}

// Conversa simulada (estilo WhatsApp).
interface Bolha { de: "cliente" | "eu" | "sistema"; texto: string }
function Conversa({ cliente, bolhas }: { cliente: string; bolhas: Bolha[] }) {
  const fim = useRef<HTMLDivElement>(null)
  useEffect(() => { fim.current?.scrollIntoView({ block: "end" }) }, [bolhas.length])
  return (
    <div className="rounded-2xl border border-zinc-200 bg-[#efeae2]">
      <div className="rounded-t-2xl bg-white px-4 py-2.5 text-[13px] font-semibold text-zinc-800">👤 {cliente} <span className="font-normal text-zinc-400">· cliente de exemplo</span></div>
      <div className="max-h-[30vh] space-y-2 overflow-y-auto p-3">
        {bolhas.map((b, i) => b.de === "sistema"
          ? <p key={i} className="mx-auto w-fit rounded-lg bg-amber-100 px-3 py-1 text-center text-[11.5px] text-amber-900">{b.texto}</p>
          : <p key={i} className={`max-w-[80%] rounded-xl px-3 py-2 text-[13px] leading-relaxed shadow-sm ${b.de === "eu" ? "ml-auto bg-[#d9fdd3]" : "bg-white"}`}>{b.texto}{b.de === "eu" && <span className="ml-2 text-[11px] text-sky-500">✓✓</span>}</p>)}
        <div ref={fim} />
      </div>
    </div>
  )
}

// ─── Etapas ─────────────────────────────────────────────────────────────────
type Fim = (erros: number) => void

function EtapaBoasVindas({ nome, fim }: { nome: string; fim: Fim }) {
  return (
    <div className="space-y-4">
      <h2 className="text-[20px] font-bold text-zinc-900">Olá, {nome.split(" ")[0]}! 👋</h2>
      <p className="text-[14px] leading-relaxed text-zinc-600">O WhatsApp da FRT agora é <strong>oficial</strong>. Este treinamento mostra, na prática, como trabalhar daqui para a frente. Leva uns <strong>10 minutos</strong>.</p>
      <ul className="space-y-2 text-[13.5px] text-zinc-700">
        <li className="rounded-xl bg-zinc-50 px-3 py-2">🧪 É um <strong>simulador</strong>: clientes e mensagens são de exemplo. <strong>Nada é enviado de verdade.</strong></li>
        <li className="rounded-xl bg-zinc-50 px-3 py-2">✍️ Você vai <strong>fazer</strong> cada coisa: escolher modelo, trocar, preencher, montar transmissão.</li>
        <li className="rounded-xl bg-zinc-50 px-3 py-2">🔒 É <strong>obrigatório</strong> e não dá para pular. O sistema libera quando você concluir.</li>
      </ul>
      <Botao onClick={() => fim(0)}>Começar o treinamento</Botao>
    </div>
  )
}

const ANTES_AGORA: [string, string][] = [
  ["Ligação pelo QR Code, não autorizada pela Meta", "API oficial do WhatsApp, autorizada"],
  ["Número caía e era restringido", "Conexão estável"],
  ["Chamava qualquer cliente a qualquer hora", "Depois de 24 h sem o cliente escrever: só modelo"],
  ["Transmissão saía na hora", "Transmissão vai para aprovação, com custo"],
  ["Dava para editar ou apagar mensagem", "Mensagem enviada não muda mais"],
]
function EtapaPorQue({ fim }: { fim: Fim }) {
  const [ok, setOk] = useState(false)
  return (
    <div className="space-y-4">
      <h2 className="text-[18px] font-bold text-zinc-900">Por que mudamos</h2>
      <p className="text-[14px] leading-relaxed text-zinc-600">O modo antigo, pelo QR Code, não era autorizado pela Meta. Por isso o número foi restringido várias vezes e ficamos sem atender. Agora usamos a <strong>API oficial</strong>: o que conta é a <strong>qualidade</strong>. Se clientes denunciarem ou bloquearem, a Meta limita o número.</p>
      <div className="overflow-hidden rounded-2xl border border-zinc-200">
        <div className="grid grid-cols-2 bg-zinc-900 text-[12px] font-semibold uppercase text-white"><p className="px-3 py-2">❌ Como era</p><p className="border-l border-zinc-700 px-3 py-2">✅ Como é agora</p></div>
        {ANTES_AGORA.map(([a, b]) => <div key={a} className="grid grid-cols-2 border-t border-zinc-100 text-[12.5px]"><p className="bg-red-50/60 px-3 py-2 text-zinc-600">{a}</p><p className="border-l border-zinc-100 bg-emerald-50/60 px-3 py-2 font-medium text-zinc-800">{b}</p></div>)}
      </div>
      <label className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-[13.5px] text-zinc-800">
        <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} className="mt-0.5 h-4 w-4 accent-emerald-600" />
        Entendi por que mudamos e que a qualidade do número depende de mim.
      </label>
      <Botao onClick={() => fim(0)} disabled={!ok}>Próximo</Botao>
    </div>
  )
}

const CLIENTES_24H = [
  { nome: "João — Padaria Central", ultima: "há 2 horas", livre: true },
  { nome: "Rita — Supermercado Rio", ultima: "há 3 dias", livre: false },
  { nome: "Paulo — Banco Cooperativo", ultima: "há 20 minutos", livre: true },
  { nome: "Sônia — Lotérica Sorte", ultima: "há 30 horas", livre: false },
]
function Etapa24h({ fim }: { fim: Fim }) {
  const [resp, setResp] = useState<Record<number, boolean>>({})
  const [erro, setErro] = useState("")
  const [erros, setErros] = useState(0)
  const [ok, setOk] = useState(false)
  const conferir = () => {
    if (Object.keys(resp).length < CLIENTES_24H.length) { setErro("Marque uma opção para cada cliente."); return }
    const errado = CLIENTES_24H.findIndex((c, i) => resp[i] !== c.livre)
    if (errado >= 0) {
      const c = CLIENTES_24H[errado]
      setErro(`Confira ${c.nome.split(" —")[0]}: a última mensagem do cliente foi ${c.ultima}. ${c.livre ? "Isso está dentro das 24 horas, então a conversa é livre." : "Passou de 24 horas, então só com modelo."}`)
      setErros((n) => n + 1); return
    }
    setErro(""); setOk(true)
  }
  return (
    <div className="space-y-4">
      <h2 className="text-[18px] font-bold text-zinc-900">A regra das 24 horas</h2>
      <p className="text-[14px] leading-relaxed text-zinc-600">Conta a <strong>última mensagem DO CLIENTE</strong>. Até 24 horas: conversa livre e grátis. Passou disso: só dá para chamar com <strong>modelo aprovado</strong>. Quando o cliente responde, abre mais 24 horas.</p>
      <Tarefa>para cada cliente, marque se você pode escrever normalmente ou se precisa de modelo.</Tarefa>
      <div className="space-y-2">
        {CLIENTES_24H.map((c, i) => (
          <div key={c.nome} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 px-3 py-2">
            <span className="text-[13px] text-zinc-800"><strong>{c.nome}</strong><br /><span className="text-zinc-500">Última mensagem do cliente: {c.ultima}</span></span>
            <span className="flex gap-1.5">
              {[["Conversa livre", true], ["Só com modelo", false]].map(([rot, val]) => (
                <button key={String(rot)} type="button" disabled={ok} onClick={() => setResp((r) => ({ ...r, [i]: val as boolean }))}
                  className={`rounded-lg px-2.5 py-1.5 text-[12px] font-semibold ring-1 ring-inset ${resp[i] === val ? "bg-zinc-900 text-white ring-zinc-900" : "text-zinc-600 ring-zinc-300 hover:bg-zinc-50"}`}>{rot as string}</button>
              ))}
            </span>
          </div>
        ))}
      </div>
      {erro && <Erro>{erro}</Erro>}
      {ok ? <><Certo>Isso mesmo! João e Paulo: conversa livre. Rita e Sônia: só com modelo.</Certo><Botao onClick={() => fim(erros)}>Próximo</Botao></> : <Botao onClick={conferir}>Conferir</Botao>}
    </div>
  )
}

function EtapaEscolherModelo({ fim }: { fim: Fim }) {
  const [fase, setFase] = useState<"tentar" | "modal" | "enviado" | "livre" | "ok">("tentar")
  const [bolhas, setBolhas] = useState<Bolha[]>([
    { de: "cliente", texto: "Bom dia! Pode me mandar o orçamento da contadora de cédulas?" },
    { de: "sistema", texto: "Última mensagem da cliente: há 3 dias" },
  ])
  const [texto, setTexto] = useState("")
  const [aviso, setAviso] = useState("")
  const [erros, setErros] = useState(0)
  const errou = () => setErros((n) => n + 1)
  const enviarLivre = () => {
    if (fase === "tentar") { setAviso("A cliente não escreve há mais de 24 horas: o texto normal não sai. Clique em 📋 Modelo."); errou(); return }
    if (texto.trim().length < 10) { setAviso("Escreva uma resposta de verdade para a cliente (pelo menos 10 letras)."); return }
    setBolhas((b) => [...b, { de: "eu", texto: texto.trim() }]); setTexto(""); setAviso(""); setFase("ok")
  }
  return (
    <div className="space-y-3">
      <h2 className="text-[18px] font-bold text-zinc-900">Chamar cliente com modelo</h2>
      <p className="text-[13.5px] leading-relaxed text-zinc-600"><strong>Situação:</strong> você prometeu mandar o <strong>orçamento nº 4521</strong> para a <strong>Maria</strong>, do Mercado Bom Preço. Ela não escreve há 3 dias.</p>
      {fase === "tentar" && <Tarefa>tente responder digitando no campo abaixo. Depois descubra o caminho certo.</Tarefa>}
      {fase === "modal" && <Tarefa>escolha o modelo certo para avisar que o orçamento está pronto e preencha os campos com os dados da situação.</Tarefa>}
      {fase === "livre" && <Tarefa>a Maria respondeu! Agora a conversa está livre: digite uma resposta normal e envie.</Tarefa>}
      <Conversa cliente="Maria — Mercado Bom Preço" bolhas={bolhas} />
      {fase !== "modal" && fase !== "ok" && (
        <div className="flex gap-2">
          <button type="button" onClick={() => { if (fase === "tentar") { setFase("modal"); setAviso("") } }}
            className={`rounded-full border px-3 text-[12px] font-semibold ${fase === "tentar" ? "animate-pulse border-amber-400 bg-amber-50 text-amber-900" : "border-zinc-200 text-zinc-400"}`}>📋 Modelo</button>
          <input value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") enviarLivre() }} placeholder="Digite uma mensagem" className="flex-1 rounded-full border border-zinc-300 px-4 py-2 text-[13.5px]" />
          <button type="button" onClick={enviarLivre} className="rounded-full bg-emerald-600 px-4 text-[13px] font-semibold text-white">Enviar</button>
        </div>
      )}
      {aviso && <Erro>{aviso}</Erro>}
      {fase === "modal" && (
        <SeletorModelo cliente="Maria" modelos={MODELOS} aoErrar={errou}
          validar={(m, v) => {
            if (m.nome !== "orcamento_pronto") return `O modelo “${m.nome.replace(/_/g, " ")}” não é para avisar orçamento. Clique em “← Escolher outro modelo” e escolha o certo.`
            if (norm(v[0] ?? "") !== "maria") return "O Campo 1 é o nome da cliente: escreva Maria."
            if ((v[1] ?? "").replace(/\D/g, "") !== "4521") return "O Campo 2 é o número do orçamento da situação: 4521."
            return null
          }}
          aoEnviar={(t) => {
            setBolhas((b) => [...b, { de: "eu", texto: t }]); setFase("enviado")
            setTimeout(() => { setBolhas((b) => [...b, { de: "cliente", texto: "Oi! Pode mandar sim 😊" }, { de: "sistema", texto: "Conversa liberada por 24 horas" }]); setFase("livre") }, 1500)
          }} />
      )}
      {fase === "enviado" && <p className="text-[12.5px] text-zinc-500">Modelo enviado. Aguardando a resposta da cliente…</p>}
      {fase === "ok" && <><Certo>Perfeito! Modelo para chamar depois de 24 horas e, quando o cliente responde, conversa normal.</Certo><Botao onClick={() => fim(erros)}>Próximo</Botao></>}
    </div>
  )
}

function EtapaTrocarModelo({ fim }: { fim: Fim }) {
  const [bolhas, setBolhas] = useState<Bolha[]>([
    { de: "cliente", texto: "Deixei a HT-08F aí para conserto. Me avisem quando ficar pronta." },
    { de: "sistema", texto: "Última mensagem do cliente: há 2 dias" },
  ])
  const [ok, setOk] = useState(false)
  const [erros, setErros] = useState(0)
  return (
    <div className="space-y-3">
      <h2 className="text-[18px] font-bold text-zinc-900">Trocar de modelo</h2>
      <p className="text-[13.5px] leading-relaxed text-zinc-600"><strong>Situação:</strong> a <strong>HT-08F</strong> do <strong>Carlos</strong> ficou pronta na assistência. Ele não escreve há 2 dias. Um colega já deixou um modelo escolhido, mas é o <strong>modelo errado</strong>.</p>
      {!ok && <Tarefa>clique em “← Escolher outro modelo”, troque para o modelo da assistência técnica e preencha: Campo 1 = Carlos, Campo 2 = HT-08F.</Tarefa>}
      <Conversa cliente="Carlos — Cooperativa Norte" bolhas={bolhas} />
      {!ok && (
        <SeletorModelo cliente="Carlos" modelos={MODELOS} inicial="retorno_combinado" aoErrar={() => setErros((n) => n + 1)}
          validar={(m, v) => {
            if (m.nome !== "retorno_assistencia") return "Esse não é o modelo da assistência técnica. Use “← Escolher outro modelo” e troque."
            if (norm(v[0] ?? "") !== "carlos") return "Campo 1: o nome do cliente, Carlos."
            if (!norm(v[1] ?? "").replace(/ /g, "").includes("ht08f")) return "Campo 2: o equipamento, HT-08F."
            return null
          }}
          aoEnviar={(t) => { setBolhas((b) => [...b, { de: "eu", texto: t }]); setOk(true) }} />
      )}
      {ok && <><Certo>Isso! Sempre confira se o modelo combina com o caso antes de enviar. Mensagem enviada não pode ser apagada.</Certo><Botao onClick={() => fim(erros)}>Próximo</Botao></>}
    </div>
  )
}

const CONTATOS_TX = [
  { nome: "Ana — Mercado Vitória", info: "conversou há 5 dias", pode: true },
  { nome: "Bruno — Lotérica Central", info: "conversou há 12 dias", pode: true },
  { nome: "Célia — Banco Sul", info: "pediu SAIR (não quer ofertas)", pode: false },
  { nome: "Diego — Posto Rota", info: "conversou há 2 dias", pode: true },
  { nome: "Elisa — Farmácia Bem", info: "nunca escreveu para a FRT", pode: false },
  { nome: "Fábio — Atacado Real", info: "conversou há 20 dias", pode: true },
]
function EtapaTransmissao({ fim }: { fim: Fim }) {
  const [fase, setFase] = useState<"montar" | "confirmar" | "aguardando" | "recusada" | "aguardando2" | "aprovada">("montar")
  const [nome, setNome] = useState("")
  const [modelo, setModelo] = useState("")
  const [v, setV] = useState<string[]>([])
  const [marcados, setMarcados] = useState<Set<number>>(new Set())
  const [erro, setErro] = useState("")
  const [erros, setErros] = useState(0)
  const m = modelo === MODELO_OFERTA.nome ? MODELO_OFERTA : MODELOS.find((x) => x.nome === modelo) ?? null
  const qtd = marcados.size
  const custo = qtd * PRECO_MARKETING
  const falhar = (t: string) => { setErro(t); setErros((n) => n + 1) }

  const conferir = () => {
    if (nome.trim().length < 5) return falhar("Dê um nome para a transmissão (ex.: Oferta S8000 dezembro).")
    if (!m) return falhar("Escolha o modelo da transmissão.")
    if (m.nome !== MODELO_OFERTA.nome) return falhar(`“${m.nome.replace(/_/g, " ")}” não é modelo de oferta. Para condição especial, escolha “oferta frt”.`)
    if ((v[0] ?? "").trim() !== "{nome}") return falhar("No Campo 1 escreva exatamente {nome} (com as chaves). O sistema troca pelo nome de cada cliente.")
    if (!norm(v[1] ?? "").includes("s8000")) return falhar("No Campo 2 escreva a condição especial da fragmentadora S8000 (ex.: 10% de desconto na S8000).")
    const errado = CONTATOS_TX.findIndex((c, i) => marcados.has(i) !== c.pode)
    if (errado >= 0) {
      const c = CONTATOS_TX[errado]
      return falhar(c.pode ? `${c.nome.split(" —")[0]} ${c.info}: pode receber. Marque.` : `${c.nome.split(" —")[0]} ${c.info}: NÃO pode receber. Desmarque.`)
    }
    setErro(""); setFase("confirmar")
  }
  const reenviar = () => {
    if (!/\bate\b/.test(norm(v[1] ?? ""))) return falhar("Inclua o prazo da oferta no Campo 2, usando “até” (ex.: 10% na S8000 até 20/12).")
    setErro(""); setFase("aguardando2")
    setTimeout(() => setFase("aprovada"), 2000)
  }

  return (
    <div className="space-y-3">
      <h2 className="text-[18px] font-bold text-zinc-900">Transmissão com aprovação</h2>
      <p className="text-[13.5px] leading-relaxed text-zinc-600"><strong>Situação:</strong> a FRT tem uma condição especial na <strong>fragmentadora S8000</strong>. Monte uma transmissão para os seus clientes. Ela vai para <strong>aprovação do administrador</strong>, que vê quantos recebem e o custo.</p>
      {fase === "montar" && <Tarefa>dê um nome, escolha o modelo de oferta, use {"{nome}"} no Campo 1, escreva a condição no Campo 2 e marque <strong>só quem pode receber</strong>.</Tarefa>}
      {(fase === "montar" || fase === "recusada") && (
        <div className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-4">
          <label className="block text-[12px] font-semibold text-zinc-700">Nome da transmissão
            <input value={nome} disabled={fase === "recusada"} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Oferta S8000 dezembro" className="mt-1 w-full rounded-xl border border-zinc-300 px-3 py-2 text-[13.5px] font-normal" />
          </label>
          <label className="block text-[12px] font-semibold text-zinc-700">Modelo aprovado pela Meta
            <select value={modelo} disabled={fase === "recusada"} onChange={(e) => { setModelo(e.target.value); setV([]) }} className="mt-1 w-full rounded-xl border border-zinc-300 px-3 py-2 text-[13.5px] font-normal">
              <option value="">Escolha um modelo…</option>
              {[...MODELOS, MODELO_OFERTA].map((x) => <option key={x.nome} value={x.nome}>{x.nome} ({x.categoria === "MARKETING" ? "oferta" : "utilidade"})</option>)}
            </select>
          </label>
          {m && (
            <>
              <p className="rounded-xl bg-emerald-50 px-3 py-2 text-[13px] text-zinc-800">{m.corpo}</p>
              {m.campos.map((rot, i) => (
                <input key={rot} value={v[i] ?? ""} onChange={(e) => setV((a) => { const n = [...a]; n[i] = e.target.value; return n })}
                  disabled={fase === "recusada" && i === 0}
                  placeholder={`Campo {{${i + 1}}} — ${rot}${i === 0 ? " (use {nome})" : ""}`} className={`w-full rounded-xl border px-3 py-2 text-[13.5px] ${fase === "recusada" && i === 1 ? "border-amber-400 bg-amber-50" : "border-zinc-300"}`} />
              ))}
              <p className="text-[11.5px] text-zinc-500">Prévia para a Ana: <em>{preencher(m.corpo, v.map((x) => x.replace(/\{nome\}/gi, "Ana")))}</em></p>
            </>
          )}
          {fase === "montar" && (
            <div>
              <p className="mb-1.5 text-[12px] font-semibold text-zinc-700">Destinatários</p>
              {CONTATOS_TX.map((c, i) => (
                <label key={c.nome} className="flex items-center gap-2 border-t border-zinc-100 py-1.5 text-[13px] text-zinc-800">
                  <input type="checkbox" checked={marcados.has(i)} onChange={() => setMarcados((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n })} className="h-4 w-4 accent-zinc-900" />
                  <span><strong>{c.nome}</strong> <span className="text-zinc-500">— {c.info}</span></span>
                </label>
              ))}
              <p className="mt-1 text-[11.5px] text-zinc-500">No sistema de verdade, quem pediu SAIR ou não conversou nos últimos 30 dias fica de fora sozinho. Aqui é para você saber o porquê.</p>
            </div>
          )}
          {fase === "montar" && <Botao onClick={conferir}>Enviar para aprovação</Botao>}
          {fase === "recusada" && <Botao onClick={reenviar}>Reenviar para aprovação</Botao>}
        </div>
      )}
      {fase === "recusada" && <Tarefa>o administrador recusou. Leia o motivo, ajuste o Campo 2 (marcado em amarelo) e reenvie.</Tarefa>}
      {fase === "confirmar" && (
        <div className="rounded-2xl border border-zinc-200 bg-white p-4">
          <p className="text-[15px] font-semibold text-zinc-900">Confirmar transmissão</p>
          <div className="mt-3 space-y-1.5 rounded-xl bg-zinc-50 p-3 text-[13px]">
            <div className="flex justify-between"><span className="text-zinc-500">Destinatários</span><strong>{qtd}</strong></div>
            <div className="flex justify-between"><span className="text-zinc-500">Custo previsto (oferta)</span><strong>{qtd} × US$ 0,0625 = {usd(custo)}</strong></div>
          </div>
          <p className="mt-2 text-[12px] text-zinc-500">Vai para aprovação do administrador antes de enviar.</p>
          <div className="mt-3 flex gap-2"><Botao onClick={() => setFase("montar")}>Voltar</Botao><Botao cor="verde" onClick={() => { setFase("aguardando"); setTimeout(() => setFase("recusada"), 2000) }}>Enviar para aprovação</Botao></div>
        </div>
      )}
      {fase !== "montar" && fase !== "confirmar" && (
        <div className="rounded-xl border border-zinc-100 bg-zinc-50 px-4 py-3">
          <div className="flex items-center justify-between"><span className="text-[13px] font-medium text-zinc-800">{nome}</span>
            <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${fase === "aprovada" ? "bg-blue-50 text-blue-700 ring-blue-200" : fase === "recusada" ? "bg-red-50 text-red-600 ring-red-200" : "bg-violet-50 text-violet-700 ring-violet-200"}`}>
              {fase === "aprovada" ? "Aprovada — enviando" : fase === "recusada" ? "Recusada" : "Aguardando aprovação"}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-zinc-500">Custo previsto {usd(custo)} · {qtd} destinatários</p>
          {fase === "recusada" && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-[12px] text-red-700">Motivo da recusa: faltou dizer até quando vale a condição.</p>}
        </div>
      )}
      {erro && <Erro>{erro}</Erro>}
      {fase === "aprovada" && <><Certo>Pronto! Aprovada, a transmissão sai sozinha, devagar, para proteger o número.</Certo><Botao onClick={() => fim(erros)}>Próximo</Botao></>}
    </div>
  )
}

function EtapaProva({ fim, aoResponder }: { fim: Fim; aoResponder: (r: number[]) => void }) {
  const [i, setI] = useState(0)
  const [escolha, setEscolha] = useState<number | null>(null)
  const [certas, setCertas] = useState<number[]>([])
  const [erros, setErros] = useState(0)
  const [errouAgora, setErrouAgora] = useState(false)
  const q = QUIZ[i]
  const acertou = escolha === q.certa
  return (
    <div className="space-y-4">
      <h2 className="text-[18px] font-bold text-zinc-900">Prova rápida — pergunta {i + 1} de {QUIZ.length}</h2>
      <p className="text-[15px] font-medium text-zinc-800">{q.pergunta}</p>
      <div className="space-y-2">
        {q.opcoes.map((o, k) => (
          <button key={o} type="button" disabled={acertou} onClick={() => { setEscolha(k); if (k !== q.certa) { setErros((n) => n + 1); setErrouAgora(true) } }}
            className={`block w-full rounded-xl border px-4 py-3 text-left text-[13.5px] ${escolha === k ? (k === q.certa ? "border-emerald-400 bg-emerald-50" : "border-red-300 bg-red-50") : "border-zinc-200 hover:bg-zinc-50"}`}>{o}</button>
        ))}
      </div>
      {escolha !== null && (acertou ? <Certo>{q.explicacao}</Certo> : <Erro>Não é essa. {errouAgora ? "Pense na regra e tente outra opção." : ""}</Erro>)}
      {acertou && (
        <Botao onClick={() => {
          const n = [...certas, q.certa]
          if (i + 1 < QUIZ.length) { setCertas(n); setI(i + 1); setEscolha(null); setErrouAgora(false) } else { aoResponder(n); fim(erros) }
        }}>{i + 1 < QUIZ.length ? "Próxima pergunta" : "Ir para a conclusão"}</Botao>
      )}
    </div>
  )
}

function EtapaConclusao({ respostas, errosTotais, aoConcluir }: { respostas: number[]; errosTotais: number; aoConcluir: (concluidoEm: string) => void }) {
  const [frase, setFrase] = useState("")
  const [marcou, setMarcou] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState("")
  const fraseOk = norm(frase) === norm(FRASE_FINAL)
  const concluir = async () => {
    setEnviando(true); setErro("")
    try {
      const r = await fetch("/api/treinamento", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ respostas, frase, erros: errosTotais }) })
      const d = await r.json().catch(() => ({})) as { error?: string; registro?: { concluidoEm: string } }
      if (!r.ok) { setErro(d.error ?? "Não consegui registrar. Tente de novo."); return }
      aoConcluir(d.registro?.concluidoEm ?? new Date().toISOString())
    } catch {
      setErro("Sem conexão. Tente de novo.")
    } finally {
      setEnviando(false)
    }
  }
  return (
    <div className="space-y-4">
      <h2 className="text-[18px] font-bold text-zinc-900">Última etapa 🎉</h2>
      <p className="text-[14px] text-zinc-600">Você praticou tudo: regra das 24 horas, escolher e trocar modelo, preencher campos e montar transmissão com aprovação.</p>
      <Tarefa>digite a frase abaixo, igual, e marque que concluiu.</Tarefa>
      <p className="rounded-xl bg-zinc-100 px-4 py-3 text-center text-[14px] font-semibold text-zinc-800">“{FRASE_FINAL}”</p>
      <input value={frase} onChange={(e) => setFrase(e.target.value)} onPaste={(e) => e.preventDefault()} placeholder="Digite a frase aqui" className={`w-full rounded-xl border px-4 py-3 text-[14px] ${frase && !fraseOk ? "border-amber-400" : fraseOk ? "border-emerald-400" : "border-zinc-300"}`} />
      <label className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-[13.5px] text-zinc-800">
        <input type="checkbox" checked={marcou} onChange={(e) => setMarcou(e.target.checked)} className="mt-0.5 h-4 w-4 accent-emerald-600" />
        Concluí o treinamento e sei onde rever: Manual → WhatsApp oficial (Meta).
      </label>
      {erro && <Erro>{erro}</Erro>}
      <Botao cor="verde" onClick={() => void concluir()} disabled={!fraseOk || !marcou || enviando}>{enviando ? "Registrando…" : "✅ Concluir treinamento"}</Botao>
    </div>
  )
}

// ─── Janela principal ────────────────────────────────────────────────────────
export default function TreinamentoMeta() {
  const [aberto, setAberto] = useState(false)
  const [obrigatorio, setObrigatorio] = useState(false)
  const [nome, setNome] = useState("")
  const [etapa, setEtapa] = useState(0)
  const [erros, setErros] = useState(0)
  const [respostas, setRespostas] = useState<number[]>([])
  const [concluido, setConcluido] = useState(false)
  const [concluidoEm, setConcluidoEm] = useState("")

  const verificar = useCallback(async () => {
    // Espera a apresentação de novidades fechar (as duas são obrigatórias).
    if (document.getElementById("novidades-titulo")) return false
    const r = await fetch("/api/treinamento", { cache: "no-store" }).catch(() => null)
    const d = r?.ok ? (await r.json() as { nome: string; obrigatorio: boolean }) : null
    if (!d) return false
    setNome(d.nome)
    if (d.obrigatorio) {
      let salvo = 0
      try { salvo = Math.min(Number(sessionStorage.getItem(CHAVE_ETAPA)) || 0, 5) } catch { /* ok */ }
      setEtapa(salvo); setObrigatorio(true); setAberto(true)
      return true
    }
    return true
  }, [])

  useEffect(() => {
    let vivo = true
    const tentar = async () => { if (vivo && !(await verificar())) setTimeout(() => void tentar(), 3000) }
    const t = setTimeout(() => void tentar(), 1500)
    const abrir = () => { setEtapa(0); setErros(0); setRespostas([]); setConcluido(false); setObrigatorio(false); setAberto(true) }
    window.addEventListener(EVENTO_ABRIR_TREINAMENTO, abrir)
    return () => { vivo = false; clearTimeout(t); window.removeEventListener(EVENTO_ABRIR_TREINAMENTO, abrir) }
  }, [verificar])

  const avancar: Fim = (e) => {
    setErros((n) => n + e)
    setEtapa((n) => {
      const prox = n + 1
      // Guarda o progresso até a transmissão (a prova sempre recomeça).
      try { sessionStorage.setItem(CHAVE_ETAPA, String(Math.min(prox, 5))) } catch { /* ok */ }
      return prox
    })
  }

  if (!aberto) return null
  return (
    <div className="fixed inset-0 z-[105] flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Treinamento do WhatsApp oficial">
      <div className="flex h-[100dvh] w-full max-w-2xl flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[94vh] sm:rounded-2xl">
        <div className="border-b border-zinc-100 px-5 py-3">
          <div className="flex items-center justify-between">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-emerald-700">🎓 Treinamento — WhatsApp oficial {obrigatorio ? "· obrigatório" : "· prévia"}</p>
            {!obrigatorio && <button type="button" onClick={() => setAberto(false)} aria-label="Fechar" className="rounded-lg px-2 py-1 text-zinc-500 hover:bg-zinc-100">✕</button>}
          </div>
          <div className="mt-2 flex gap-1">
            {ETAPAS.map((t, i) => <div key={t} title={t} className={`h-1.5 flex-1 rounded-full ${i < etapa || concluido ? "bg-emerald-500" : i === etapa ? "bg-sky-400" : "bg-zinc-200"}`} />)}
          </div>
          <p className="mt-1 text-[11.5px] text-zinc-500">Etapa {Math.min(etapa + 1, ETAPAS.length)} de {ETAPAS.length}: {ETAPAS[Math.min(etapa, ETAPAS.length - 1)]}</p>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-5">
          {concluido ? (
            <div className="space-y-4 text-center">
              <h2 className="text-[20px] font-bold text-zinc-900">🏆 Treinamento concluído!</h2>
              <p className="text-[14px] text-zinc-600">Parabéns, {nome.split(" ")[0]}! O MAX tem um certificado para você. Agora é com você: responda rápido, use modelo depois de 24 horas e cuide da qualidade do número da FRT.</p>
              <Certificado nome={nome} data={concluidoEm || new Date().toISOString()} />
              <div className="flex flex-wrap justify-center gap-2">
                <button type="button" onClick={() => imprimirCertificado(nome, concluidoEm || new Date().toISOString())} className="rounded-xl border border-zinc-300 px-5 py-2.5 text-[14px] font-semibold text-zinc-700 hover:bg-zinc-50">🖨️ Imprimir / salvar PDF</button>
                <Botao cor="verde" onClick={() => setAberto(false)}>Ir para o sistema</Botao>
              </div>
            </div>
          ) : (
            <>
              {etapa === 0 && <EtapaBoasVindas nome={nome || "equipe"} fim={avancar} />}
              {etapa === 1 && <EtapaPorQue fim={avancar} />}
              {etapa === 2 && <Etapa24h fim={avancar} />}
              {etapa === 3 && <EtapaEscolherModelo fim={avancar} />}
              {etapa === 4 && <EtapaTrocarModelo fim={avancar} />}
              {etapa === 5 && <EtapaTransmissao fim={avancar} />}
              {etapa === 6 && <EtapaProva fim={avancar} aoResponder={setRespostas} />}
              {etapa === 7 && (
                <EtapaConclusao respostas={respostas} errosTotais={erros} aoConcluir={(em) => {
                  try { sessionStorage.removeItem(CHAVE_ETAPA) } catch { /* ok */ }
                  setConcluidoEm(em)
                  setConcluido(true)
                }} />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
