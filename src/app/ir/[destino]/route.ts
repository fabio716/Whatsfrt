import { NextRequest, NextResponse } from "next/server"
import { redis } from "@/lib/redis"

// Links curtos que o MAX manda quando o produto está sem estoque no site: levam direto para a
// loja da FRT no marketplace (o cliente não cai em concorrente). Lista FIXA: nada de redirecionar
// para endereço vindo de fora. Conta os cliques por dia (Redis, 90 dias) para o Boletim.
const DESTINOS: Record<string, string> = {
  ml: "https://www.mercadolivre.com.br/pagina/apap3759003",
  magalu: "https://www.magazineluiza.com.br/lojista/frtautomacaocomercialltdaepp/",
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ destino: string }> }) {
  const { destino } = await params
  const url = DESTINOS[destino]
  if (!url) return NextResponse.redirect("https://frtautomacao.com.br/", 302)
  const chave = `ir:${destino}:${new Date().toISOString().slice(0, 10)}`
  redis.incr(chave).then((n) => (n === 1 ? redis.expire(chave, 90 * 24 * 60 * 60) : 0)).catch(() => {})
  return NextResponse.redirect(url, 302)
}
