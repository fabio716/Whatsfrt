import { NextRequest, NextResponse } from "next/server"
import { createHash, timingSafeEqual } from "node:crypto"
import { prisma } from "@/lib/prisma"
import { planoDaVolta, testarOferta } from "@/lib/horarioRetorno"

export const dynamic = "force-dynamic"

// Teste por COMANDO no servidor (sem tela): só quem está dentro do servidor consegue chamar,
// porque o cabeçalho é derivado do JWT_SECRET do próprio contêiner (nunca aparece na tela).
//  GET  → prévia do plano (quem receberia, com que horários). Não envia nada.
//  POST { telefone } → teste interno: manda a oferta só para esse número da equipe.
function autorizado(req: NextRequest): boolean {
  const segredo = process.env.JWT_SECRET
  const recebido = req.headers.get("x-interno") ?? ""
  if (!segredo || !recebido) return false
  const esperado = createHash("sha256").update(`${segredo}:volta`).digest("hex")
  return recebido.length === esperado.length && timingSafeEqual(Buffer.from(recebido), Buffer.from(esperado))
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  if (!autorizado(req)) return NextResponse.json({ erro: "não autorizado" }, { status: 401 })
  const plano = await planoDaVolta()
  return NextResponse.json({
    total: plano.length,
    plano: plano.map((p) => ({ cliente: p.cliente.split(/\s+/)[0], responsavel: p.dono, urgente: p.urgente, via: p.via, horarios: p.horariosTexto })),
  })
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  if (!autorizado(req)) return NextResponse.json({ erro: "não autorizado" }, { status: 401 })
  let body: { telefone?: unknown }
  try { body = await req.json() } catch { return NextResponse.json({ erro: "pedido inválido" }, { status: 400 }) }
  const admin = await prisma.user.findFirst({ where: { role: "ADMIN", isActive: true }, orderBy: { createdAt: "asc" }, select: { id: true } })
  if (!admin) return NextResponse.json({ erro: "nenhum administrador ativo" }, { status: 409 })
  const r = await testarOferta(typeof body.telefone === "string" ? body.telefone : "", admin.id)
  return NextResponse.json(r, { status: r.ok ? 200 : 409 })
}
