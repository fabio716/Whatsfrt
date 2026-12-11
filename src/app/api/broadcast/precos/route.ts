import { NextRequest, NextResponse } from "next/server"
import { getSessionFromRequest } from "@/lib/auth"
import { activeProvider } from "@/lib/whatsapp"
import { lerPrecosMeta, gravarPrecosMeta, gastoPrevisto } from "@/lib/custoMeta"

export const dynamic = "force-dynamic"

// GET — preços da Meta usados na previsão (todos) + gasto previsto (só admin).
export async function GET(request: NextRequest): Promise<NextResponse> {
  const session = await getSessionFromRequest(request)
  if (!session) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
  const precos = await lerPrecosMeta()
  const isAdmin = session.role === "ADMIN"
  return NextResponse.json({
    provedor: activeProvider(),
    precos,
    precisaAprovacao: !isAdmin,
    ...(isAdmin ? { gasto: await gastoPrevisto() } : {}),
  })
}

// PUT — administrador atualiza os preços (US$ por mensagem entregue).
export async function PUT(request: NextRequest): Promise<NextResponse> {
  const session = await getSessionFromRequest(request)
  if (!session) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
  if (session.role !== "ADMIN") return NextResponse.json({ error: "Só o administrador altera os preços" }, { status: 403 })
  const b = (await request.json().catch(() => null)) as { marketing?: unknown; utility?: unknown } | null
  const marketing = Number(b?.marketing)
  const utility = Number(b?.utility)
  if (!Number.isFinite(marketing) || !Number.isFinite(utility) || marketing < 0 || utility < 0 || marketing > 5 || utility > 5) {
    return NextResponse.json({ error: "Informe os preços em dólar por mensagem (ex.: 0.0625)." }, { status: 400 })
  }
  return NextResponse.json({ precos: await gravarPrecosMeta(marketing, utility, session.id) })
}
