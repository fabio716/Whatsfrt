import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { requireAdmin, isErrorResponse } from "@/lib/auth"
import { testarEmail } from "@/lib/email"

export const dynamic = "force-dynamic"

// Botão "Enviar e-mail de teste" (Copiloto): manda para o e-mail do próprio admin. Só admin.
export async function POST(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdmin(request)
  if (isErrorResponse(auth)) return auth
  const eu = await prisma.user.findUnique({ where: { id: auth.id }, select: { email: true, emailAvisos: true } })
  if (!eu?.email) return NextResponse.json({ erro: "Seu usuário está sem e-mail." }, { status: 400 })
  const para = eu.emailAvisos || eu.email
  const erro = await testarEmail(para)
  // 422 (e não 502): o nginx troca respostas 5xx pela página dele e a tela perdia o motivo.
  if (erro) return NextResponse.json({ erro }, { status: 422 })
  return NextResponse.json({ ok: true, para })
}
