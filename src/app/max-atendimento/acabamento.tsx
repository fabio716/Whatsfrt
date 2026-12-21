// Peças de acabamento da apresentação do MAX (pacote de correções P1–P3).

// ─── Legenda em trechos (P1-2) ────────────────────────────────────────────────
// Divide a legenda em trechos de até `limite` letras, cortando de preferência no fim
// da frase ou na vírgula, e devolve [início, fim] do trecho que contém a palavra atual.
export function trechoLegenda(palavras: string[], ditas: number, limite = 104): [number, number] {
  const trechos: [number, number][] = []
  let ini = 0
  while (ini < palavras.length) {
    let letras = 0, fim = ini, frase = 0, virgula = 0
    while (fim < palavras.length && letras + palavras[fim].length + 1 <= limite) {
      letras += palavras[fim].length + 1
      fim++
      if (/[.!?]$/.test(palavras[fim - 1]) && letras >= 28) frase = fim
      else if (/[,:;]$/.test(palavras[fim - 1]) && letras >= 45) virgula = fim
    }
    if (fim === ini) fim = ini + 1 // palavra maior que o limite: vai sozinha
    if (fim < palavras.length) fim = frase || virgula || fim
    trechos.push([ini, fim])
    ini = fim
  }
  return trechos.find((t) => ditas <= t[1]) ?? trechos[trechos.length - 1] ?? [0, 0]
}

// Quantas palavras já foram ditas, pela posição das letras (a mesma conta que troca
// os cartões de recursos, então legenda e cartão andam juntos). P2-8.
export function palavrasDitas(texto: string, fracao: number): number {
  if (fracao >= 1) return texto.split(" ").length
  return texto.slice(0, Math.floor(fracao * texto.length) + 1).split(" ").length
}

