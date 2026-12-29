import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { requireSession, isErrorResponse } from "@/lib/auth"
import { reservasAbertas } from "@/lib/horarioRetorno"

export const dynamic = "force-dynamic"

// Agenda de retornos: o administrador vê TODOS os retornos ainda não feitos, de toda a equipe;
// o agente vê só os SEUS. Em ordem de horário — os atrasados primeiro. Só leitura.
// "escolhendo" = o cliente recebeu 3 horários e ainda não respondeu qual prefere.
export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireSession(request)
  if (isErrorResponse(auth)) return auth

  const pendentes = await prisma.contactReminder.findMany({
    where: { doneAt: null, contact: { deletedAt: null }, ...(auth.role === "ADMIN" ? {} : { userId: auth.id }) },
    orderBy: { dueAt: "asc" },
    take: 1000,
    select: {
      id: true, dueAt: true, note: true,
      user: { select: { id: true, name: true } },
      contact: { select: { id: true, name: true, empresa: true, cidade: true } },
    },
  })

  const escolhendo = await reservasAbertas().catch(() => ({} as Record<string, string[]>))
  return NextResponse.json({
    agora: new Date().toISOString(),
    admin: auth.role === "ADMIN",
    retornos: pendentes.map((r) => ({
      id: r.id,
      quando: r.dueAt.toISOString(),
      nota: r.note.trim().slice(0, 600),
      viaMax: r.note.trim().startsWith("🤖"),
      urgente: /URGENTE/i.test(r.note),
      responsavelId: r.user.id,
      responsavel: r.user.name,
      contactId: r.contact.id,
      cliente: r.contact.name,
      empresa: r.contact.empresa,
      cidade: r.contact.cidade,
      escolhendo: escolhendo[r.id] ?? null,
    })),
  })
}
