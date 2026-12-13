import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { requireSession, requireAdmin, isErrorResponse } from "@/lib/auth"
import { activeProvider } from "@/lib/whatsapp"
import { TREINO_VERSAO, provaCorreta } from "@/lib/treinamentoMeta"

export const dynamic = "force-dynamic"

// Conclusão do treinamento do WhatsApp oficial: uma linha por pessoa em
// ai_knowledge (id "treino_meta_<versão>:<userId>") — sem tabela nova.
const PREFIXO = `treino_meta_${TREINO_VERSAO}:`

interface Registro { concluidoEm: string; erros: number }

function ler(content: string | null | undefined): Registro | null {
  try {
    const r = JSON.parse(content || "null") as Partial<Registro> | null
    return r && typeof r.concluidoEm === "string" ? { concluidoEm: r.concluidoEm, erros: Number(r.erros) || 0 } : null
  } catch {
    return null
  }
}

// GET — minha situação; ?todos=1 (admin) — situação da equipe.
export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireSession(request)
  if (isErrorResponse(auth)) return auth

  if (new URL(request.url).searchParams.get("todos") === "1") {
    if (auth.role !== "ADMIN") return NextResponse.json({ error: "Só o administrador" }, { status: 403 })
    const [usuarios, registros] = await Promise.all([
      prisma.user.findMany({ where: { isActive: true }, select: { id: true, name: true, role: true }, orderBy: { name: "asc" } }),
      prisma.aiKnowledge.findMany({ where: { id: { startsWith: PREFIXO } }, select: { id: true, content: true } }),
    ])
    const porUsuario = new Map(registros.map((r) => [r.id.slice(PREFIXO.length), ler(r.content)]))
    return NextResponse.json({
      equipe: usuarios.map((u) => ({ ...u, registro: porUsuario.get(u.id) ?? null })),
    })
  }

  const r = await prisma.aiKnowledge.findUnique({ where: { id: PREFIXO + auth.id }, select: { content: true } })
  const registro = ler(r?.content)
  return NextResponse.json({
    nome: auth.name,
    // Obrigatório para a equipe enquanto a API oficial estiver ativa.
    obrigatorio: activeProvider() === "meta" && auth.role === "AGENT" && !registro,
    registro,
  })
}

// POST — conclui: o servidor confere a prova final antes de gravar.
export async function POST(request: NextRequest): Promise<NextResponse> {
  const auth = await requireSession(request)
  if (isErrorResponse(auth)) return auth
  const b = (await request.json().catch(() => null)) as { respostas?: unknown; frase?: unknown; erros?: unknown } | null
  if (!provaCorreta(b?.respostas, b?.frase)) return NextResponse.json({ error: "Respostas ou frase final não conferem. Refaça a última etapa." }, { status: 400 })
  const registro: Registro = { concluidoEm: new Date().toISOString(), erros: Math.max(0, Math.min(999, Math.round(Number(b?.erros) || 0))) }
  await prisma.aiKnowledge.upsert({
    where: { id: PREFIXO + auth.id },
    create: { id: PREFIXO + auth.id, content: JSON.stringify(registro), updatedBy: auth.id },
    update: { content: JSON.stringify(registro), updatedBy: auth.id },
  })
  return NextResponse.json({ registro })
}

// DELETE ?userId= — administrador pede para a pessoa refazer.
export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdmin(request)
  if (isErrorResponse(auth)) return auth
  const userId = new URL(request.url).searchParams.get("userId") ?? ""
  if (!userId) return NextResponse.json({ error: "Informe a pessoa" }, { status: 400 })
  await prisma.aiKnowledge.deleteMany({ where: { id: PREFIXO + userId } })
  return NextResponse.json({ ok: true })
}
