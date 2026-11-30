// Confere pelos primeiros bytes que o arquivo é mesmo uma imagem (não confia só no tipo declarado).
export const MAX_IMAGEM_BYTES = 5 * 1024 * 1024

export type TipoImagem = "image/png" | "image/jpeg" | "image/gif" | "image/webp"

export function tipoRealDaImagem(b: Buffer): TipoImagem | null {
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png"
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg"
  if (b.length > 6 && b.subarray(0, 4).toString("latin1") === "GIF8") return "image/gif"
  if (b.length > 12 && b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp"
  return null
}

export function extensaoDaImagem(tipo: TipoImagem): string {
  return tipo === "image/jpeg" ? "jpg" : tipo.split("/")[1]
}

// PDF de verdade começa com "%PDF-". Limite maior que o da imagem.
export const MAX_PDF_BYTES = 15 * 1024 * 1024
export function ehPdf(b: Buffer): boolean {
  return b.length > 8 && b.subarray(0, 5).toString("latin1") === "%PDF-"
}
