import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { requireAdmin, isErrorResponse } from "@/lib/auth"
import { ASSISTENCIA_BASE, ID_ASSISTENCIA, MAX_ASSISTENCIA_EXTRA } from "@/lib/assistenciaBase"

export const dynamic = "force-dynamic"

// Base de assistência do atendente virtual: o texto fixo (manuais e vídeos) e o
// complemento que a equipe técnica escreve (ajustes que costumam resolver). Só admin.
export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdmin(request)
  if (isErrorResponse(auth)) return auth
  const r = await prisma.aiKnowledge.findUnique({ where: { id: ID_ASSISTENCIA }, select: { content: true, updatedAt: true, updatedBy: true } })
  return NextResponse.json({ content: r?.content ?? "", updatedAt: r?.updatedAt ?? null, updatedBy: r?.updatedBy ?? null, max: MAX_ASSISTENCIA_EXTRA, base: ASSISTENCIA_BASE })
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdmin(request)
  if (isErrorResponse(auth)) return auth
  const corpo = (await request.json().catch(() => null)) as { content?: unknown } | null
  if (typeof corpo?.content !== "string") return NextResponse.json({ erro: "Texto inválido." }, { status: 400 })
  const content = corpo.content.replace(/\r\n?/g, "\n").trim()
  if (content.length > MAX_ASSISTENCIA_EXTRA) return NextResponse.json({ erro: `Máximo de ${MAX_ASSISTENCIA_EXTRA.toLocaleString("pt-BR")} caracteres.` }, { status: 400 })
  await prisma.aiKnowledge.upsert({
    where: { id: ID_ASSISTENCIA },
    create: { id: ID_ASSISTENCIA, content, updatedBy: auth.name ?? "admin" },
    update: { content, updatedBy: auth.name ?? "admin" },
  })
  return NextResponse.json({ ok: true })
}
