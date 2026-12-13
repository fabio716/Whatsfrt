"use client"

import { useEffect, useState } from "react"
import Mascote from "@/components/ui/Mascote"

// ═══════════════════════════════════════════════════════════════════════════
// Aviso de novidades — aparece UMA vez por pessoa (por navegador) a cada
// versão nova, e pode ser reaberto pelo botão "Novidades" no menu.
//
// Pra anunciar uma leva nova: troque VERSAO_NOVIDADES e o conteúdo de PASSOS.
// Quem já tinha visto a versão anterior vê de novo automaticamente.
//
// LEITURA OBRIGATÓRIA (pedido da FRT, 31/10/2026): quando abre sozinho (versão
// nova), não dá pra fechar nem pular — sem X, sem Esc, sem clicar fora. Cada
// tela libera o "Próximo" só depois de alguns segundos, e no fim a pessoa
// marca "Li e entendi" pra liberar o sistema. Aberto pelo menu (releitura),
// fecha normalmente.
// As imagens ficam em public/novidades/ (capturas reais das telas, com dados
// de exemplo — nunca use print com cliente de verdade).
// ═══════════════════════════════════════════════════════════════════════════

export const VERSAO_NOVIDADES = "2026-12-whatsapp-oficial"
const CHAVE = "whatsfrt.novidades.visto"
export const EVENTO_ABRIR_NOVIDADES = "whatsfrt:abrir-novidades"

interface Passo {
  titulo: string
  texto: string
  imagem?: { src: string; alt: string }
  itens?: { icone: string; texto: string }[]
  // Desenho de exemplo (dados fictícios) de como a janela aparece na tela.
  exemplo?: "tarefa" | "antesAgora"
}

// Apresentação da mudança para a API oficial do WhatsApp (Meta). Só abre
// sozinha quando a API oficial está ativa no servidor (ver useEffect abaixo).
const PASSOS: Passo[] = [
  {
    titulo: "📢 O WhatsApp da FRT agora é oficial",
    texto:
      "Até agora o WhatsFRT se ligava ao WhatsApp por um modo antigo, pelo QR Code, que não é autorizado pela Meta (a dona do WhatsApp). " +
      "Por causa disso o nosso número foi restringido várias vezes, e a equipe ficou sem conseguir atender os clientes. " +
      "Decidimos sair de vez desse modo: a partir de agora a FRT usa a API oficial do WhatsApp, a mesma usada por bancos e grandes empresas.",
    itens: [
      { icone: "🛡️", texto: "Conexão estável e autorizada: acabou o risco de bloqueio por usar ferramenta não oficial." },
      { icone: "🏢", texto: "O cliente vê a conversa com o nome da FRT Automação." },
      { icone: "⭐", texto: "O que conta agora é a QUALIDADE: se clientes denunciarem ou bloquearem o número, a Meta limita os nossos envios. Por isso as regras das próximas telas." },
    ],
  },
  {
    titulo: "🔄 Como era e como é agora",
    texto: "Veja o que muda no seu dia a dia:",
    exemplo: "antesAgora",
  },
  {
    titulo: "⏰ A regra das 24 horas",
    texto: "Na API oficial, tudo depende de quando o cliente escreveu pela última vez.",
    itens: [
      { icone: "✅", texto: "Cliente escreveu nas últimas 24 horas: conversa livre. Texto, foto, PDF, áudio, tudo normal, e sem custo." },
      { icone: "🔒", texto: "Passou de 24 horas sem o cliente escrever: o texto normal não sai. Só dá para chamar com um MODELO aprovado pela Meta." },
      { icone: "🔁", texto: "Quando o cliente responde o modelo, a conversa volta a ser livre por mais 24 horas." },
      { icone: "💡", texto: "Dica de ouro: responda rápido e resolva dentro das 24 horas. É grátis e o cliente prefere." },
    ],
  },
  {
    titulo: "💬 Chamar o cliente depois de 24 horas",
    texto: "Na conversa do cliente aparece o botão “Modelo”, em destaque quando já passou de 24 horas:",
    itens: [
      { icone: "1️⃣", texto: "Clique em “Modelo” e escolha o que combina com o caso: retorno, orçamento pronto, proposta do site ou assistência." },
      { icone: "2️⃣", texto: "Preencha os campos (nome do cliente, seu nome, o produto…) e confira o texto montado." },
      { icone: "3️⃣", texto: "Clique em “Enviar”. Cada modelo tem um custo pequeno para a FRT, então use só quando precisar." },
      { icone: "✏️", texto: "Mensagem enviada não pode mais ser editada nem apagada. Confira antes de enviar." },
    ],
  },
  {
    titulo: "📣 Transmissão agora tem aprovação",
    texto: "Mandar a mesma mensagem para vários clientes continua no menu “Transmissão”, mas agora passa pelo administrador:",
    itens: [
      { icone: "📝", texto: "Você escolhe o modelo aprovado, preenche os campos ({nome} vira o nome de cada cliente) e escolhe quem recebe." },
      { icone: "💲", texto: "Antes de confirmar, o sistema mostra quantos clientes recebem e o custo previsto." },
      { icone: "👍", texto: "Ela fica “Aguardando aprovação”. Aprovada, sai sozinha. Recusada, aparece o motivo para você ajustar." },
    ],
  },
  {
    titulo: "🚫 O que continua proibido",
    texto: "Estas regras protegem o número da FRT. O sistema bloqueia sozinho quando alguém passa do limite:",
    itens: [
      { icone: "🙅", texto: "Nunca iniciar conversa com quem nunca escreveu para a FRT (a única exceção é quem pediu proposta pelo site)." },
      { icone: "🖼️", texto: "A mesma arte vai para no máximo 5 clientes diferentes a cada 6 horas, e até 20 imagens ou arquivos por hora." },
      { icone: "🛑", texto: "Cliente que pediu SAIR não recebe oferta nem transmissão." },
      { icone: "📖", texto: "O passo a passo completo fica em Manual → “WhatsApp oficial (Meta)”." },
    ],
  },
]

