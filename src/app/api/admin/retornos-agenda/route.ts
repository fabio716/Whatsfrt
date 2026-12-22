import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { requireAdmin, isErrorResponse } from "@/lib/auth"

export const dynamic = "force-dynamic"

// Agenda de retornos (administrador): TODOS os retornos ainda não feitos, de toda a
// equipe, em ordem de horário — os atrasados primeiro. Só leitura.
export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdmin(request)
  if (isErrorResponse(auth)) return auth

  const pendentes = await prisma.contactReminder.findMany({
    where: { doneAt: null, contact: { deletedAt: null } },
    orderBy: { dueAt: "asc" },
    take: 1000,
    select: {
      id: true, dueAt: true, note: true,
      user: { select: { id: true, name: true } },
      contact: { select: { id: true, name: true, empresa: true, cidade: true } },
    },
  })

  return NextResponse.json({
    agora: new Date().toISOString(),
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
    })),
  })
}
