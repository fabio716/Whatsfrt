// ═══════════════════════════════════════════════════════════════════════════
// PROTEÇÃO DO NÚMERO — envio de IMAGEM / VÍDEO / ARQUIVO (artes).
// O texto já tinha freios (/api/messages/send); a mídia não tinha nenhum e a
// Meta bloqueou o número por 24 h depois de muitas artes enviadas à mão.
// O que mais derruba número: a MESMA arte para muitos clientes (parece disparo
// em massa), rajada de mídia e insistir em quem nunca respondeu.
// Redis fora do ar = deixa passar (fail-open), como o resto do anti-spam.
// ═══════════════════════════════════════════════════════════════════════════
import { createHash } from "crypto"
import { prisma } from "@/lib/prisma"
import { redis } from "@/lib/redis"
import { checkRateLimit } from "@/lib/rateLimit"
import { bloqueioSemConversa, checkColdOutreach, getDailyMessageCount } from "@/lib/antispam"

export const LIMITES_MIDIA = {
  porMinutoAgente: 10,     // texto + mídia juntos (mesma chave do envio de texto)
  midiaHoraAgente: 20,     // artes por pessoa por hora
  midiaHoraNumero: 60,     // artes do número inteiro (todas as pessoas) por hora
  mesmaArteClientes: 5,    // a MESMA arte para no máximo 5 clientes diferentes…
  mesmaArteJanelaH: 6,     // …a cada 6 horas
}

export type ResultadoProtecao = { ok: true } | { ok: false; erro: string; codigo: string; status: number }

export function idDaArte(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex").slice(0, 32)
}

const negar = (erro: string, codigo: string): ResultadoProtecao => ({ ok: false, erro, codigo, status: 429 })

// Confere TUDO antes de enviar. `artes` = identificadores das artes deste envio
// (hash do arquivo, ou o id da resposta rápida). `qtdMidias` = quantas mídias saem.
export async function conferirEnvioMidia(p: { agenteId: string; contatoId: string; artes: string[]; qtdMidias: number }): Promise<ResultadoProtecao> {
  const L = LIMITES_MIDIA
  const qtd = Math.max(0, p.qtdMidias) // 0 = resposta rápida só de texto (não conta nas artes por hora)

  // 1) Rajada: mesma chave do envio de texto (10 por minuto, somando tudo).
  const rajada = await checkRateLimit(`send-burst:${p.agenteId}`, L.porMinutoAgente, 60)
  if (!rajada.allowed) return negar(`Você enviou ${rajada.count} mensagens em menos de 1 minuto. Aguarde ${rajada.retryAfterSec}s — rajada de envio é o que faz o WhatsApp bloquear o número.`, "BURST_LIMIT")

  // 2a) Nunca escreveu para a FRT: proibido iniciar conversa (exceto lead do site com consentimento).
  const semConversa = await bloqueioSemConversa(p.contatoId)
  if (semConversa) return { ok: false, erro: semConversa, codigo: "SEM_CONVERSA", status: 403 }

  // 2) Cliente que nunca respondeu: não manda arte (a Meta trata como spam).
  const frio = await checkColdOutreach(p.contatoId)
  if (frio.isCold) return negar(`Esse cliente NUNCA respondeu e já recebeu ${frio.consecutiveOutbound} mensagens. Não envie arte: espere ele responder primeiro.`, "COLD_OUTREACH_RISK")

  // 3) Limite diário da pessoa (o mesmo do texto).
  const u = await prisma.user.findUnique({ where: { id: p.agenteId }, select: { dailyMessageLimit: true } })
  const limiteDia = u?.dailyMessageLimit ?? 0
  if (limiteDia > 0 && (await getDailyMessageCount(p.agenteId)) >= limiteDia) return negar(`Limite diário de mensagens atingido (${limiteDia}). Peça ao admin se precisar.`, "DAILY_LIMIT_REACHED")

  // 4) Mesma arte para muitos clientes diferentes (o maior risco de bloqueio).
  const janela = L.mesmaArteJanelaH * 3600
  const novas: string[] = []
  for (const arte of p.artes) {
    const marca = `arte:${arte}:${p.contatoId}`
    if (await redis.exists(marca)) continue // esse cliente já recebeu: reenviar não conta
    const jaForam = Number(await redis.get(`arte:${arte}`)) || 0
    if (jaForam >= L.mesmaArteClientes) {
      return negar(`Essa MESMA arte já foi enviada para ${jaForam} clientes diferentes nas últimas ${L.mesmaArteJanelaH} horas. Mandar a mesma imagem para muitos clientes é o que o WhatsApp entende como disparo em massa e BLOQUEIA o número. Use a Campanha (que envia devagar) ou espere algumas horas.`, "MESMA_ARTE")
    }
    novas.push(arte)
  }

  // 5) Quantidade de artes por hora: por pessoa e do número inteiro.
  const hora = Math.floor(Date.now() / 3_600_000)
  const chaveAgente = `midia-h:${p.agenteId}:${hora}`, chaveNumero = `midia-h:numero:${hora}`
  const [doAgente, doNumero] = await Promise.all([redis.get(chaveAgente), redis.get(chaveNumero)])
  if (qtd > 0 && (Number(doAgente) || 0) + qtd > L.midiaHoraAgente) return negar(`Você já enviou ${Number(doAgente) || 0} imagens/arquivos nesta hora (limite ${L.midiaHoraAgente}). Aguarde a próxima hora — muitas artes seguidas bloqueiam o número.`, "MIDIA_HORA_AGENTE")
  if (qtd > 0 && (Number(doNumero) || 0) + qtd > L.midiaHoraNumero) return negar(`A equipe toda já enviou ${Number(doNumero) || 0} imagens/arquivos nesta hora (limite do número: ${L.midiaHoraNumero}). Aguarde a próxima hora para proteger o número.`, "MIDIA_HORA_NUMERO")

  // Passou: registra (só agora, para tentativas negadas não contarem).
  await Promise.all([
    ...(qtd > 0 ? [
      redis.incrby(chaveAgente, qtd).then(() => redis.expire(chaveAgente, 3600)),
      redis.incrby(chaveNumero, qtd).then(() => redis.expire(chaveNumero, 3600)),
    ] : []),
    ...novas.map(async (arte) => {
      await redis.setex(`arte:${arte}:${p.contatoId}`, janela, "1")
      const n = await redis.incr(`arte:${arte}`)
      if (n === 1) await redis.expire(`arte:${arte}`, janela)
    }),
  ])
  return { ok: true }
}
