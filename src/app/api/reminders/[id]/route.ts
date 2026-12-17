import { NextRequest, NextResponse } from "next/server"
import { caiNoAlmoco, avisoAlmoco } from "@/lib/almoco"
import { prisma } from "@/lib/prisma"
import { requireSession, isErrorResponse } from "@/lib/auth"
import { redis } from "@/lib/redis"
import { isSafeFilename } from "@/lib/mediaStorage"

export const dynamic = "force-dynamic"

const CANAIS = ["WHATSAPP", "FRTWHATS", "TELEFONE", "EMAIL"]

// PATCH /api/reminders/[id] { done?: true, dueAt?: ISO } — concluir ou adiar.
// Só a dona do lembrete mexe nele.
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const auth = await requireSession(request)
  if (isErrorResponse(auth)) return auth
  const { id } = await params

  const lembrete = await prisma.contactReminder.findUnique({ where: { id }, select: { userId: true } })
  if (!lembrete || lembrete.userId !== auth.id) {
    return NextResponse.json({ error: "Lembrete não encontrado." }, { status: 404 })
  }

  let body: { done?: boolean; dueAt?: string; canal?: string; relato?: string; evidenciaUrl?: string }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return NextResponse.json({ error: "Corpo inválido" }, { status: 400 })
  }

  const data: {
    doneAt?: Date; dueAt?: Date; notifiedAt?: null; escalonadoAt?: null
    canal?: string; relato?: string; evidenciaUrl?: string; conferencia?: string; conferidaEm?: null; conferidaPorId?: null; conferenciaNota?: null
  } = {}
  if (body.done === true) {
    // Concluir exige dizer COMO foi e o que foi conversado; o administrador confere depois.
    const canal = typeof body.canal === "string" ? body.canal : ""
    const relato = typeof body.relato === "string" ? body.relato.trim() : ""
    if (!CANAIS.includes(canal)) return NextResponse.json({ error: "Informe por onde você falou com o cliente." }, { status: 400 })
    if (relato.length < 10) return NextResponse.json({ error: "Conte o que foi conversado (pelo menos 10 letras)." }, { status: 400 })
    // Print da última tela (onde a pessoa encerrou o atendimento): obrigatório, e precisa ser um
    // arquivo que ELA mesma enviou há pouco (não vale apontar para a imagem de outra pessoa).
    const nome = typeof body.evidenciaUrl === "string" && body.evidenciaUrl.startsWith("/api/media/") ? body.evidenciaUrl.slice("/api/media/".length) : ""
    if (!nome) return NextResponse.json({ error: "Anexe o print da última tela, onde você encerrou o atendimento." }, { status: 400 })
    if (!isSafeFilename(nome) || !/\.(png|jpe?g|gif|webp)$/i.test(nome) || (await redis.get(`retorno:evidencia:${nome}`)) !== auth.id) {
      return NextResponse.json({ error: "O print não é válido ou venceu. Anexe de novo." }, { status: 400 })
    }
    data.evidenciaUrl = body.evidenciaUrl
    data.doneAt = new Date()
    data.canal = canal
    data.relato = relato.slice(0, 500)
    data.conferencia = "PENDENTE"
    data.conferidaEm = null; data.conferidaPorId = null; data.conferenciaNota = null
  }
  if (body.dueAt) {
    const nova = new Date(body.dueAt)
    if (Number.isNaN(nova.getTime()) || nova.getTime() < Date.now() - 5 * 60_000) {
      return NextResponse.json({ error: "Escolha um horário daqui pra frente." }, { status: 400 })
    }
    const almoco = await caiNoAlmoco(nova)
    if (almoco) return NextResponse.json({ error: avisoAlmoco(almoco) }, { status: 400 })
    data.dueAt = nova
    data.notifiedAt = null // adiado: avisa de novo no novo horário
    data.escalonadoAt = null // novo prazo: o alerta de atraso volta a valer
  }
  if (Object.keys(data).length === 0) return NextResponse.json({ error: "Nada para alterar." }, { status: 400 })

  await prisma.contactReminder.update({ where: { id }, data })
  return NextResponse.json({ ok: true })
}

// DELETE /api/reminders/[id] — apagar (criou por engano).
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const auth = await requireSession(request)
  if (isErrorResponse(auth)) return auth
  const { id } = await params
  const r = await prisma.contactReminder.deleteMany({ where: { id, userId: auth.id } })
  if (r.count === 0) return NextResponse.json({ error: "Lembrete não encontrado." }, { status: 404 })
  return NextResponse.json({ ok: true })
}