// Quadro "como era × como é agora" (mudança para a API oficial).
const ANTES_AGORA: [string, string][] = [
  ["Ligação pelo QR Code, em modo não autorizado pela Meta", "API oficial do WhatsApp, autorizada pela Meta"],
  ["O número caía e era restringido, e a equipe ficava sem atender", "Conexão estável, sem bloqueio por ferramenta não oficial"],
  ["O número também funcionava no aplicativo do celular", "Atendimento só pelo WhatsFRT"],
  ["Dava para chamar qualquer cliente a qualquer hora", "Depois de 24 h sem o cliente escrever, só com modelo aprovado"],
  ["Transmissão saía na hora", "Transmissão vai para aprovação, com custo previsto"],
  ["Nenhum custo por mensagem", "Responder em até 24 h é grátis; modelos têm custo pequeno"],
  ["Dava para editar ou apagar mensagem enviada", "Mensagem enviada não muda mais: confira antes"],
]
function ExemploAntesAgora() {
  return (
    <div className="mt-4 overflow-hidden rounded-2xl border border-zinc-200">
      <div className="grid grid-cols-2 bg-zinc-900 text-[12px] font-semibold uppercase tracking-wide text-white">
        <p className="px-3 py-2">❌ Como era</p>
        <p className="border-l border-zinc-700 px-3 py-2">✅ Como é agora</p>
      </div>
      {ANTES_AGORA.map(([antes, agora]) => (
        <div key={antes} className="grid grid-cols-2 border-t border-zinc-100 text-[12.5px] leading-snug">
          <p className="bg-red-50/60 px-3 py-2 text-zinc-600">{antes}</p>
          <p className="border-l border-zinc-100 bg-emerald-50/60 px-3 py-2 font-medium text-zinc-800">{agora}</p>
        </div>
      ))}
    </div>
  )
}

