import { NextRequest, NextResponse } from "next/server"
import { requireAdmin, isErrorResponse } from "@/lib/auth"
import { lerConversa, listarConversas, sessaoValida } from "@/lib/siteChat"
import { resumoAvaliacoesWhats } from "@/lib/atendenteVirtual"

export const dynamic = "force-dynamic"

// Conversas do MAX com os visitantes do site (últimos 30 dias). Só leitura. Só admin.
// ?id=<sessão> → a conversa inteira.
export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdmin(request)
  if (isErrorResponse(auth)) return auth
  const id = request.nextUrl.searchParams.get("id")
  if (id) {
    if (!sessaoValida(id)) return NextResponse.json({ erro: "Conversa inválida." }, { status: 400 })
    return NextResponse.json({ turnos: await lerConversa(id) })
  }
  const [conversas, whats] = await Promise.all([listarConversas(), resumoAvaliacoesWhats().catch(() => null)])
  return NextResponse.json({ conversas, whats })
}
