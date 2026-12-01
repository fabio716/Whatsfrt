// ═══════════════════════════════════════════════════════════════════════════
// Loja Órbita (site da FRT) — SÓ LEITURA, com a chave ORBITA_API_KEY do servidor.
//   • cupons públicos da loja: para conferir se o cupom da escada de férias vale;
//   • números de venda do dia: para o resumo diário das férias.
// Endereço fixo. Nenhum dado de cliente é lido nem guardado: cupom dirigido a
// clientes específicos (que traz nome e e-mail) é descartado na leitura.
// Sem chave, ou com a loja fora do ar, tudo devolve null e o sistema segue igual.
// ═══════════════════════════════════════════════════════════════════════════
const BASE = "https://dash.orbita.tools/api/v1/tenant/ecommerce"
const DEZ_MIN = 10 * 60 * 1000

export interface CupomLoja { codigo: string; beneficio: string; minimo: number; vale: boolean; motivo: string; restrito: boolean }
export interface VendasHoje { pedidos: number; receita: number; aguardandoPagamento: number }

let cacheCupons: { em: number; dados: CupomLoja[] | null } | null = null

export function limparCacheOrbita(): void { cacheCupons = null }

export function orbitaLigada(): boolean { return Boolean(process.env.ORBITA_API_KEY?.trim()) }

async function ler(caminho: string): Promise<unknown> {
  const chave = process.env.ORBITA_API_KEY?.trim()
  if (!chave) return null
  try {
    const r = await fetch(`${BASE}/${caminho}`, { signal: AbortSignal.timeout(10_000), headers: { authorization: `Bearer ${chave}` } })
    if (!r.ok) { console.error(`[órbita] ${caminho}: HTTP ${r.status}`); return null }
    return await r.json()
  } catch (e) {
    console.error(`[órbita] ${caminho}:`, e instanceof Error ? e.message : e)
    return null
  }
}

const reais = (centavos: number) => (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

// Converte um cupom da loja. null = dirigido a clientes/grupo específico (não é para oferecer).
export function lerCupom(bruto: unknown, agora: Date): CupomLoja | null {
  const c = bruto as {
    code?: unknown; label?: unknown; minSubtotalCents?: unknown; startsAt?: unknown; endsAt?: unknown
    maxUses?: unknown; uses?: unknown; isActive?: unknown; audience?: unknown; scope?: unknown; firstPurchaseOnly?: unknown
  }
  if (typeof c?.code !== "string" || !c.code.trim() || c.audience !== "all") return null
  const inicio = typeof c.startsAt === "string" ? new Date(c.startsAt) : null
  const fim = typeof c.endsAt === "string" ? new Date(c.endsAt) : null
  const motivo =
    c.isActive !== true ? "desligado na loja"
    : inicio && agora < inicio ? "ainda não começou"
    : fim && agora >= fim ? "vencido"
    : typeof c.maxUses === "number" && typeof c.uses === "number" && c.uses >= c.maxUses ? "esgotado"
    : ""
  const minimo = typeof c.minSubtotalCents === "number" ? c.minSubtotalCents : 0
  const extras = [
    minimo > 0 ? `pedido mínimo de ${reais(minimo)}` : "",
    c.firstPurchaseOnly === true ? "só na primeira compra" : "",
    c.scope !== "all" ? "só em parte dos produtos" : "",
  ].filter(Boolean)
  return {
    codigo: c.code.trim().toUpperCase().slice(0, 40),
    beneficio: [typeof c.label === "string" ? c.label.slice(0, 80) : "desconto", ...extras].join(", "),
    minimo, vale: !motivo, motivo, restrito: c.scope !== "all",
  }
}

// Cupons públicos da loja (cache de 10 min). null = sem chave ou loja inacessível.
export async function cuponsDaLoja(agora: Date = new Date()): Promise<CupomLoja[] | null> {
  // Leitura boa vale 10 min; falha vale 1 min (não martela a loja nem fica 10 min sem tentar de novo).
  if (cacheCupons && Date.now() - cacheCupons.em < (cacheCupons.dados ? DEZ_MIN : 60_000)) return cacheCupons.dados
  const r = (await ler("coupons")) as { items?: unknown } | null
  const dados = r && Array.isArray(r.items)
    ? r.items.map((i) => lerCupom(i, agora)).filter((c): c is CupomLoja => c !== null)
    : null
  cacheCupons = { em: Date.now(), dados }
  return dados
}

// Cupons da loja citados na escada de negociação (pelo código, como palavra inteira).
export function cuponsCitados(escada: string, cupons: CupomLoja[]): CupomLoja[] {
  const palavras = new Set(escada.toUpperCase().split(/[^A-Z0-9_-]+/).filter(Boolean))
  return cupons.filter((c) => palavras.has(c.codigo))
}

// Texto para a IA: situação, na loja, dos cupons da escada. "" se não houver o que dizer.
export async function situacaoDosCupons(escada: string): Promise<string> {
  if (!escada.trim()) return ""
  const cupons = await cuponsDaLoja()
  if (!cupons) return ""
  const citados = cuponsCitados(escada, cupons)
  if (citados.length === 0) return ""
  return citados.map((c) => c.vale ? `- ${c.codigo}: VALE na loja agora (${c.beneficio})` : `- ${c.codigo}: NÃO VALE (${c.motivo}) — não ofereça este cupom`).join("\n")
}

// Pedidos de hoje na loja: só números, sem dados de quem comprou.
export async function vendasDeHoje(): Promise<VendasHoje | null> {
  const r = (await ler("reports/overview")) as { today?: { orders?: unknown; revenueCents?: unknown; awaitingPayment?: { orders?: unknown } } } | null
  const t = r?.today
  if (!t || typeof t.orders !== "number") return null
  return {
    pedidos: t.orders,
    receita: typeof t.revenueCents === "number" ? t.revenueCents / 100 : 0,
    aguardandoPagamento: typeof t.awaitingPayment?.orders === "number" ? t.awaitingPayment.orders : 0,
  }
}
