import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { requireAdmin, isErrorResponse } from "@/lib/auth"
import { getAtendenteConfig } from "@/lib/atendenteVirtual"
import { cuponsCitados, cuponsDaLoja, limparCacheOrbita, orbitaLigada } from "@/lib/orbita"
import { avisoFixoDeFerias, datasDasFerias, diaDeBrasilia, feriasCadastradas, limparCacheFerias, paraCampoData } from "@/lib/ferias"

export const dynamic = "force-dynamic"

// Férias coletivas: datas, cupons que o assistente pode oferecer e resumo diário. Só admin.
async function estado() {
  limparCacheFerias()
  limparCacheOrbita() // o painel sempre confere a loja na hora
  const [cfg, f] = await Promise.all([getAtendenteConfig(), feriasCadastradas()])
  const agora = new Date()
  // Conferência dos cupons da escada na loja (só leitura). null = loja não ligada ou inacessível.
  const daLoja = orbitaLigada() ? await cuponsDaLoja(agora) : null
  const citados = daLoja ? cuponsCitados(cfg.feriasCupons, daLoja) : []
  return {
    loja: !orbitaLigada() ? "SEM_CHAVE" : daLoja ? "OK" : "FALHOU",
    cuponsNaEscada: citados.map((c) => ({ codigo: c.codigo, beneficio: c.beneficio, vale: c.vale, motivo: c.motivo })),
    cuponsForaDaEscada: (daLoja ?? []).filter((c) => c.vale && !citados.includes(c)).map((c) => ({ codigo: c.codigo, beneficio: c.beneficio })),
    inicio: cfg.feriasInicio ? paraCampoData(cfg.feriasInicio) : "",
    volta: cfg.feriasVolta ? paraCampoData(cfg.feriasVolta) : "",
    cupons: cfg.feriasCupons,
    resumo: cfg.feriasResumo,
    assistenteLigado: cfg.ativoNoite || cfg.ativoAlmoco,
    modoTeste: Boolean(cfg.numerosTeste.trim()),
    situacao: !f ? "DESLIGADO" : agora < f.inicio ? "PROGRAMADO" : agora < f.volta ? "ATIVO" : "ENCERRADO",
    datas: f ? datasDasFerias(f) : null,
    avisoFixo: f ? avisoFixoDeFerias(f) : null,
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
  const c = (await request.json().catch(() => null)) as { inicio?: unknown; volta?: unknown; cupons?: unknown; resumo?: unknown } | null
  const txtInicio = typeof c?.inicio === "string" ? c.inicio.trim() : ""
  const txtVolta = typeof c?.volta === "string" ? c.volta.trim() : ""
  let inicio: Date | null = null
  let volta: Date | null = null
  if (txtInicio || txtVolta) {
    inicio = diaDeBrasilia(txtInicio); volta = diaDeBrasilia(txtVolta)
    if (!inicio || !volta) return NextResponse.json({ erro: "Informe as duas datas: o primeiro dia de férias e o dia da volta." }, { status: 400 })
    if (volta <= inicio) return NextResponse.json({ erro: "O dia da volta precisa ser depois do primeiro dia de férias." }, { status: 400 })
    if (volta.getTime() - inicio.getTime() > 60 * 86_400_000) return NextResponse.json({ erro: "O período máximo é de 60 dias." }, { status: 400 })
  }
  const cupons = (typeof c?.cupons === "string" ? c.cupons : "").replace(/\r\n?/g, "\n").trim().slice(0, 3000)
  const user = await prisma.user.findUnique({ where: { id: auth.id }, select: { name: true } })
  await getAtendenteConfig()
  await prisma.atendenteVirtualConfig.update({
    where: { id: "main" },
    data: { feriasInicio: inicio, feriasVolta: volta, feriasCupons: cupons, feriasResumo: c?.resumo !== false, updatedBy: user?.name ?? null },
  })
  return NextResponse.json(await estado())
}
