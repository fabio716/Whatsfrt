import { NextRequest, NextResponse } from "next/server"
import { redis } from "@/lib/redis"
import { EVENTOS_APRESENTACAO } from "@/lib/apresentacaoMax"

// Contador anônimo da apresentação pública /max-atendimento (quantos abriram,
// começaram, chegaram ao fim, pediram vaga...). Nenhum dado pessoal: só um
// número por evento, no total e por dia (o do dia some depois de 60 dias).
const PERMITIDOS = new Set<string>(EVENTOS_APRESENTACAO)

export async function POST(req: NextRequest) {
  const origem = req.headers.get("origin")
  if (origem && !/^https?:\/\/((www\.)?frtwhats\.com|localhost(:\d+)?)$/.test(origem)) return new NextResponse(null, { status: 403 })
  let evento = ""
  try {
    const corpo = await req.text()
    if (corpo.length > 200) return new NextResponse(null, { status: 400 })
    evento = String((JSON.parse(corpo) as { evento?: unknown }).evento ?? "")
  } catch {
    return new NextResponse(null, { status: 400 })
  }
  if (!PERMITIDOS.has(evento)) return new NextResponse(null, { status: 400 })
  const dia = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10)
  try {
    await redis.incr(`apres:max:total:${evento}`)
    const n = await redis.incr(`apres:max:dia:${dia}:${evento}`)
    if (n === 1) await redis.expire(`apres:max:dia:${dia}:${evento}`, 60 * 24 * 3600)
  } catch {
    // Contador é secundário: nunca atrapalha a apresentação.
  }
  return new NextResponse(null, { status: 204 })
}
