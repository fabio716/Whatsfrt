import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { requireAdmin, isErrorResponse } from "@/lib/auth"
import { getAtendenteConfig } from "@/lib/atendenteVirtual"
import { activeProvider } from "@/lib/whatsapp"
import { CATALOGO, ROTULOS, arquivoDe, opcaoDe } from "@/lib/max/figurinhas"

export const dynamic = "force-dynamic"

// Seção MAX do painel: liga/desliga, lista de teste, teto por conversa e cada figurinha. Só admin.
async function estado() {
  const cfg = await getAtendenteConfig()
  const desde = new Date(Date.now() - 30 * 86_400_000)
  const [porFigurinha, recentes] = await Promise.all([
    prisma.maxFigurinhaEnvio.groupBy({ by: ["expressao", "estado"], where: { createdAt: { gt: desde } }, _count: { _all: true } }),
    prisma.maxFigurinhaEnvio.findMany({ orderBy: { createdAt: "desc" }, take: 15, select: { id: true, expressao: true, estado: true, animada: true, createdAt: true, contactId: true } }),
  ])
  const nomes = new Map((await prisma.contact.findMany({ where: { id: { in: [...new Set(recentes.map((r) => r.contactId))] } }, select: { id: true, name: true } })).map((c) => [c.id, c.name]))
  const conta = (id: string, estados: string[]) => porFigurinha.filter((p) => p.expressao === id && estados.includes(p.estado)).reduce((s, p) => s + p._count._all, 0)
  return {
    ativo: cfg.maxAtivo,
    numerosTeste: cfg.maxNumerosTeste,
    porConversa: cfg.maxPorConversa,
    assistenteLigado: cfg.ativoNoite || cfg.ativoAlmoco,
    provedorOk: activeProvider() !== "evolution", // Z-API e Meta enviam figurinha; Evolution não
    intervaloGlobal: CATALOGO.intervaloGlobalSegundos,
    figurinhas: CATALOGO.expressoes.map((r) => ({
      id: r.id, nome: ROTULOS[r.id]?.nome ?? r.id, quando: ROTULOS[r.id]?.quando ?? "", arquivo: arquivoDe(r),
      ...opcaoDe(cfg, r.id),
      maximoPorConversa: r.frequencia.maximoPorConversa,
      bloqueiaEmDelicado: r.restricoes.bloquearEmAssuntoDelicado,
      exigePedido: r.restricoes.exigePedidoConfirmado,
      enviadas30d: conta(r.id, ["ENVIADA"]),
      problemas30d: conta(r.id, ["FALHOU", "INCERTA"]),
    })),
    recentes: recentes.map((r) => ({ id: r.id, figurinha: ROTULOS[r.expressao]?.nome ?? r.expressao, estado: r.estado, animada: r.animada, quando: r.createdAt.toISOString(), contato: nomes.get(r.contactId) ?? "Contato" })),
  }
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdmin(request)
  if (isErrorResponse(auth)) return auth
  return NextResponse.json(await estado())
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdmin(request)
  if (isErrorResponse(auth)) return auth
  const c = (await request.json().catch(() => null)) as { ativo?: unknown; numerosTeste?: unknown; porConversa?: unknown; figurinhas?: unknown } | null
  if (!c) return NextResponse.json({ erro: "Dados inválidos." }, { status: 400 })
  const porConversa = Number(c.porConversa)
  if (!Number.isInteger(porConversa) || porConversa < 0 || porConversa > 6) return NextResponse.json({ erro: "O máximo de figurinhas por conversa deve ficar entre 0 e 6." }, { status: 400 })
  const numerosTeste = (typeof c.numerosTeste === "string" ? c.numerosTeste : "").replace(/[^\d,;\s()+-]/g, "").trim().slice(0, 500)
  // Só ids do catálogo entram na configuração (lista fechada).
  const entrada = (c.figurinhas && typeof c.figurinhas === "object" ? c.figurinhas : {}) as Record<string, { ativa?: unknown; animada?: unknown }>
  const maxConfig: Record<string, { ativa: boolean; animada: boolean }> = {}
  for (const r of CATALOGO.expressoes) maxConfig[r.id] = { ativa: entrada[r.id]?.ativa !== false, animada: entrada[r.id]?.animada === true }
  const user = await prisma.user.findUnique({ where: { id: auth.id }, select: { name: true } })
  await getAtendenteConfig()
  await prisma.atendenteVirtualConfig.update({
    where: { id: "main" },
    data: { maxAtivo: c.ativo === true, maxNumerosTeste: numerosTeste, maxPorConversa: porConversa, maxConfig, updatedBy: user?.name ?? null },
  })
  return NextResponse.json(await estado())
}
