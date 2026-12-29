import { NextRequest, NextResponse } from "next/server"
import { requireAdmin, isErrorResponse } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { auditarRetornos, hojeBR, resumirPorAgente } from "@/lib/auditoriaRetornos"

export const dynamic = "force-dynamic"

// Auditoria dos retornos: ?dia=AAAA-MM-DD&agente=<id>&de=<hora>&ate=<hora>. Só admin, só leitura.
export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdmin(request)
  if (isErrorResponse(auth)) return auth
  const q = request.nextUrl.searchParams
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(q.get("dia") ?? "") ? q.get("dia")! : hojeBR()
  const hora = (v: string | null) => (v !== null && v !== "" && Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 23 ? Number(v) : undefined)
  const linhas = await auditarRetornos(dia, { agenteId: q.get("agente") || undefined, deHora: hora(q.get("de")), ateHora: hora(q.get("ate")) })
  const agentes = await prisma.user.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } })
  return NextResponse.json({ dia, linhas, resumo: resumirPorAgente(linhas), agentes })
}
