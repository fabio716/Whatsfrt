import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { requireAdmin, isErrorResponse } from "@/lib/auth"
import { siteChatLigado } from "@/lib/siteChat"
import { ID_OFERTAS_MAX, ofertasDoMax } from "@/lib/maxPersona"
import { conferirOfertas, lerOfertas } from "@/lib/siteOfertas"
import { equipeAtendendoAgora } from "@/lib/atendenteVirtual"

export const dynamic = "force-dynamic"

// Ofertas do MAX (site e WhatsApp): cupom, frete grátis e oferta para fechar agora. Só admin.
async function estado() {
  const r = await prisma.aiKnowledge.findUnique({ where: { id: ID_OFERTAS_MAX }, select: { content: true, updatedAt: true, updatedBy: true } })
  const [conf, equipe] = await Promise.all([ofertasDoMax("conferencia-admin"), equipeAtendendoAgora()])
  return { ofertas: lerOfertas(r?.content), updatedAt: r?.updatedAt ?? null, updatedBy: r?.updatedBy ?? null, ligado: siteChatLigado(), situacao: conf.situacao, equipeOnline: equipe.online }
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdmin(request)
  if (isErrorResponse(auth)) return auth
  return NextResponse.json(await estado())
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdmin(request)
  if (isErrorResponse(auth)) return auth
  const corpo = (await request.json().catch(() => null)) as { ofertas?: unknown } | null
  if (!corpo?.ofertas || typeof corpo.ofertas !== "object") return NextResponse.json({ erro: "Dados inválidos." }, { status: 400 })
  const ofertas = lerOfertas(JSON.stringify(corpo.ofertas))
  const erro = conferirOfertas(ofertas)
  if (erro) return NextResponse.json({ erro }, { status: 400 })
  const content = JSON.stringify(ofertas)
  await prisma.aiKnowledge.upsert({
    where: { id: ID_OFERTAS_MAX },
    create: { id: ID_OFERTAS_MAX, content, updatedBy: auth.name ?? "admin" },
    update: { content, updatedBy: auth.name ?? "admin" },
  })
  return NextResponse.json(await estado())
}