// Exemplo (dados fictícios) da janela que aparece quando chega uma tarefa.
function ExemploTarefa() {
  return (
    <div className="mt-4 rounded-2xl border border-zinc-200 bg-zinc-100 p-3" aria-label="Exemplo da janela de tarefa">
      <p className="mb-2 text-center text-[11px] font-semibold uppercase tracking-wide text-zinc-400">Exemplo de como aparece na sua tela</p>
      <div className="mx-auto max-w-sm rounded-2xl bg-white p-4 shadow-xl">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">📝 Nova tarefa de Fábio</p>
        <p className="mt-1 text-[15px] font-bold text-zinc-800">Enviar proposta para o cliente Exemplo Ltda</p>
        <div className="mt-3 rounded-xl border-2 border-amber-300 bg-amber-50 p-2.5">
          <p className="text-[11px] font-semibold text-amber-800">⏰ PRAZO PARA RESOLVER</p>
          <p className="text-[16px] font-bold text-amber-900">sex., 27/11, 15:30</p>
          <p className="text-[12px] text-amber-800">daqui a 2 h 10 min</p>
        </div>
        <div className="mt-3 space-y-1.5">
          <div className="rounded-lg bg-emerald-600 py-2 text-center text-[13px] font-semibold text-white">✅ Aceito o prazo</div>
          <div className="rounded-lg border border-zinc-300 py-2 text-center text-[12px] font-medium text-zinc-700">Não consigo nesse prazo — propor outro</div>
        </div>
      </div>
    </div>
  )
}

// Segundos mínimos em cada tela antes de liberar o "Próximo" (leitura
// obrigatória). Texto maior pede mais tempo.
function segundosDoPasso(p: Passo): number {
  if (p.exemplo === "antesAgora") return 20 // quadro comparativo: mais tempo de leitura
  const palavras = `${p.texto} ${(p.itens ?? []).map((i) => i.texto).join(" ")}`.split(/\s+/).length
  return Math.min(15, Math.max(6, Math.round(palavras / 6)))
}

// Sem localStorage (modo privado): guarda na memória da aba, pra não pedir
// de novo a cada troca de tela — mas pede de novo se abrir outra aba.
let vistoNaMemoria = false

function jaViu(): boolean {
  if (vistoNaMemoria) return true
  try {
    return localStorage.getItem(CHAVE) === VERSAO_NOVIDADES
  } catch {
    return false
  }
}

function marcarVisto(): void {
  vistoNaMemoria = true
  try { localStorage.setItem(CHAVE, VERSAO_NOVIDADES) } catch { /* ok */ }
}

