// Transforma o texto de um aviso em blocos para mostrar bem formatado:
//   • linha em MAIÚSCULAS (título de seção)   → "titulo"
//   • linhas começando com "* ", "- " ou "• "  → "lista" (itens agrupados)
//   • demais linhas                            → "paragrafo"
// Texto simples: nada de HTML, a tela só mostra o que foi escrito.
export type BlocoAviso =
  | { tipo: "titulo"; texto: string }
  | { tipo: "paragrafo"; texto: string }
  | { tipo: "lista"; itens: string[] }

export const MAX_TEXTO_AVISO = 10_000

const ITEM = /^\s*[*•-]\s+(.*\S)\s*$/

function ehTitulo(linha: string): boolean {
  const t = linha.trim()
  if (t.length < 6 || t.length > 90) return false
  const letras = t.replace(/[^\p{L}]/gu, "")
  return letras.length >= 4 && t === t.toUpperCase() && t !== t.toLowerCase()
}

export function blocosDoTexto(texto: string): BlocoAviso[] {
  const blocos: BlocoAviso[] = []
  for (const bruta of texto.replace(/\r\n?/g, "\n").split("\n")) {
    const linha = bruta.trimEnd()
    if (!linha.trim()) continue
    const item = ITEM.exec(linha)
    if (item) {
      const ultimo = blocos[blocos.length - 1]
      if (ultimo?.tipo === "lista") ultimo.itens.push(item[1])
      else blocos.push({ tipo: "lista", itens: [item[1]] })
    } else if (ehTitulo(linha)) blocos.push({ tipo: "titulo", texto: linha.trim() })
    else blocos.push({ tipo: "paragrafo", texto: linha.trim() })
  }
  return blocos
}
