import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getSessionFromRequest } from "@/lib/auth"
import { processCampaign } from "@/lib/campaignQueue"

// PATCH /api/broadcast/[id] — pausar, retomar ou cancelar uma transmissão em
// andamento. Agente só mexe nas próprias transmissões; admin em qualquer uma.
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const session = await getSessionFromRequest(request)
  if (!session) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
  const { id } = await params

  let body: { action?: "pause" | "resume" | "cancel" | "approve" | "reject"; motivo?: string }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return NextResponse.json({ error: "Corpo inválido" }, { status: 400 })
  }

  const campaign = await prisma.campaign.findUnique({ where: { id }, select: { status: true, createdById: true } })
  if (!campaign) return NextResponse.json({ error: "Transmissão não encontrada" }, { status: 404 })
  if (session.role === "AGENT" && campaign.createdById !== session.id) {
    return NextResponse.json({ error: "Sem permissão para esta transmissão" }, { status: 403 })
  }

  // ── Aprovação do administrador (transmissão criada por vendedora) ─────────
  if (body.action === "approve" || body.action === "reject") {
    if (session.role !== "ADMIN") return NextResponse.json({ error: "Só o administrador aprova transmissões" }, { status: 403 })
    if (campaign.status !== "AWAITING_APPROVAL") return NextResponse.json({ error: "Essa transmissão não está aguardando aprovação" }, { status: 400 })
    if (body.action === "reject") {
      const motivo = typeof body.motivo === "string" ? body.motivo.replace(/\s+/g, " ").trim().slice(0, 300) : ""
      if (!motivo) return NextResponse.json({ error: "Escreva o motivo da recusa (a vendedora vai ver)." }, { status: 400 })
      await prisma.campaign.update({ where: { id }, data: { status: "REJECTED", rejectionReason: motivo, approvedById: session.id } })
      return NextResponse.json({ status: "REJECTED" })
    }
    // Aprovou: entra na fila com os mesmos limites anti-bloqueio de sempre.
    await prisma.campaign.update({ where: { id }, data: { status: "PENDING", approvedById: session.id, approvedAt: new Date(), rejectionReason: null } })
    processCampaign(id).catch((e: unknown) => console.error("[broadcast approve]", e))
    return NextResponse.json({ status: "PENDING" })
  }

  if (body.action === "pause") {
    if (campaign.status !== "PROCESSING" && campaign.status !== "PENDING") {
      return NextResponse.json({ error: "Só é possível pausar uma transmissão em andamento" }, { status: 400 })
    }
    await prisma.campaign.update({ where: { id }, data: { status: "PAUSED", pausedAt: new Date() } })
    return NextResponse.json({ status: "PAUSED" })
  }

  if (body.action === "resume") {
    if (campaign.status !== "PAUSED") {
      return NextResponse.json({ error: "Só é possível retomar uma transmissão pausada" }, { status: 400 })
    }
    await prisma.campaign.update({ where: { id }, data: { status: "PENDING", pausedAt: null } })
    processCampaign(id).catch((e: unknown) => console.error("[broadcast resume]", e))
    return NextResponse.json({ status: "PENDING" })
  }

  if (body.action === "cancel") {
    if (campaign.status === "COMPLETED" || campaign.status === "CANCELLED" || campaign.status === "REJECTED") {
      return NextResponse.json({ error: "Essa transmissão já não está em andamento" }, { status: 400 })
    }
    await prisma.campaign.update({ where: { id }, data: { status: "CANCELLED", pausedAt: null } })
    return NextResponse.json({ status: "CANCELLED" })
  }

  return NextResponse.json({ error: "Ação inválida" }, { status: 400 })
}
