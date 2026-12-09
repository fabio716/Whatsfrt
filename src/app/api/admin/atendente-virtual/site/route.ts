import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { requireAdmin, isErrorResponse } from "@/lib/auth"
import { ID_OFERTAS_SITE, MAX_OFERTAS, cuponsLiberados, limparCacheSite, siteChatLigado } from "@/lib/siteChat"

export const dynamic = "force-dynamic"

// Ofertas que o MAX pode usar para fechar venda no site (cupons, frete grátis). Só admin.
export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdmin(request)
  if (isErrorResponse(auth)) return auth
  const r = await prisma.aiKnowledge.findUnique({ where: { id: ID_OFERTAS_SITE }, select: { content: true, updatedAt: true, updatedBy: true } })
  const conferencia = await cuponsLiberados(r?.content ?? "")
  return NextResponse.json({ content: r?.content ?? "", updatedAt: r?.updatedAt ?? null, updatedBy: r?.updatedBy ?? null, max: MAX_OFERTAS, ligado: siteChatLigado(), ...conferencia })
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdmin(request)
  if (isErrorResponse(auth)) return auth
  const corpo = (await request.json().catch(() => null)) as { content?: unknown } | null
  if (typeof corpo?.content !== "string") return NextResponse.json({ erro: "Texto inválido." }, { status: 400 })
  const content = corpo.content.replace(/\r\n?/g, "\n").trim()
  if (content.length > MAX_OFERTAS) return NextResponse.json({ erro: `Máximo de ${MAX_OFERTAS.toLocaleString("pt-BR")} caracteres.` }, { status: 400 })
  await prisma.aiKnowledge.upsert({
    where: { id: ID_OFERTAS_SITE },
    create: { id: ID_OFERTAS_SITE, content, updatedBy: auth.name ?? "admin" },
    update: { content, updatedBy: auth.name ?? "admin" },
  })
  limparCacheSite()
  return NextResponse.json({ ok: true, ...(await cuponsLiberados(content)) })
}
