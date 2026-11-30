import { NextRequest, NextResponse } from "next/server"
import { requireSession, isErrorResponse } from "@/lib/auth"
import { saveMediaBuffer } from "@/lib/mediaStorage"
import { redis } from "@/lib/redis"
import { MAX_IMAGEM_BYTES, extensaoDaImagem, tipoRealDaImagem } from "@/lib/imagemUpload"

export const dynamic = "force-dynamic"

// POST /api/reminders/evidencia — a pessoa envia (ou cola) o print da última tela ao encerrar um
// retorno. O arquivo fica marcado como DELA por 2 h; só ela pode anexá-lo a um retorno.
export async function POST(request: NextRequest): Promise<NextResponse> {
  const auth = await requireSession(request)
  if (isErrorResponse(auth)) return auth
  let form: FormData
  try { form = await request.formData() } catch { return NextResponse.json({ error: "Não consegui ler o envio. Tente de novo." }, { status: 400 }) }
  const file = form.get("file")
  if (!(file instanceof File)) return NextResponse.json({ error: "Escolha ou cole o print." }, { status: 400 })
  if (file.size > MAX_IMAGEM_BYTES) return NextResponse.json({ error: "O print é grande demais (máximo 5 MB)." }, { status: 413 })
  const dados = Buffer.from(await file.arrayBuffer())
  const tipo = tipoRealDaImagem(dados)
  if (!tipo) return NextResponse.json({ error: "Envie uma imagem PNG, JPG, GIF ou WEBP." }, { status: 415 })
  const salvo = await saveMediaBuffer(dados, tipo, `retorno.${extensaoDaImagem(tipo)}`)
  await redis.setex(`retorno:evidencia:${salvo.mediaUrl.replace("/api/media/", "")}`, 2 * 3600, auth.id)
  return NextResponse.json({ mediaUrl: salvo.mediaUrl }, { status: 201 })
}
