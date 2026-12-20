import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { requireSession, isErrorResponse } from "@/lib/auth"
import { ChatStatus, MessageDirection } from "@/generated/prisma/enums"
import { listarCasos, podeConferirSpam } from "@/lib/spamRevisao"

// GET /api/pendencias — o que está parado para quem está logado, para a faixa
// de selos no topo da tela:
//  • aguardando atendimento: clientes na fila que a pessoa pode pegar
//    (mesmo filtro da /api/queue);
//  • aguardando retorno: conversas dela em que a última mensagem é do
//    cliente e ninguém respondeu há mais de ESPERA_RESPOSTA_MIN;
//  • retornos atrasados: retornos agendados dela que já passaram da hora;
//  • spam para conferir: só administradores e a Júlia.
const ESPERA_RESPOSTA_MIN = 5

export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireSession(request)
  if (isErrorResponse(auth)) return auth

  let departamento: string | null = null
  if (auth.role === "AGENT") {
    const u = await prisma.user.findUnique({ where: { id: auth.id }, select: { department: true } })
    departamento = u?.department ?? null
  }
  const agora = new Date()

  const [fila, minhas, retornos, spam] = await Promise.all([
    prisma.contact.findMany({
      where: {
        deletedAt: null,
        assignedUserId: null,
        chatStatus: ChatStatus.WAITING_AGENT,
        ...(auth.role === "AGENT"
          ? { OR: [{ pendingDepartment: null }, ...(departamento ? [{ pendingDepartment: departamento }] : [])] }
          : {}),
      },
      select: { id: true, waitingAgentSince: true },
      orderBy: { waitingAgentSince: "asc" },
      take: 100,
    }),
    prisma.contact.findMany({
      where: { deletedAt: null, assignedUserId: auth.id, chatStatus: ChatStatus.IN_SERVICE },
      select: { id: true, messages: { orderBy: { createdAt: "desc" }, take: 1, select: { direction: true, createdAt: true } } },
      take: 200,
    }),
    prisma.contactReminder.findMany({
      where: { userId: auth.id, doneAt: null, dueAt: { lte: agora }, contact: { deletedAt: null } },
      select: { contactId: true, dueAt: true },
      orderBy: { dueAt: "asc" },
      take: 100,
    }),
    podeConferirSpam(auth) ? listarCasos().then((l) => l.filter((c) => c.status === "PENDENTE").length).catch(() => 0) : Promise.resolve(0),
  ])

  const limite = agora.getTime() - ESPERA_RESPOSTA_MIN * 60_000
  const semResposta = minhas
    .filter((c) => c.messages[0]?.direction === MessageDirection.INBOUND && c.messages[0].createdAt.getTime() <= limite)
    .sort((a, b) => a.messages[0].createdAt.getTime() - b.messages[0].createdAt.getTime())

  const minutos = (d: Date | null | undefined) => (d ? Math.max(0, Math.round((agora.getTime() - d.getTime()) / 60_000)) : 0)

  return NextResponse.json({
    atendimento: { total: fila.length, maisAntigoMin: minutos(fila[0]?.waitingAgentSince), contactId: fila[0]?.id ?? null },
    resposta: { total: semResposta.length, maisAntigoMin: minutos(semResposta[0]?.messages[0]?.createdAt), contactId: semResposta[0]?.id ?? null },
    retornos: { total: retornos.length, maisAntigoMin: minutos(retornos[0]?.dueAt), contactId: retornos[0]?.contactId ?? null },
    spam,
  })
}
