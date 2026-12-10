import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { requireAdmin, isErrorResponse } from "@/lib/auth"
import { filaDoRodizio } from "@/lib/atendenteVirtual"
import { MARCA_LEAD, MARCA_PROPOSTA } from "@/lib/leadSite"

export const dynamic = "force-dynamic"

// Painel do admin: ordem do rodízio (com a próxima) e os últimos clientes do site
// (para quem foi e o que a vendedora fez). Só leitura. Só admin.
export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdmin(request)
  if (isErrorResponse(auth)) return auth
  const [rodizio, envios] = await Promise.all([
    filaDoRodizio(),
    prisma.contactReminder.findMany({
      where: { OR: [{ note: { startsWith: MARCA_LEAD } }, { note: { startsWith: MARCA_PROPOSTA } }] },
      orderBy: { createdAt: "desc" }, take: 25,
      select: {
        id: true, createdAt: true, dueAt: true, cienteAt: true, doneAt: true, relato: true, note: true,
        user: { select: { name: true } }, contact: { select: { id: true, name: true } },
      },
    }),
  ])
  return NextResponse.json({
    fila: rodizio.fila.map((v) => ({ nome: v.name, ausente: v.ausente, proxima: v.id === rodizio.proximaId })),
    envios: envios.map((e) => ({
      id: e.id,
      quando: e.createdAt.toISOString(),
      tipo: e.note.startsWith(MARCA_PROPOSTA) ? "proposta" : "agora",
      cliente: e.contact.name, contactId: e.contact.id,
      vendedora: e.user.name,
      situacao: e.doneAt && e.relato?.startsWith("Transferido") ? "transferiu"
        : e.doneAt && e.relato?.startsWith("Sem resposta") ? "sem_resposta"
        : e.doneAt ? "concluido"
        : e.cienteAt ? "atendeu" : "aguardando",
      detalhe: e.relato ?? "",
    })),
  })
}
