import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { requireSession, isErrorResponse } from "@/lib/auth"
import { avisarPropostaDePrazo, avisarTarefaConcluida, avisarTarefaEditada } from "@/lib/gerenteVirtual"

export const dynamic = "force-dynamic"

// A pessoa responsável dá o "ciente" ou conclui. CONCLUIR exige feedback escrito.
export async function POST(request: NextRequest, ctx: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const auth = await requireSession(request)
  if (isErrorResponse(auth)) return auth
  const { id } = await ctx.params
  const c = (await request.json().catch(() => null)) as { acao?: unknown; feedback?: unknown; prazoProposto?: unknown; justificativa?: unknown } | null
  const t = await prisma.tarefa.findUnique({ where: { id } })
  if (!t || t.paraUserId !== auth.id) return NextResponse.json({ erro: "Tarefa não encontrada." }, { status: 404 })
  if (t.concluidaAt) return NextResponse.json({ erro: "Esta tarefa já foi concluída." }, { status: 409 })
  if (c?.acao === "ciente") {
    await prisma.tarefa.updateMany({ where: { id, cienteAt: null }, data: { cienteAt: new Date() } })
    return NextResponse.json({ ok: true })
  }
  if (c?.acao === "propor") {
    if (t.propostaStatus) return NextResponse.json({ erro: "Você já pediu outro prazo para esta tarefa." }, { status: 409 })
    const proposto = typeof c.prazoProposto === "string" ? new Date(c.prazoProposto) : null
    const just = typeof c.justificativa === "string" ? c.justificativa.trim() : ""
    if (!proposto || Number.isNaN(proposto.getTime())) return NextResponse.json({ erro: "Informe o novo prazo (data e hora)." }, { status: 400 })
    if (proposto.getTime() <= Math.max(t.prazoEm.getTime(), Date.now())) return NextResponse.json({ erro: "O novo prazo precisa ser depois do prazo atual." }, { status: 400 })
    if (proposto.getTime() > Date.now() + 60 * 86_400_000) return NextResponse.json({ erro: "O novo prazo pode ser de até 60 dias." }, { status: 400 })
    if (just.length < 10) return NextResponse.json({ erro: "Explique o motivo do novo prazo (mínimo 10 caracteres)." }, { status: 400 })
    const agora = new Date()
    const m = await prisma.tarefa.updateMany({
      where: { id, propostaStatus: null, concluidaAt: null },
      data: { prazoProposto: proposto, justificativa: just.slice(0, 300), propostaEm: agora, propostaStatus: "PENDENTE", cienteAt: t.cienteAt ?? agora },
    })
    if (m.count === 0) return NextResponse.json({ erro: "Não foi possível registrar o pedido." }, { status: 409 })
    await avisarPropostaDePrazo(id, auth.name, t.titulo, t.prazoEm, proposto, just.slice(0, 300))
    return NextResponse.json({ ok: true })
  }
  if (c?.acao === "concluir") {
    const feedback = typeof c.feedback === "string" ? c.feedback.trim() : ""
    if (feedback.length < 10) return NextResponse.json({ erro: "Para concluir, escreva o feedback: o que foi feito e o resultado (mínimo 10 caracteres)." }, { status: 400 })
    const agora = new Date()
    const m = await prisma.tarefa.updateMany({ where: { id, concluidaAt: null }, data: { concluidaAt: agora, feedback: feedback.slice(0, 1000), cienteAt: t.cienteAt ?? agora } })
    if (m.count > 0) await avisarTarefaConcluida(id, t.criadaPorId, auth.name, t.titulo, feedback.slice(0, 1000), agora.getTime() <= t.prazoEm.getTime())
    return NextResponse.json({ ok: true })
  }
  return NextResponse.json({ erro: "Pedido inválido." }, { status: 400 })
}

// Administrador EDITA uma tarefa em aberto (título, detalhes e/ou prazo). A pessoa é avisada
// do que mudou. Se o PRAZO mudou, ela precisa aceitar de novo (ou propor outro) e a contagem
// de atraso recomeça.
export async function PATCH(request: NextRequest, ctx: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const auth = await requireSession(request)
  if (isErrorResponse(auth)) return auth
  if (auth.role !== "ADMIN") return NextResponse.json({ erro: "Só o administrador edita tarefas." }, { status: 403 })
  const { id } = await ctx.params
  const c = (await request.json().catch(() => null)) as { titulo?: unknown; detalhes?: unknown; prazoEm?: unknown } | null
  const t = await prisma.tarefa.findUnique({ where: { id } })
  if (!t) return NextResponse.json({ erro: "Tarefa não encontrada." }, { status: 404 })
  if (t.concluidaAt) return NextResponse.json({ erro: "Esta tarefa já foi concluída e não pode mais ser editada." }, { status: 409 })

  const data: Record<string, unknown> = {}
  const mudancas: string[] = []
  let prazoNovo: Date | null = null
  if (typeof c?.titulo === "string") {
    const titulo = c.titulo.trim()
    if (titulo.length < 3 || titulo.length > 120) return NextResponse.json({ erro: "Escreva o título da tarefa (3 a 120 caracteres)." }, { status: 400 })
    if (titulo !== t.titulo) { data.titulo = titulo; mudancas.push(`novo título “${titulo}”`) }
  }
  if (typeof c?.detalhes === "string") {
    const detalhes = c.detalhes.trim().slice(0, 1000)
    if (detalhes !== (t.detalhes ?? "")) { data.detalhes = detalhes || null; mudancas.push(detalhes ? `detalhes atualizados: ${detalhes.length > 160 ? `${detalhes.slice(0, 160)}…` : detalhes}` : "detalhes removidos") }
  }
  if (typeof c?.prazoEm === "string" && c.prazoEm) {
    const prazo = new Date(c.prazoEm)
    if (Number.isNaN(prazo.getTime())) return NextResponse.json({ erro: "Prazo inválido." }, { status: 400 })
    if (Math.abs(prazo.getTime() - t.prazoEm.getTime()) >= 60_000) {
      if (prazo.getTime() < Date.now() - 60_000) return NextResponse.json({ erro: "O prazo precisa ser no futuro." }, { status: 400 })
      data.prazoEm = prazo; prazoNovo = prazo
      mudancas.push("prazo alterado")
      // Prazo novo: a pessoa aceita de novo; pedido de prazo anterior e cobranças recomeçam.
      Object.assign(data, { cienteAt: null, propostaStatus: null, prazoProposto: null, justificativa: null, propostaEm: null, decididaEm: null, notaDecisao: null, avisadaAt: null, escaladaEm: null })
    }
  }
  if (mudancas.length === 0) return NextResponse.json({ ok: true, semMudancas: true })
  data.editadaEm = new Date()
  const m = await prisma.tarefa.updateMany({ where: { id, concluidaAt: null }, data })
  if (m.count === 0) return NextResponse.json({ erro: "A tarefa foi concluída agora há pouco e não pode mais ser editada." }, { status: 409 })
  await avisarTarefaEditada(t.paraUserId, id, (data.titulo as string | undefined) ?? t.titulo, auth.name, mudancas, prazoNovo)
  return NextResponse.json({ ok: true })
}

// Administrador cancela (apaga) uma tarefa.
export async function DELETE(request: NextRequest, ctx: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const auth = await requireSession(request)
  if (isErrorResponse(auth)) return auth
  if (auth.role !== "ADMIN") return NextResponse.json({ erro: "Só o administrador cancela tarefas." }, { status: 403 })
  const { id } = await ctx.params
  await prisma.tarefa.deleteMany({ where: { id } })
  return NextResponse.json({ ok: true })
}
