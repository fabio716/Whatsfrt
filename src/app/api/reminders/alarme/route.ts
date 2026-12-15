import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { redis } from "@/lib/redis"
import { requireSession, isErrorResponse } from "@/lib/auth"

export const dynamic = "force-dynamic"

// ─── Alarme do retorno na hora marcada ───────────────────────────────────────
// Chegou a hora de um retorno da pessoa (e ela ainda não concluiu): a tela abre
// um alarme com som que só fecha quando ela responde. "Vou atender agora" para o
// alarme desse retorno; "Adiar 10 min" faz ele tocar de novo em 10 minutos.
// O aceite fica no Redis (sem mudar o banco). Cada pessoa só vê os seus.

const JANELA_MS = 12 * 60 * 60 * 1000 // retorno vencido há mais de 12 h não toca mais (vai para a cobrança)
const chave = (id: string) => `alarme:ok:${id}`

// GET → retornos da pessoa que chegaram na hora e ainda não tiveram resposta ao alarme.
export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireSession(request)
  if (isErrorResponse(auth)) return auth
  if (!redis.isReady()) return NextResponse.json([])

  const agora = Date.now()
  const lista = await prisma.contactReminder.findMany({
    where: {
      userId: auth.id, doneAt: null, contact: { deletedAt: null },
      dueAt: { lte: new Date(agora), gte: new Date(agora - JANELA_MS) },
    },
    orderBy: { dueAt: "asc" },
    take: 10,
    select: { id: true, dueAt: true, note: true, contact: { select: { id: true, name: true, empresa: true } } },
  })
  const pendentes = []
  for (const l of lista) {
    if (await redis.exists(chave(l.id))) continue
    pendentes.push({ ...l, dueAt: l.dueAt.toISOString() })
  }
  return NextResponse.json(pendentes)
}

// POST { id, adiar? } → para o alarme desse retorno (ou adia 10 min).
export async function POST(request: NextRequest): Promise<NextResponse> {
  const auth = await requireSession(request)
  if (isErrorResponse(auth)) return auth

  let body: { id?: unknown; adiar?: unknown }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return NextResponse.json({ error: "Corpo inválido" }, { status: 400 })
  }
  const id = typeof body.id === "string" ? body.id : ""
  if (!id) return NextResponse.json({ error: "Retorno não informado." }, { status: 400 })

  const dono = await prisma.contactReminder.findFirst({ where: { id, userId: auth.id }, select: { id: true } })
  if (!dono) return NextResponse.json({ error: "Retorno não encontrado." }, { status: 404 })

  const ok = await redis.setex(chave(id), body.adiar === true ? 10 * 60 : 2 * 24 * 60 * 60, new Date().toISOString())
  if (!ok) return NextResponse.json({ error: "Não foi possível registrar. Tente de novo." }, { status: 503 })
  return NextResponse.json({ ok: true })
}
