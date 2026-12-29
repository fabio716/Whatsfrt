import { NextRequest, NextResponse } from "next/server"
import { requireAdmin, isErrorResponse } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { redis } from "@/lib/redis"
import { feriasParaContato } from "@/lib/ferias"
import { tentarAtendenteVirtual } from "@/lib/atendenteVirtual"

// "MAX responder todos sem resposta": o MAX responde, UM POR VEZ e com intervalo, os clientes
// cuja última mensagem é deles (nas últimas 23 h, janela da Meta). Nunca em rajada: protege o número.
// GET = quantos estão sem resposta. POST = começa (uma rodada por vez, no máximo 30 clientes).
const INTERVALO_MS = 20_000
const MAXIMO = 30
const TRAVA = "max:responder-todos"

async function semResposta(): Promise<{ id: string; whatsappId: string }[]> {
  const ultimas = await prisma.$queryRaw<{ contactId: string; direction: string }[]>`
    SELECT DISTINCT ON ("contactId") "contactId", direction::text AS direction
    FROM messages
    WHERE "isBroadcast" = false AND "createdAt" > now() - interval '23 hours'
    ORDER BY "contactId", "createdAt" DESC`
  const ids = ultimas.filter((u) => u.direction === "INBOUND").map((u) => u.contactId)
  if (!ids.length) return []
  const contatos = await prisma.contact.findMany({ where: { id: { in: ids } }, select: { id: true, whatsappId: true } })
  return contatos.filter((c) => c.whatsappId.endsWith("@s.whatsapp.net"))
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdmin(request)
  if (isErrorResponse(auth)) return auth
  const lista = await semResposta()
  return NextResponse.json({ total: lista.length, emAndamento: Boolean(await redis.get(TRAVA)) })
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdmin(request)
  if (isErrorResponse(auth)) return auth
  const lista = (await semResposta()).slice(0, MAXIMO)
  if (!lista.length) return NextResponse.json({ total: 0 })
  if (!(await redis.setNx(TRAVA, auth.id, Math.ceil((lista.length * INTERVALO_MS) / 1000) + 120))) {
    return NextResponse.json({ erro: "O MAX já está respondendo a lista. Espere terminar." }, { status: 409 })
  }
  void (async () => {
    let feitos = 0
    for (const c of lista) {
      try {
        const periodo = (await feriasParaContato(c.whatsappId)) ? "FERIAS" : "AUSENCIA"
        if (await tentarAtendenteVirtual(c, periodo, async () => {})) feitos++
      } catch (err) {
        console.error("[responder-todos] falhou:", err instanceof Error ? err.message : err)
      }
      await new Promise((r) => setTimeout(r, INTERVALO_MS))
    }
    console.log(`[responder-todos] ${feitos} de ${lista.length} clientes passaram para o MAX`)
    await redis.del(TRAVA)
  })()
  return NextResponse.json({ total: lista.length, minutos: Math.ceil((lista.length * INTERVALO_MS) / 60_000) })
}