// Conteúdo de um passo (usado aqui e na lição do treinamento).
function ConteudoPasso({ p, idTitulo }: { p: Passo; idTitulo?: string }) {
  return (
    <>
      <h2 id={idTitulo} className="text-[17px] font-semibold text-zinc-900">{p.titulo}</h2>
      <p className="mt-1.5 text-[13.5px] leading-relaxed text-zinc-600">{p.texto}</p>
      {p.exemplo === "tarefa" && <ExemploTarefa />}
      {p.exemplo === "antesAgora" && <ExemploAntesAgora />}
      {p.imagem && (
        <div className="mt-4 max-h-[46vh] overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50">
          {/* eslint-disable-next-line @next/next/no-img-element -- imagem estática pequena, sem ganho com next/image */}
          <img src={p.imagem.src} alt={p.imagem.alt} className="w-full object-cover object-top" />
        </div>
      )}
      {p.itens && (
        <ul className="mt-4 space-y-3">
          {p.itens.map((it) => (
            <li key={it.texto} className="flex gap-3 rounded-xl bg-zinc-50 px-3.5 py-3">
              <span className="text-[18px] leading-none">{it.icone}</span>
              <span className="text-[13px] leading-relaxed text-zinc-700">{it.texto}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

// LIÇÃO dentro do treinamento obrigatório: os mesmos passos desta
// apresentação, um por vez, com tempo mínimo de leitura e sem pular.
// No fim marca a apresentação como vista (não abre de novo sozinha).
export function LicaoNovidades({ aoTerminar }: { aoTerminar: () => void }) {
  const [passo, setPasso] = useState(0)
  const [liberaEm, setLiberaEm] = useState(() => Date.now() + segundosDoPasso(PASSOS[0]) * 1000)
  const [agora, setAgora] = useState(() => Date.now())
  const [confirmou, setConfirmou] = useState(false)
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 500)
    return () => clearInterval(t)
  }, [])
  const espera = Math.max(0, Math.ceil((liberaEm - agora) / 1000))
  const ultimo = passo === PASSOS.length - 1
  const avancar = () => {
    if (espera > 0) return
    if (ultimo) { if (confirmou) { marcarVisto(); aoTerminar() } return }
    const t = Date.now()
    setPasso(passo + 1); setLiberaEm(t + segundosDoPasso(PASSOS[passo + 1]) * 1000); setAgora(t)
  }
  return (
    <div className="space-y-4">
      <p className="text-[11.5px] font-semibold uppercase tracking-wide text-sky-700">📖 Lição — o que mudou · {passo + 1} de {PASSOS.length}</p>
      <div><ConteudoPasso p={PASSOS[passo]} /></div>
      {ultimo && (
        <label className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 ${espera > 0 ? "cursor-not-allowed border-zinc-200 bg-zinc-50 opacity-60" : "cursor-pointer border-emerald-200 bg-emerald-50"}`}>
          <input type="checkbox" checked={confirmou} disabled={espera > 0} onChange={(e) => setConfirmou(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600" />
          <span className="text-[13px] font-medium leading-relaxed text-zinc-800">Li e entendi todas as mudanças. Agora vou para os testes práticos.</span>
        </label>
      )}
      <div className="flex items-center justify-between gap-3">
        <div className="flex gap-1.5">
          {PASSOS.map((x, i) => <span key={x.titulo} className={`h-2 rounded-full ${i === passo ? "w-5 bg-zinc-900" : i < passo ? "w-2 bg-zinc-400" : "w-2 bg-zinc-200"}`} />)}
        </div>
        <button type="button" onClick={avancar} disabled={espera > 0 || (ultimo && !confirmou)} className="min-w-[7.5rem] rounded-xl bg-zinc-900 px-4 py-2.5 text-[14px] font-semibold text-white hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-40">
          {espera > 0 ? `Leia… ${espera}s` : ultimo ? "Ir para os testes práticos" : "Próximo"}
        </button>
      </div>
    </div>
  )
}

export default function Novidades() {
  const [aberto, setAberto] = useState(false)
  const [passo, setPasso] = useState(0)
  // true = abriu sozinho por ser versão nova: leitura obrigatória.
  const [obrigatorio, setObrigatorio] = useState(false)
  // Passo mais adiantado já aberto (não dá pra pular além dele).
  const [alcancado, setAlcancado] = useState(0)
  // Quando o passo mais adiantado libera o "Próximo" (timestamp).
  const [liberaEm, setLiberaEm] = useState(0)
  const [agora, setAgora] = useState(0)
  const [confirmou, setConfirmou] = useState(false)

  // Segundos que faltam no passo atual (só o passo novo tem espera).
  const espera = obrigatorio && passo === alcancado ? Math.max(0, Math.ceil((liberaEm - agora) / 1000)) : 0

  const irPara = (i: number) => {
    if (i < 0 || i >= PASSOS.length) return
    if (obrigatorio && i > alcancado) {
      // Só avança um passo por vez, e só depois do tempo de leitura.
      if (i !== alcancado + 1 || espera > 0) return
      const t = Date.now()
      setAlcancado(i)
      setLiberaEm(t + segundosDoPasso(PASSOS[i]) * 1000)
      setAgora(t)
    }
    setPasso(i)
  }

  const fechar = () => {
    if (obrigatorio && (passo < PASSOS.length - 1 || espera > 0 || !confirmou)) return
    marcarVisto()
    setAberto(false)
    setObrigatorio(false)
  }

  // Relógio da contagem (só na leitura obrigatória).
  useEffect(() => {
    if (!aberto || !obrigatorio) return
    const t = setInterval(() => setAgora(Date.now()), 500)
    return () => clearInterval(t)
  }, [aberto, obrigatorio])

  useEffect(() => {
    // Pequena espera pra não aparecer por cima da tela ainda carregando.
    const t = setTimeout(async () => {
      if (jaViu()) return
      // Esta leva fala da API oficial: só obriga a leitura quando ela já está ativa.
      const ativa = await fetch("/api/modelos", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { ativo?: boolean } | null) => Boolean(d?.ativo))
        .catch(() => false)
      // Treinamento obrigatório pendente? A lição já está dentro dele.
      const treino = ativa ? await fetch("/api/treinamento", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { obrigatorio?: boolean } | null) => Boolean(d?.obrigatorio))
        .catch(() => false) : false
      if (ativa && !treino && !jaViu()) {
        const inicio = Date.now()
        setPasso(0); setAlcancado(0); setConfirmou(false)
        setLiberaEm(inicio + segundosDoPasso(PASSOS[0]) * 1000)
        setAgora(inicio)
        setObrigatorio(true)
        setAberto(true)
      }
    }, 800)
    const abrir = () => { setPasso(0); setAberto(true) }
    window.addEventListener(EVENTO_ABRIR_NOVIDADES, abrir)
    return () => { clearTimeout(t); window.removeEventListener(EVENTO_ABRIR_NOVIDADES, abrir) }
  }, [])

  // Setas do teclado: mesmas regras dos botões (não pula a leitura).
  // Sem lista de dependências: re-registra a cada render com o passo atual.
  useEffect(() => {
    if (!aberto) return
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !obrigatorio) { marcarVisto(); setAberto(false) }
      if (e.key === "ArrowRight") irPara(passo + 1)
      if (e.key === "ArrowLeft") irPara(passo - 1)
    }
    window.addEventListener("keydown", tecla)
    return () => window.removeEventListener("keydown", tecla)
  })

  if (!aberto) return null
  const p = PASSOS[passo]
  const ultimo = passo === PASSOS.length - 1
  const aguardando = espera > 0
  const podeAvancar = !aguardando && (!ultimo || !obrigatorio || confirmou)

  return (
    <div className={`fixed inset-0 z-[100] flex items-end justify-center p-0 backdrop-blur-sm sm:items-center sm:p-4 ${obrigatorio ? "bg-black/70" : "bg-black/40"}`} role="dialog" aria-modal="true" aria-labelledby="novidades-titulo">
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3">
          <span className="flex items-center gap-2">
            <Mascote className="h-8 w-8 rounded-lg" />
          <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
            Novidades no WhatsFRT{obrigatorio ? ` · leitura obrigatória · ${passo + 1} de ${PASSOS.length}` : ""}
          </p>
          </span>
          {!obrigatorio && (
            <button type="button" onClick={fechar} aria-label="Fechar" className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700">
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <ConteudoPasso p={p} idTitulo="novidades-titulo" />
          {obrigatorio && ultimo && (
            <label className={`mt-4 flex items-start gap-2.5 rounded-xl border px-3.5 py-3 ${aguardando ? "cursor-not-allowed border-zinc-200 bg-zinc-50 opacity-60" : "cursor-pointer border-emerald-200 bg-emerald-50"}`}>
              <input
                type="checkbox"
                checked={confirmou}
                disabled={aguardando}
                onChange={(e) => setConfirmou(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600"
              />
              <span className="text-[13px] font-medium leading-relaxed text-zinc-800">
                Li e entendi todas as mudanças.
              </span>
            </label>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-zinc-100 px-5 py-3">
          <div className="flex gap-1.5" aria-label={`Passo ${passo + 1} de ${PASSOS.length}`}>
            {PASSOS.map((x, i) => {
              const bloqueado = obrigatorio && i > alcancado
              return (
                <button
                  key={x.titulo}
                  type="button"
                  onClick={() => irPara(i)}
                  disabled={bloqueado}
                  aria-label={`Ir para o passo ${i + 1}`}
                  className={`h-2 rounded-full transition-all ${i === passo ? "w-5 bg-zinc-900" : bloqueado ? "w-2 cursor-not-allowed bg-zinc-200" : "w-2 bg-zinc-300 hover:bg-zinc-400"}`}
                />
              )
            })}
          </div>
          <div className="flex gap-2">
            {passo > 0 && (
              <button type="button" onClick={() => irPara(passo - 1)} className="rounded-lg px-3.5 py-2 text-[13px] font-medium text-zinc-600 hover:bg-zinc-100">
                Voltar
              </button>
            )}
            <button
              type="button"
              onClick={() => { if (!podeAvancar) return; if (ultimo) fechar(); else irPara(passo + 1) }}
              disabled={!podeAvancar}
              className="min-w-[7.5rem] rounded-lg bg-zinc-900 px-4 py-2 text-[13px] font-semibold text-white hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {aguardando
                ? `Leia… ${espera}s`
                : ultimo
                  ? (obrigatorio ? "Começar a usar" : "Entendi")
                  : "Próximo"}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
