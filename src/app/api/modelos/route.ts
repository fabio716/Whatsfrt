import { NextRequest, NextResponse } from "next/server"
import { requireSession, isErrorResponse } from "@/lib/auth"
import { activeProvider } from "@/lib/whatsapp"
import { listarModelosMeta } from "@/lib/meta"

export const dynamic = "force-dynamic"

// Modelos APROVADOS, para a equipe enviar pelo chat (só com a API oficial da Meta ativa).
export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireSession(request)
  if (isErrorResponse(auth)) return auth
  if (activeProvider() !== "meta") return NextResponse.json({ ativo: false, modelos: [] })
  const { modelos, erro } = await listarModelosMeta()
  return NextResponse.json({
    ativo: true, erro,
    modelos: modelos.filter((m) => m.status === "APPROVED").map((m) => ({ nome: m.nome, idioma: m.idioma, categoria: m.categoria, corpo: m.corpo, variaveis: m.variaveis })),
  })
}
