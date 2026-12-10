import { NextRequest, NextResponse } from "next/server"
import { requireSession, isErrorResponse } from "@/lib/auth"
import { transferirRetorno } from "@/lib/leadSite"

export const dynamic = "force-dynamic"

// POST { id } → a vendedora passa o retorno (ou o cliente do site) para a próxima do rodízio.
export async function POST(request: NextRequest): Promise<NextResponse> {
  const auth = await requireSession(request)
  if (isErrorResponse(auth)) return auth
  const corpo = (await request.json().catch(() => null)) as { id?: unknown } | null
  if (typeof corpo?.id !== "string") return NextResponse.json({ erro: "Retorno inválido." }, { status: 400 })
  const nova = await transferirRetorno(corpo.id, auth.id, "pedido")
  if (!nova) return NextResponse.json({ erro: "Não encontrei outra vendedora disponível agora. Atenda ou peça ajuda à gerência." }, { status: 409 })
  return NextResponse.json({ ok: true })
}
