import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { requireSession, isErrorResponse } from "@/lib/auth"
import { ChatStatus, MessageDirection } from "@/generated/prisma/enums"
import { listarCasos, podeConferirSpam } from "@/lib/spamRevisao"
import { datasDasFerias, feriasAtuais } from "@/lib/ferias"

// GET /api/pendencias — o que está parado para quem está logado, para a faixa
// de selos no topo da tela:
//  • aguardando atendimento: clientes na fila que a pessoa pode pegar
//    (mesmo filtro da /api/queue);
//  • aguardando retorno: conversas dela em que a última mensagem é do
//    cliente e ninguém respondeu há mais de ESPERA_RESPOSTA_MIN;
//  • retornos atrasados: retornos agendados dela que já passaram da hora;
//  • spam para conferir: só administradores e a Júlia.
const ESPERA_RESPOSTA_MIN = 5
// Administrador vê só o urgente: cliente parado na fila há 15 min ou mais (e o
// spam para conferir). Conversas sem resposta e retornos ficam com cada agente.
const URGENTE_ADMIN_MIN = 15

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

  const admin = auth.role === "ADMIN"
  const limiteUrgente = agora.getTime() - URGENTE_ADMIN_MIN * 60_000
  const filaVisivel = admin ? fila.filter((c) => c.waitingAgentSince && c.waitingAgentSince.getTime() <= limiteUrgente) : fila
  const retornosVisiveis = admin ? [] : retornos
  const limite = agora.getTime() - ESPERA_RESPOSTA_MIN * 60_000
  const semResposta = admin ? [] : minhas
    .filter((c) => c.messages[0]?.direction === MessageDirection.INBOUND && c.messages[0].createdAt.getTime() <= limite)
    .sort((a, b) => a.messages[0].createdAt.getTime() - b.messages[0].createdAt.getTime())

  // Férias coletivas (fora do modo teste): a fila é do MAX, que já atendeu e agendou o retorno
  // para a volta. A faixa mostra isso em vez de alarme de atraso.
  const ferias = await feriasAtuais(agora).catch(() => null)
  const voltaFerias = ferias && !ferias.teste ? datasDasFerias(ferias).volta : null
  const minutos = (d: Date | null | undefined) => (d ? Math.max(0, Math.round((agora.getTime() - d.getTime()) / 60_000)) : 0)

  return NextResponse.json({
    atendimento: { total: filaVisivel.length, maisAntigoMin: minutos(filaVisivel[0]?.waitingAgentSince), contactId: filaVisivel[0]?.id ?? null },
    resposta: { total: semResposta.length, maisAntigoMin: minutos(semResposta[0]?.messages[0]?.createdAt), contactId: semResposta[0]?.id ?? null },
    retornos: { total: retornosVisiveis.length, maisAntigoMin: minutos(retornosVisiveis[0]?.dueAt), contactId: retornosVisiveis[0]?.contactId ?? null },
    spam,
    ferias: voltaFerias ? { volta: voltaFerias, naFila: fila.length } : null,
  })
}
