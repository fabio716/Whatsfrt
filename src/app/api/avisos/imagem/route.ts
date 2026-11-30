import { NextRequest, NextResponse } from "next/server"
import { requireAdmin, isErrorResponse } from "@/lib/auth"
import { saveMediaBuffer } from "@/lib/mediaStorage"
import { MAX_IMAGEM_BYTES, extensaoDaImagem, tipoRealDaImagem } from "@/lib/imagemUpload"

export const dynamic = "force-dynamic"

// POST /api/avisos/imagem — o administrador envia (ou cola) uma imagem para anexar a um aviso.
export async function POST(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdmin(request)
  if (isErrorResponse(auth)) return auth
  let form: FormData
  try { form = await request.formData() } catch { return NextResponse.json({ erro: "Não consegui ler o envio. Tente de novo." }, { status: 400 }) }
  const file = form.get("file")
  if (!(file instanceof File)) return NextResponse.json({ erro: "Escolha uma imagem." }, { status: 400 })
  if (file.size > MAX_IMAGEM_BYTES) return NextResponse.json({ erro: "A imagem é grande demais (máximo 5 MB)." }, { status: 413 })
  const dados = Buffer.from(await file.arrayBuffer())
  const tipo = tipoRealDaImagem(dados)
  if (!tipo) return NextResponse.json({ erro: "Envie uma imagem PNG, JPG, GIF ou WEBP." }, { status: 415 })
  const ext = extensaoDaImagem(tipo)
  const salvo = await saveMediaBuffer(dados, tipo, `aviso.${ext}`)
  return NextResponse.json({ mediaUrl: salvo.mediaUrl }, { status: 201 })
}
