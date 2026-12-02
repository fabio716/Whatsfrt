"use client"

import { useEffect, useRef, useState } from "react"

// ─── MAX, o assistente virtual da FRT ────────────────────────────────────────
// O personagem oficial (design Premium V3), mostrado com as artes do pacote do
// MAX que ficam em /public/max. Não há desenho em código: cada humor usa uma
// das 12 expressões oficiais.
//  • humor: escolhe a expressão;
//  • fundo={false}: personagem solto (mascote que anda pela tela), com a versão
//    animada nas expressões de aceno, joinha, comemoração e pedido;
//  • fundo (padrão): quadro escuro atrás, para o ícone ter contraste em tela clara;
//  • passar o mouse alegra; clicar faz comemorar (reage).

export type Humor = "normal" | "feliz" | "pensando" | "comemorando" | "dormindo" | "surpreso" | "preocupado" | "pedindo"

const ARTE: Record<Humor, string> = {
  normal: "01-aceno.webp",
  feliz: "04-joinha-piscando.webp",
  pensando: "07-pensando.webp",
  comemorando: "03-comemoracao.webp",
  dormindo: "10-de-plantao.webp",
  surpreso: "07-pensando.webp",
  preocupado: "09-desculpas.webp",
  pedindo: "05-ajuda-com-a-meta.webp",
}
// Expressões que têm movimento quando o personagem está solto na tela.
const COM_MOVIMENTO: Humor[] = ["normal", "feliz", "comemorando", "pedindo"]

export default function Mascote({
  className = "h-12 w-12",
  title = "",
  animado = true,
  humor = "normal",
  fundo = true,
  reage = true,
}: Readonly<{
  className?: string
  title?: string
  animado?: boolean
  humor?: Humor
  fundo?: boolean
  // Aceitos por compatibilidade com quem já usava o mascote antigo (sem efeito no MAX).
  correndo?: boolean
  olhar?: boolean
  reage?: boolean
  direcao?: "esq" | "dir" | null
}>) {
  const [reacao, setReacao] = useState<Humor | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  const atual: Humor = reacao ?? humor
  const movimento = animado && !fundo && COM_MOVIMENTO.includes(atual)
  const alegrar = () => { if (reage && !timer.current) setReacao("feliz") }
  const acalmar = () => { if (reage && !timer.current) setReacao(null) }
  const comemorar = () => {
    if (!reage) return
    if (timer.current) clearTimeout(timer.current)
    setReacao("comemorando")
    timer.current = setTimeout(() => { timer.current = null; setReacao(null) }, 1600)
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/max/${movimento ? "animated" : "static"}/${ARTE[atual]}`}
      alt={title}
      aria-hidden={title ? undefined : true}
      title={title || undefined}
      draggable={false}
      onPointerEnter={alegrar}
      onPointerLeave={acalmar}
      onClick={comemorar}
      className={`${className} shrink-0 select-none object-contain ${fundo ? "bg-[#17313f]" : ""} ${reage ? "cursor-pointer" : ""}`}
    />
  )
}
