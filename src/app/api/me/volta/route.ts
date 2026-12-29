import { NextRequest, NextResponse } from "next/server"
import { requireSession, isErrorResponse } from "@/lib/auth"
import { feriasCadastradas } from "@/lib/ferias"

export const dynamic = "force-dynamic"

// Boas-vindas da volta das férias: diz se hoje é um dos 3 primeiros dias depois das férias
// coletivas (fora do modo teste) e o primeiro nome de quem está logado.
export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireSession(request)
  if (isErrorResponse(auth)) return auth
  const f = await feriasCadastradas()
  const agora = Date.now()
  const mostrar = Boolean(f && !f.teste && agora >= f.volta.getTime() && agora < f.volta.getTime() + 3 * 24 * 60 * 60 * 1000)
  return NextResponse.json({
    mostrar,
    volta: f ? f.volta.toISOString() : null,
    ano: new Date(agora - 3 * 60 * 60 * 1000).getUTCFullYear(),
    nome: auth.name.trim().split(/\s+/)[0] ?? "",
    usuario: auth.id,
  })
}
