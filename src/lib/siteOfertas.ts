// ═══════════════════════════════════════════════════════════════════════════
// Ofertas do MAX no site (cadastro do Copiloto). Guardadas como JSON em
// ai_knowledge (id max_site_ofertas) — sem mudança no banco.
//   • Cupom: código, desconto, produtos, validade.
//   • Frete grátis: sim/não + condição (automático no carrinho ou com cupom).
//   • Oferta para fechar agora: código e desconto, UMA vez por cliente, último recurso.
// ═══════════════════════════════════════════════════════════════════════════
export interface OfertaCupom { ativo: boolean; codigo: string; desconto: string; produtos: string; validade: string }
export interface OfertaFrete { ativo: boolean; condicao: string; codigo: string }
export interface OfertasSite { cupom: OfertaCupom; frete: OfertaFrete; fecharAgora: OfertaCupom; observacoes: string }

const vazioCupom = (): OfertaCupom => ({ ativo: false, codigo: "", desconto: "", produtos: "", validade: "" })
export const OFERTAS_VAZIAS = (): OfertasSite => ({ cupom: vazioCupom(), frete: { ativo: false, condicao: "", codigo: "" }, fecharAgora: vazioCupom(), observacoes: "" })

const txt = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").trim().slice(0, max) : "")
const codigo = (v: unknown) => txt(v, 30).toUpperCase().replace(/[^A-Z0-9_-]/g, "")
const data = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "")

function lerCupom(v: unknown): OfertaCupom {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>
  return { ativo: o.ativo === true, codigo: codigo(o.codigo), desconto: txt(o.desconto, 60), produtos: txt(o.produtos, 300), validade: data(o.validade) }
}

// Lê o que está gravado. Texto antigo (antes do cadastro por campos) vira "observações".
export function lerOfertas(bruto: string | null | undefined): OfertasSite {
  if (!bruto?.trim()) return OFERTAS_VAZIAS()
  try {
    const o = JSON.parse(bruto) as Record<string, unknown>
    const f = (o.frete && typeof o.frete === "object" ? o.frete : {}) as Record<string, unknown>
    return {
      cupom: lerCupom(o.cupom),
      frete: { ativo: f.ativo === true, condicao: txt(f.condicao, 200), codigo: codigo(f.codigo) },
      fecharAgora: lerCupom(o.fecharAgora),
      observacoes: txt(o.observacoes, 1000),
    }
  } catch {
    return { ...OFERTAS_VAZIAS(), observacoes: bruto.trim().slice(0, 1000) }
  }
}

// Valida o que veio da tela. Devolve o erro em português, ou null.
export function conferirOfertas(o: OfertasSite): string | null {
  for (const [nome, c] of [["Cupom", o.cupom], ["Oferta para fechar agora", o.fecharAgora]] as const) {
    if (!c.ativo) continue
    if (!c.codigo || c.codigo.length < 4) return `${nome}: informe o código do cupom (como está na loja).`
    if (!c.desconto) return `${nome}: informe o desconto (ex.: 5% ou R$ 50).`
  }
  if (o.cupom.ativo && o.fecharAgora.ativo && o.cupom.codigo === o.fecharAgora.codigo) return "O cupom da oferta para fechar agora precisa ser diferente do cupom normal."
  if (o.frete.ativo && !o.frete.condicao) return "Frete grátis: escreva a condição (ex.: em toda a loja, ou acima de R$ 1.000)."
  return null
}

function vencido(validade: string, agora: Date): boolean {
  return Boolean(validade) && new Date(agora.getTime() - 3 * 3600_000).toISOString().slice(0, 10) > validade
}

const dataBr = (v: string) => (v ? v.split("-").reverse().join("/") : "")

// Texto para a IA. "fecharAgoraUsada" = este cliente já recebeu a oferta final.
export function ofertasParaIa(o: OfertasSite, fecharAgoraUsada: boolean, agora: Date = new Date()): { texto: string; codigos: string[] } {
  const linhas: string[] = [], codigos: string[] = []
  if (o.cupom.ativo && !vencido(o.cupom.validade, agora)) {
    linhas.push(`1) CUPOM ${o.cupom.codigo}: ${o.cupom.desconto} de desconto${o.cupom.produtos ? ` em: ${o.cupom.produtos}` : " em toda a loja"}${o.cupom.validade ? ` (válido até ${dataBr(o.cupom.validade)})` : ""}. Usa-se no carrinho.`)
    codigos.push(o.cupom.codigo)
  }
  if (o.frete.ativo) {
    linhas.push(`2) FRETE GRÁTIS: ${o.frete.condicao}${o.frete.codigo ? ` — com o cupom ${o.frete.codigo}` : " — aplicado automaticamente no carrinho (sem cupom)"}.`)
    if (o.frete.codigo) codigos.push(o.frete.codigo)
  }
  if (o.fecharAgora.ativo && !vencido(o.fecharAgora.validade, agora)) {
    if (fecharAgoraUsada) linhas.push("3) OFERTA PARA FECHAR AGORA: já usada com este cliente — NÃO ofereça de novo.")
    else {
      linhas.push(`3) OFERTA PARA FECHAR AGORA (a carta final, exclusiva e única para este cliente): CUPOM ${o.fecharAgora.codigo}: ${o.fecharAgora.desconto} de desconto${o.fecharAgora.produtos ? ` em: ${o.fecharAgora.produtos}` : ""}${o.fecharAgora.validade ? ` (válido até ${dataBr(o.fecharAgora.validade)})` : ""}. Só use DEPOIS das outras cartas, quando ele estiver quase desistindo; apresente como condição especial "só pra você, só agora".`)
      codigos.push(o.fecharAgora.codigo)
    }
  }
  if (o.observacoes) linhas.push(`OBSERVAÇÕES DA FRT: ${o.observacoes}`)
  return { texto: linhas.join("\n"), codigos }
}
