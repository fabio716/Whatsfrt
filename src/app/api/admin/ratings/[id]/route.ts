import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { requireAdmin, isErrorResponse } from "@/lib/auth"
import { MOTIVOS_NOTA, type MotivoNota } from "@/lib/serviceTracking"

// DELETE /api/admin/ratings/[id] — remove a nota/comentário de uma sessão de
// atendimento (avaliação injusta, erro do cliente, etc). Não apaga o
// atendimento em si (histórico de tempo de espera/duração continua),
// só zera rating/comment/ratedAt — some da lista e sai do cálculo de CSAT.
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const auth = await requireAdmin(request)
  if (isErrorResponse(auth)) return auth
  const { id } = await params

  const session = await prisma.serviceSession.findUnique({ where: { id } })
  if (!session) return NextResponse.json({ error: "Avaliação não encontrada" }, { status: 404 })
  if (session.rating === null) return NextResponse.json({ error: "Essa sessão não tem avaliação" }, { status: 400 })

  await prisma.serviceSession.update({
    where: { id },
    data: { rating: null, comment: null, ratedAt: null },
  })

  return new NextResponse(null, { status: 204 })
}

// PATCH /api/admin/ratings/[id] — o administrador classifica (ou corrige) o MOTIVO de uma nota.
// { motivo: "ATENDIMENTO" | "PRODUTO" | "PRECO" | "PRAZO" | "OUTRO" | null }. null = sem motivo.
// Produto/peça em falta, preço e prazo ficam fora da média do atendente.
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const auth = await requireAdmin(request)
  if (isErrorResponse(auth)) return auth
  const { id } = await params
  const corpo = (await request.json().catch(() => null)) as { motivo?: unknown } | null
  const motivo = corpo?.motivo === null || corpo?.motivo === "" ? null : typeof corpo?.motivo === "string" && corpo.motivo in MOTIVOS_NOTA ? (corpo.motivo as MotivoNota) : undefined
  if (motivo === undefined) return NextResponse.json({ error: "Motivo inválido" }, { status: 400 })

  const session = await prisma.serviceSession.findUnique({ where: { id }, select: { rating: true } })
  if (!session) return NextResponse.json({ error: "Avaliação não encontrada" }, { status: 404 })
  if (session.rating === null) return NextResponse.json({ error: "Essa sessão não tem avaliação" }, { status: 400 })

  const admin = await prisma.user.findUnique({ where: { id: auth.id }, select: { name: true } })
  await prisma.serviceSession.update({
    where: { id },
    data: { ratingMotivo: motivo, motivoPor: motivo ? admin?.name ?? "Administrador" : null },
  })
  return NextResponse.json({ ok: true, motivo })
}
