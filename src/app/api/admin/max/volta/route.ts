import { NextRequest, NextResponse } from "next/server"
import { requireAdmin, isErrorResponse } from "@/lib/auth"
import { criarModeloRetorno, enviarOfertas, planoDaVolta, situacaoDoModelo, testarOferta } from "@/lib/horarioRetorno"

export const dynamic = "force-dynamic"

// Organizar os retornos da volta. GET = plano (quem recebe, com que horários) + situação do modelo.
// POST { acao: "criar-modelo" | "enviar" }. Só admin.
export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdmin(request)
  if (isErrorResponse(auth)) return auth
  const [plano, modelo] = await Promise.all([planoDaVolta(), situacaoDoModelo()])
  return NextResponse.json({ plano, modelo })
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdmin(request)
  if (isErrorResponse(auth)) return auth
  let body: { acao?: unknown; telefone?: unknown }
  try { body = await request.json() } catch { return NextResponse.json({ erro: "Pedido inválido." }, { status: 400 }) }
  if (body.acao === "criar-modelo") {
    const r = await criarModeloRetorno()
    return r.ok ? NextResponse.json({ ok: true, status: r.status }) : NextResponse.json({ erro: r.erro ?? "A Meta recusou o modelo." }, { status: 502 })
  }
  if (body.acao === "testar") {
    const r = await testarOferta(typeof body.telefone === "string" ? body.telefone : "", auth.id)
    return r.ok ? NextResponse.json({ ok: true, horarios: r.horarios }) : NextResponse.json({ erro: r.erro }, { status: 409 })
  }
  if (body.acao === "enviar") {
    const r = await enviarOfertas()
    return r.erro ? NextResponse.json({ erro: r.erro }, { status: 409 }) : NextResponse.json({ ok: true, total: r.total })
  }
  return NextResponse.json({ erro: "Ação inválida." }, { status: 400 })
}
