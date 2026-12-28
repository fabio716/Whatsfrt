import { NextRequest, NextResponse } from "next/server"
import { MessageDirection } from "@/generated/prisma/enums"
import { requireAdmin, isErrorResponse } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { redis } from "@/lib/redis"
import { listarConversas } from "@/lib/siteChat"
import { MARCA_RETORNO, resumoAvaliacoesWhats } from "@/lib/atendenteVirtual"

export const dynamic = "force-dynamic"

// Boletim do MAX: o que ele fez no período (7, 30 ou 90 dias). Só leitura. Só admin.
export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdmin(request)
  if (isErrorResponse(auth)) return auth
  const dias = [7, 30, 90].find((d) => d === Number(request.nextUrl.searchParams.get("dias"))) ?? 30
  const agora = new Date()
  const desde = new Date(agora.getTime() - dias * 24 * 60 * 60 * 1000)

  // WhatsApp: conversas em que o MAX respondeu.
  const doMax = await prisma.message.findMany({
    where: { viaAtendente: true, direction: MessageDirection.OUTBOUND, createdAt: { gte: desde } },
    select: { contactId: true, createdAt: true },
  })
  const primeiraDoMax = new Map<string, Date>()
  for (const m of doMax) {
    const p = primeiraDoMax.get(m.contactId)
    if (!p || m.createdAt < p) primeiraDoMax.set(m.contactId, m.createdAt)
  }
  const contatos = [...primeiraDoMax.keys()]
  // Precisou de pessoa: alguém da equipe escreveu para o cliente DEPOIS do MAX (sem contar transmissão).
  const humanos = contatos.length
    ? await prisma.message.findMany({
        where: { contactId: { in: contatos }, direction: MessageDirection.OUTBOUND, viaAtendente: false, isBroadcast: false, agentId: { not: null }, createdAt: { gte: desde } },
        select: { contactId: true, createdAt: true },
      })
    : []
  const comEquipe = new Set(humanos.filter((h) => h.createdAt > (primeiraDoMax.get(h.contactId) ?? agora)).map((h) => h.contactId))

  const retornos = await prisma.contactReminder.findMany({
    where: { note: { startsWith: MARCA_RETORNO }, createdAt: { gte: desde } },
    select: { dueAt: true, doneAt: true, note: true },
  })

  const site = (await listarConversas(2000)).filter((c) => c.fim >= desde.getTime())
  const avalSite = site.filter((c) => c.avaliacao)
  const [whatsAval, transcritos] = await Promise.all([resumoAvaliacoesWhats().catch(() => null), redis.keys("av:transc:*").catch(() => [])])

  return NextResponse.json({
    dias,
    whats: {
      conversas: contatos.length,
      respostas: doMax.length,
      semEquipe: contatos.length - comEquipe.size,
      comEquipe: comEquipe.size,
      audiosTranscritos: transcritos.filter((k) => !k.startsWith("av:transc:dia:")).length,
    },
    retornos: {
      total: retornos.length,
      feitos: retornos.filter((r) => r.doneAt).length,
      atrasados: retornos.filter((r) => !r.doneAt && r.dueAt < agora).length,
      pendentes: retornos.filter((r) => !r.doneAt && r.dueAt >= agora).length,
      urgentes: retornos.filter((r) => /URGENTE/i.test(r.note)).length,
    },
    site: {
      conversas: site.length,
      cupom: site.filter((c) => c.cupom).length,
      proposta: site.filter((c) => c.proposta).length,
      avaliacoes: avalSite.length,
      resolveu: avalSite.filter((c) => c.avaliacao!.resolveu === "sim").length,
      parte: avalSite.filter((c) => c.avaliacao!.resolveu === "parte").length,
      nao: avalSite.filter((c) => c.avaliacao!.resolveu === "nao").length,
      supermax: avalSite.filter((c) => c.avaliacao!.nota === "super").length,
    },
    avaliacaoWhats: whatsAval,
  })
}
