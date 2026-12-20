import { NextRequest, NextResponse } from "next/server"
import { requireSession, isErrorResponse } from "@/lib/auth"
import { jaApresentado, listarCasos, marcarApresentado, podeConferirSpam, revisarCaso } from "@/lib/spamRevisao"

export const dynamic = "force-dynamic"

// ─── Conferência do spam encerrado pelo MAX ──────────────────────────────────
// Só administradores e a Júlia. GET ?resumo=1 → { pode, pendentes, apresentado } (para o aviso
// e o selo); GET → lista de casos. POST { id, veredito } confere; POST { apresentado: true }.

export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireSession(request)
  if (isErrorResponse(auth)) return auth
  const pode = podeConferirSpam(auth)
  if (request.nextUrl.searchParams.get("resumo") === "1") {
    if (!pode) return NextResponse.json({ pode: false, pendentes: 0, apresentado: true })
    const casos = await listarCasos()
    return NextResponse.json({ pode: true, pendentes: casos.filter((c) => c.status === "PENDENTE").length, apresentado: await jaApresentado(auth.id) })
  }
  if (!pode) return NextResponse.json({ error: "Sem permissão para a conferência de spam." }, { status: 403 })
  return NextResponse.json(await listarCasos())
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const auth = await requireSession(request)
  if (isErrorResponse(auth)) return auth
  if (!podeConferirSpam(auth)) return NextResponse.json({ error: "Sem permissão para a conferência de spam." }, { status: 403 })

  let body: { id?: unknown; veredito?: unknown; apresentado?: unknown }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return NextResponse.json({ error: "Corpo inválido" }, { status: 400 })
  }
  if (body.apresentado === true) {
    await marcarApresentado(auth.id)
    return NextResponse.json({ ok: true })
  }
  const id = typeof body.id === "string" ? body.id : ""
  const veredito = body.veredito === "SPAM" || body.veredito === "NAO_SPAM" ? body.veredito : null
  if (!id || !veredito) return NextResponse.json({ error: "Informe o caso e se é spam ou não." }, { status: 400 })
  const caso = await revisarCaso(id, veredito, auth.name)
  if (!caso) return NextResponse.json({ error: "Caso não encontrado." }, { status: 404 })
  return NextResponse.json(caso)
}
