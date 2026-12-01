// ═══════════════════════════════════════════════════════════════════════════
// Férias coletivas. O administrador informa o primeiro dia de férias e o dia da
// VOLTA ao trabalho. Dentro do período:
//   • o assistente virtual atende sozinho (inclusive em "horário comercial");
//   • o gerente virtual fica pausado (ninguém é cobrado estando de férias);
//   • os retornos são agendados a partir da volta;
//   • o administrador recebe um resumo diário.
// Datas em horário de Brasília (UTC-3 fixo).
// ═══════════════════════════════════════════════════════════════════════════
import { prisma } from "@/lib/prisma"

export interface Ferias { inicio: Date; volta: Date; cupons: string; resumo: boolean }

const FUSO_MS = 3 * 60 * 60 * 1000
const DIAS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"]
let cache: { em: number; dados: Ferias | null } | null = null

export function limparCacheFerias(): void { cache = null }

// "2026-12-24" (dia de Brasília) → instante da meia-noite de Brasília. null se inválida.
export function diaDeBrasilia(txt: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(txt.trim())
  if (!m) return null
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]) + FUSO_MS)
  return Number.isNaN(d.getTime()) ? null : d
}

// Instante → "2026-12-24" no calendário de Brasília (para preencher o campo de data).
export function paraCampoData(d: Date): string {
  return new Date(d.getTime() - FUSO_MS).toISOString().slice(0, 10)
}

// Férias cadastradas (em curso ou futuras). null = não há.
export async function feriasCadastradas(): Promise<Ferias | null> {
  if (cache && Date.now() - cache.em < 30_000) return cache.dados
  const c = await prisma.atendenteVirtualConfig.findUnique({
    where: { id: "main" }, select: { feriasInicio: true, feriasVolta: true, feriasCupons: true, feriasResumo: true },
  })
  const dados = c?.feriasInicio && c.feriasVolta && c.feriasVolta > c.feriasInicio
    ? { inicio: c.feriasInicio, volta: c.feriasVolta, cupons: c.feriasCupons.trim(), resumo: c.feriasResumo }
    : null
  cache = { em: Date.now(), dados }
  return dados
}

// Férias EM CURSO neste instante. null = empresa funcionando normalmente.
export async function feriasAtuais(agora: Date = new Date()): Promise<Ferias | null> {
  const f = await feriasCadastradas()
  return f && agora >= f.inicio && agora < f.volta ? f : null
}

// Textos das datas: "24/12", "03/01" (último dia de férias) e "segunda-feira, 04/01" (volta).
export function datasDasFerias(f: Ferias): { de: string; ate: string; volta: string } {
  const dm = (d: Date) => { const l = new Date(d.getTime() - FUSO_MS); return `${String(l.getUTCDate()).padStart(2, "0")}/${String(l.getUTCMonth() + 1).padStart(2, "0")}` }
  const ultimo = new Date(f.volta.getTime() - 24 * 60 * 60 * 1000)
  const diaVolta = DIAS[new Date(f.volta.getTime() - FUSO_MS).getUTCDay()]
  return { de: dm(f.inicio), ate: dm(ultimo), volta: `${diaVolta}, ${dm(f.volta)}` }
}

// Aviso fixo (quando o assistente não puder conversar): férias, volta e envio dos pedidos.
export function avisoFixoDeFerias(f: Ferias): string {
  const d = datasDasFerias(f)
  return `Olá! 😊 A FRT Automação está em férias coletivas de ${d.de} a ${d.ate}. Voltamos em ${d.volta}.\n\n` +
    `🛒 O site continua recebendo pedidos normalmente, e o envio acontece a partir de ${d.volta}.\n\n` +
    `Deixe a sua mensagem por escrito (texto) aqui: a nossa equipe responde assim que voltar. Obrigado pela compreensão!`
}