// ─── Janela acessível (P2-9) ─────────────────────────────────────────────────
// Foco dentro ao abrir, Tab preso dentro, Esc fecha (pergunta se já preencheu algo)
// e, ao fechar, o foco volta ao botão de origem. Devolve a limpeza para o useEffect.
export function janelaAcessivel(janela: HTMLElement | null, fechar: () => void): () => void {
  const origem = document.activeElement as HTMLElement | null
  janela?.focus({ preventScroll: true })
  const tecla = (ev: KeyboardEvent) => {
    if (!janela) return
    if (ev.key === "Escape") {
      ev.preventDefault()
      const preenchido = [...janela.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input:not([type=checkbox]),select")].some((x) => x.value.trim())
      if (!preenchido || window.confirm("Fechar e perder o que você preencheu?")) fechar()
    } else if (ev.key === "Tab") {
      const itens = [...janela.querySelectorAll<HTMLElement>("button,input,select,a[href]")].filter((x) => !(x as HTMLButtonElement).disabled && x.tabIndex >= 0 && x.offsetParent !== null)
      if (!itens.length) return
      const um = itens[0], ultimo = itens[itens.length - 1], foco = document.activeElement
      if (ev.shiftKey && (foco === um || foco === janela)) { ev.preventDefault(); ultimo.focus() }
      else if (!ev.shiftKey && foco === ultimo) { ev.preventDefault(); um.focus() }
    }
  }
  document.addEventListener("keydown", tecla)
  return () => {
    document.removeEventListener("keydown", tecla)
    if (origem?.isConnected) origem.focus({ preventScroll: true })
  }
}

// ─── Ícones próprios (P3) ────────────────────────────────────────────────────
// Traço único, 24×24, cor herdada. A chave é o emoji que a página usava.
const ICONES: Record<string, string> = {
  "⏰": "<circle cx=\"12\" cy=\"13\" r=\"7.5\"/><path d=\"M12 9v4l2.6 1.8M4 5.5 6.6 3.4M20 5.5l-2.6-2.1\"/>",
  "🧑‍💼": "<circle cx=\"12\" cy=\"7.5\" r=\"3.7\"/><path d=\"M4.5 20.5c.5-4.300 3.500-6.500 7.500-6.500s7 2.200 7.500 6.500M12 14l-1.500 2.500L12 20.500l1.500-4z\"/>",
  "🗂️": "<path d=\"M4 6h10M4 12h7M4 18h4M17 5v13.500M13.800 15.500 17 18.800l3.200-3.300\"/>",
  "🟢": "<circle cx=\"12\" cy=\"12\" r=\"2.200\" fill=\"currentColor\"/><path d=\"M7.700 7.700a6 6 0 0 0 0 8.600M16.300 7.700a6 6 0 0 1 0 8.600M4.700 4.700a10.300 10.300 0 0 0 0 14.600M19.300 4.700a10.300 10.300 0 0 1 0 14.600\"/>",
  "✍️": "<path d=\"M20 11.500V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h1v4l4-4M8 8.500h8M8 11.800h4M13.500 19.500l6-6 1.800 1.800-6 6H13.500z\"/>",
  "🎯": "<path d=\"M4 19.500h16M6 16l4.200-4.700 3.300 2.700L19 7M14.800 6.500H19.300V11\"/>",
  "⚽": "<path d=\"M8.500 4 3.500 7l2 4L8 10v10h8V10l2.500 1 2-4-5-3a3.600 3.600 0 0 1-7 0z\"/>",
  "📊": "<path d=\"M4 20h16M7 16.500v-4M12 16.500V6M17 16.500V9.500\"/>",
  "⭐": "<path d=\"m12 3.500 2.600 5.400 5.900.8-4.300 4.100 1.100 5.900L12 16.900l-5.300 2.800 1.100-5.900L3.500 9.700l5.900-.8z\"/>",
  "👤": "<circle cx=\"12\" cy=\"8\" r=\"3.800\"/><path d=\"M4.500 20.500c.5-4.300 3.500-6.500 7.500-6.500s7 2.200 7.500 6.500\"/>",
  "💬": "<path d=\"M5.500 4h13a2 2 0 0 1 2 2v8.500a2 2 0 0 1-2 2H11l-4.500 4v-4h-1a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8 8.700h8M8 12h5\"/>",
  "🚀": "<path d=\"M5 8h14l-1 12.500H6zM8.800 10.500V7a3.200 3.200 0 0 1 6.400 0v3.500M9.500 15l1.900 1.900 3.300-3.500\"/>",
  "📱": "<rect x=\"6.500\" y=\"2.800\" width=\"11\" height=\"18.400\" rx=\"2.200\"/><path d=\"M9.500 8.500h5M9.500 11.500h3M11 18.200h2\"/>",
  "🤖": "<rect x=\"4.500\" y=\"8\" width=\"15\" height=\"11\" rx=\"5\"/><path d=\"M12 8V5M9 13.300v.900M15 13.300v.900M2.500 12v3M21.500 12v3\"/><circle cx=\"12\" cy=\"3.800\" r=\"1.200\"/>",
  "📅": "<rect x=\"4\" y=\"5.500\" width=\"16\" height=\"14.500\" rx=\"2.200\"/><path d=\"M4 10h16M8.500 3.200v4M15.500 3.200v4M9 15l2.100 2 3.900-4\"/>",
  "👩‍💼": "<path d=\"M4.500 14v-2a7.500 7.500 0 0 1 15 0v2M19.500 17c0 2.200-2 3.500-5 3.500h-1.500\"/><rect x=\"3.500\" y=\"12.500\" width=\"4\" height=\"6\" rx=\"1.800\"/><rect x=\"16.500\" y=\"12.500\" width=\"4\" height=\"6\" rx=\"1.800\"/>"
}

export function IconeMax({ nome }: { nome: string }) {
  const d = ICONES[nome]
  if (!d) return <>{nome}</>
  return (
    <svg className="ma-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: d }} />
  )
}

// ─── Camisa do time (P3) ─────────────────────────────────────────────────────
// Desenhada sobre a pose PARADA 03-comemoracao, na mesma prancheta da imagem
// (viewBox 1000×1000 cobrindo a imagem inteira). O recorte no peito deixa
// aparecer a placa oficial da FRT que já existe na arte.
export const POSE_CAMISA = "03-comemoracao"
const CAMISA_SVG = "<defs>\n<radialGradient id=\"mcT\" cx=\".36\" cy=\".3\" r=\".78\"><stop offset=\"0\" stop-color=\"#ffee6b\"/><stop offset=\".45\" stop-color=\"#ffd91a\"/><stop offset=\".8\" stop-color=\"#eeb300\"/><stop offset=\"1\" stop-color=\"#c98a00\"/></radialGradient>\n<linearGradient id=\"mcV\" x1=\"0\" x2=\"1\"><stop offset=\"0\" stop-color=\"#17b565\"/><stop offset=\".55\" stop-color=\"#009c4b\"/><stop offset=\"1\" stop-color=\"#006f38\"/></linearGradient>\n<radialGradient id=\"mcG\"><stop offset=\".35\" stop-color=\"#5a3500\" stop-opacity=\".5\"/><stop offset=\"1\" stop-color=\"#5a3500\" stop-opacity=\"0\"/></radialGradient>\n<clipPath id=\"mcC\"><path d=\"M396 531C424 552 462 560 501 560S578 552 606 531L618 497C652 503 688 522 716 552C706 578 684 603 657 612C668 648 666 694 641 731C560 775 440 775 359 731C334 694 332 648 343 612C316 603 294 578 284 552C312 522 348 503 382 497Z\"/></clipPath></defs>\n<path fill-rule=\"evenodd\" d=\"M396 531C424 552 462 560 501 560S578 552 606 531L618 497C652 503 688 522 716 552C706 578 684 603 657 612C668 648 666 694 641 731C560 775 440 775 359 731C334 694 332 648 343 612C316 603 294 578 284 552C312 522 348 503 382 497ZM452 578H548A20 20 0 0 1 568 598V676A20 20 0 0 1 548 696H452A20 20 0 0 1 432 676V598A20 20 0 0 1 452 578Z\" fill=\"url(#mcT)\"/>\n<g clip-path=\"url(#mcC)\" fill=\"none\" stroke-linecap=\"round\">\n<ellipse cx=\"501\" cy=\"548\" rx=\"150\" ry=\"38\" fill=\"url(#mcG)\"/>\n<path d=\"M343 612C364 604 384 588 396 560M657 612C636 604 616 588 604 560\" stroke=\"#a86f00\" stroke-width=\"5\" opacity=\".55\"/>\n<path d=\"M352 640C366 652 382 656 398 654M650 642C634 655 616 660 600 657M372 706C392 714 408 716 424 713M628 706C610 715 594 718 578 715\" stroke=\"#b67a00\" stroke-width=\"4\" opacity=\".4\"/>\n<path d=\"M358 628C349 660 352 690 366 712\" stroke=\"#fff7b8\" stroke-width=\"7\" opacity=\".6\"/>\n<path d=\"M352 722C440 764 560 764 648 722\" stroke=\"url(#mcV)\" stroke-width=\"22\"/>\n<path d=\"M288 556C314 527 350 508 385 502M712 556C686 527 650 508 615 502\" stroke=\"url(#mcV)\" stroke-width=\"17\"/>\n<path d=\"M394 533C424 556 462 565 501 565S578 556 608 533\" stroke=\"url(#mcV)\" stroke-width=\"16\"/></g>\n<path d=\"M452 578H548A20 20 0 0 1 568 598V676A20 20 0 0 1 548 696H452A20 20 0 0 1 432 676V598A20 20 0 0 1 452 578Z\" fill=\"none\" stroke=\"#a86f00\" stroke-opacity=\".5\" stroke-width=\"3\"/>\n<g><circle cx=\"613\" cy=\"630\" r=\"22\" fill=\"url(#mcV)\"/><path d=\"M613 616 630 630 613 644 596 630Z\" fill=\"#ffd91a\"/><circle cx=\"613\" cy=\"630\" r=\"7\" fill=\"#0d3b8c\"/></g>"

export function CamisaDoTime() {
  return <svg className="ma-camisa ma-camisa-nova" viewBox="0 0 1000 1000" aria-hidden="true" dangerouslySetInnerHTML={{ __html: CAMISA_SVG }} />
}
