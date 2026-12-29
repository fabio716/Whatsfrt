import { NextRequest, NextResponse } from "next/server"
import { MessageDirection } from "@/generated/prisma/enums"
import { requireAdmin, isErrorResponse } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { checkRateLimit } from "@/lib/rateLimit"
import { feriasParaContato } from "@/lib/ferias"
import { tentarAtendenteVirtual } from "@/lib/atendenteVirtual"

// "MAX responder agora": o admin pede ao MAX para responder um cliente que ficou sem resposta
// (ex.: a resposta falhou e foi o aviso fixo). Só se a última mensagem da conversa é do cliente.
// Uma resposta normal do MAX, com as mesmas travas de sempre (limites, equipe respondendo etc.).
export async function POST(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdmin(request)
  if (isErrorResponse(auth)) return auth
  let body: { contactId?: unknown }
  try { body = await request.json() } catch { return NextResponse.json({ erro: "Pedido inválido." }, { status: 400 }) }
  const contactId = typeof body.contactId === "string" ? body.contactId : ""
  if (!contactId) return NextResponse.json({ erro: "Conversa inválida." }, { status: 400 })

  const limite = await checkRateLimit(`max:responder:${contactId}`, 3, 600)
  if (!limite.allowed) return NextResponse.json({ erro: "Já pedi ao MAX há pouco. Espere alguns minutos." }, { status: 429 })

  const contato = await prisma.contact.findUnique({ where: { id: contactId }, select: { id: true, whatsappId: true } })
  if (!contato) return NextResponse.json({ erro: "Conversa não encontrada." }, { status: 404 })
  const ultima = await prisma.message.findFirst({
    where: { contactId, isBroadcast: false },
    orderBy: { createdAt: "desc" },
    select: { direction: true, createdAt: true },
  })
  if (!ultima || ultima.direction !== MessageDirection.INBOUND) {
    return NextResponse.json({ erro: "A última mensagem não é do cliente: não há o que responder." }, { status: 409 })
  }
  // Janela de 24 h da Meta: fora dela, texto livre não chega ao cliente.
  if (Date.now() - ultima.createdAt.getTime() > 23 * 60 * 60 * 1000) {
    return NextResponse.json({ erro: "O cliente escreveu há mais de 23 horas: a Meta não deixa responder com texto livre." }, { status: 409 })
  }

  const periodo = (await feriasParaContato(contato.whatsappId)) ? "FERIAS" : "AUSENCIA"
  const ok = await tentarAtendenteVirtual(contato, periodo, async () => {})
  if (!ok) return NextResponse.json({ erro: "O MAX não pôde responder agora (limite, alguém da equipe respondeu há pouco ou modo teste)." }, { status: 409 })
  return NextResponse.json({ ok: true })
}
