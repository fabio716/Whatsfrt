import { NextRequest, NextResponse } from "next/server"
import { requireAdmin, isErrorResponse } from "@/lib/auth"
import { saveMediaBuffer } from "@/lib/mediaStorage"
import { MAX_IMAGEM_BYTES, MAX_PDF_BYTES, ehPdf, extensaoDaImagem, tipoRealDaImagem } from "@/lib/imagemUpload"

export const dynamic = "force-dynamic"

// POST /api/avisos/imagem — o administrador envia (ou cola) uma IMAGEM ou um PDF para anexar a um aviso.
// Confere pelos primeiros bytes o que o arquivo realmente é.
export async function POST(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdmin(request)
  if (isErrorResponse(auth)) return auth
  let form: FormData
  try { form = await request.formData() } catch { return NextResponse.json({ erro: "Não consegui ler o envio. Tente de novo." }, { status: 400 }) }
  const file = form.get("file")
  if (!(file instanceof File)) return NextResponse.json({ erro: "Escolha uma imagem ou um PDF." }, { status: 400 })
  if (file.size > MAX_PDF_BYTES) return NextResponse.json({ erro: "O arquivo é grande demais (imagem até 5 MB, PDF até 15 MB)." }, { status: 413 })
  const dados = Buffer.from(await file.arrayBuffer())

  if (ehPdf(dados)) {
    const base = (file.name || "documento").replace(/\.pdf$/i, "").replace(/[^a-zA-Z0-9._-]/g, "_").replace(/\.{2,}/g, ".").slice(0, 60) || "documento"
    const salvo = await saveMediaBuffer(dados, "application/pdf", `aviso-${base}.pdf`)
    return NextResponse.json({ mediaUrl: salvo.mediaUrl, tipo: "pdf", nome: `${(file.name || "documento").replace(/\.pdf$/i, "").slice(0, 80)}.pdf` }, { status: 201 })
  }

  if (file.size > MAX_IMAGEM_BYTES) return NextResponse.json({ erro: "A imagem é grande demais (máximo 5 MB)." }, { status: 413 })
  const tipo = tipoRealDaImagem(dados)
  if (!tipo) return NextResponse.json({ erro: "Envie uma imagem (PNG, JPG, GIF ou WEBP) ou um PDF." }, { status: 415 })
  const salvo = await saveMediaBuffer(dados, tipo, `aviso.${extensaoDaImagem(tipo)}`)
  return NextResponse.json({ mediaUrl: salvo.mediaUrl, tipo: "imagem" }, { status: 201 })
}
