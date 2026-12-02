// ═══════════════════════════════════════════════════════════════════════════
// MAX — figurinhas do assistente virtual da FRT no WhatsApp.
//
// O catálogo (catalogo.json) e as regras vêm do pacote de integração do MAX:
// 12 expressões, cada uma com contexto, restrições e limite de frequência.
//
// Como funciona aqui:
//   1) A IA SUGERE no máximo uma figurinha por resposta (linha FIGURINHA do rodapé).
//   2) O sistema CONFERE a sugestão contra fatos que ele mesmo apura (setor, horário,
//      link na mensagem, data, primeira resposta) e contra o histórico de envios.
//      A IA nunca autoriza sozinha: o catálogo é a lista do que pode.
//   3) A figurinha sai DEPOIS do texto, é gravada no histórico e nunca é reenviada.
//
// Comemoração de venda só sai por comemorarPedido(), com pedido confirmado pelo
// sistema de pedidos. A IA não consegue disparar comemoração.
// ═══════════════════════════════════════════════════════════════════════════
import { readFile } from "node:fs/promises"
import path from "node:path"
import { prisma } from "@/lib/prisma"
import { redis } from "@/lib/redis"
import { MessageDirection, MessageStatus, type ChatStatus } from "@/generated/prisma/enums"
import { broadcast } from "@/lib/sse-emitter"
import { sendSticker } from "@/lib/whatsapp"
import { saveMediaBuffer, isSafeFilename } from "@/lib/mediaStorage"
import catalogoBruto from "./catalogo.json"

export interface RegraFigurinha {
  id: string
  figurinha: string
  contextos: string[]
  prioridade: number
  restricoes: { bloquearEmAssuntoDelicado: boolean; exigePedidoConfirmado: boolean; exigeConviteDoCliente: boolean; exigeLinkDisponivel: boolean }
  frequencia: { intervaloSegundos: number; maximoPorConversa: number }
  repeticao: { evitarConsecutiva: boolean; deduplicarPorPedido: boolean }
}

export const CATALOGO = catalogoBruto as { versao: number; intervaloGlobalSegundos: number; expressoes: RegraFigurinha[] }
export const JANELA_CONVERSA_MS = 12 * 60 * 60 * 1000 // "conversa" = últimas 12 h do cliente (igual ao limite do assistente)

// Nome e momento de uso de cada figurinha (painel e instrução da IA).
export const ROTULOS: Record<string, { nome: string; quando: string }> = {
  saudacao: { nome: "Acenando", quando: "Na primeira resposta da conversa" },
  agradecimento: { nome: "Coração", quando: "Quando o cliente agradece ou elogia" },
  comemoracao: { nome: "Comemorando", quando: "Só com pedido confirmado pelo sistema de pedidos" },
  joinha: { nome: "Joinha", quando: "Para confirmar que entendeu ou que deu certo" },
  ajudaComMeta: { nome: "Ajuda com a meta", quando: "Junto da brincadeira da meta, em conversa de compra" },
  apontarAbaixo: { nome: "Apontando para baixo", quando: "Quando a mensagem leva o link do produto" },
  pensamento: { nome: "Pensando", quando: "Quando ele precisa de um dado do cliente para seguir" },
  atendimentoTecnico: { nome: "Assistência técnica", quando: "Ao começar uma orientação de assistência" },
  desculpas: { nome: "Pedindo desculpas", quando: "Reclamação ou falha no atendimento" },
  plantao: { nome: "De plantão", quando: "Fora do horário e nas férias coletivas" },
  natal: { nome: "Natal", quando: "Na despedida, de 1º a 25 de dezembro" },
  anoNovo: { nome: "Ano Novo", quando: "Na despedida, de 26 de dezembro a 1º de janeiro" },
}

export const regraDe = (id: string): RegraFigurinha | undefined => CATALOGO.expressoes.find((r) => r.id === id)
export const arquivoDe = (r: RegraFigurinha): string => path.basename(r.figurinha)

export interface ConfigMax {
  maxAtivo: boolean
  maxNumerosTeste: string
  maxPorConversa: number
  maxConfig: unknown
}

export interface OpcaoFigurinha { ativa: boolean; animada: boolean }

// Configuração de uma figurinha. Ausente = ativa e estática.
export function opcaoDe(cfg: Pick<ConfigMax, "maxConfig">, id: string): OpcaoFigurinha {
  const bruto = (cfg.maxConfig && typeof cfg.maxConfig === "object" ? (cfg.maxConfig as Record<string, unknown>)[id] : null) as Partial<OpcaoFigurinha> | null
  return { ativa: bruto?.ativa !== false, animada: bruto?.animada === true }
}

const soDigitos = (t: string) => t.replace(/\D/g, "")

// MAX vale para este contato? Desligado = ninguém. Lista de teste preenchida = só a lista.
export function maxValePara(cfg: Pick<ConfigMax, "maxAtivo" | "maxNumerosTeste">, whatsappId: string): boolean {
  if (!cfg.maxAtivo || !whatsappId.endsWith("@s.whatsapp.net")) return false
  const lista = cfg.maxNumerosTeste.trim()
  if (!lista) return true
  const alvo = soDigitos(whatsappId.split("@")[0]).slice(-8)
  return lista.split(/[,;\n]/).map((n) => soDigitos(n).slice(-8)).filter((n) => n.length === 8).includes(alvo)
}

// ─── Conferência da sugestão da IA ──────────────────────────────────────────
export interface Fatos {
  setor: "VENDAS" | "SUPORTE" | "FINANCEIRO" | "INDEFINIDO"
  periodo: "NOITE" | "ALMOCO" | "AUSENCIA" | "FERIAS"
  primeira: boolean // primeira resposta do assistente nesta conversa
  mensagem: string // o texto que foi enviado ao cliente
  urgente: boolean // resumo marcado URGENTE (máquina parada)
  delicadoIa: boolean // a IA marcou o assunto como delicado
  agora: Date
}

export interface EnvioAnterior { expressao: string; createdAt: Date }

export type Veredito = { ok: true; regra: RegraFigurinha; sensivel: boolean } | { ok: false; motivo: string }

function dataDeBrasilia(d: Date): { mes: number; dia: number } {
  const l = new Date(d.getTime() - 3 * 60 * 60 * 1000)
  return { mes: l.getUTCMonth() + 1, dia: l.getUTCDate() }
}

// Assunto delicado: financeiro, urgência, reclamação marcada pela IA ou assistência técnica.
export function assuntoDelicado(f: Pick<Fatos, "setor" | "urgente" | "delicadoIa">): boolean {
  return f.delicadoIa || f.urgente || f.setor === "FINANCEIRO" || f.setor === "SUPORTE"
}

// O fato que cada figurinha exige, apurado pelo sistema (não pela palavra da IA).
function fatoExigido(id: string, f: Fatos): string | null {
  const { mes, dia } = dataDeBrasilia(f.agora)
  switch (id) {
    case "saudacao": return f.primeira ? null : "só na primeira resposta da conversa"
    case "ajudaComMeta": return f.setor === "VENDAS" && /\bmeta\b/i.test(f.mensagem) ? null : "só junto da brincadeira da meta, em assunto de compra"
    case "apontarAbaixo": return f.setor === "VENDAS" && /https?:\/\//i.test(f.mensagem) ? null : "só quando a mensagem leva o link do produto"
    case "atendimentoTecnico": return f.setor === "SUPORTE" ? null : "só em assunto de assistência técnica"
    case "plantao": return f.periodo !== "AUSENCIA" ? null : "só fora do horário ou nas férias"
    case "natal": return mes === 12 && dia <= 25 ? null : "só de 1º a 25 de dezembro"
    case "anoNovo": return (mes === 12 && dia >= 26) || (mes === 1 && dia === 1) ? null : "só de 26 de dezembro a 1º de janeiro"
    case "desculpas": return f.delicadoIa || f.urgente ? null : "só em reclamação ou falha no atendimento"
    default: return null // agradecimento, joinha, pensamento: a sugestão da IA basta (mais os limites)
  }
}

// Confere a sugestão da IA. Função pura: recebe os fatos, a configuração e o histórico da conversa.
export function conferirFigurinha(sugerida: string, f: Fatos, cfg: ConfigMax, historico: EnvioAnterior[]): Veredito {
  const regra = regraDe(sugerida)
  if (!regra) return { ok: false, motivo: "fora do catálogo" }
  if (!opcaoDe(cfg, regra.id).ativa) return { ok: false, motivo: "desligada no painel" }
  // Comemoração nunca sai por sugestão da IA: só com pedido confirmado (comemorarPedido).
  if (regra.restricoes.exigePedidoConfirmado) return { ok: false, motivo: "exige pedido confirmado pelo sistema de pedidos" }
  const sensivel = assuntoDelicado(f)
  if (sensivel && regra.restricoes.bloquearEmAssuntoDelicado) return { ok: false, motivo: "assunto delicado" }
  const falta = fatoExigido(regra.id, f)
  if (falta) return { ok: false, motivo: falta }
  const limite = conferirFrequencia(regra, cfg, historico, f.agora)
  return limite ? { ok: false, motivo: limite } : { ok: true, regra, sensivel }
}

// Limites de frequência: teto por conversa, intervalo global, limite e intervalo da figurinha, repetição seguida.
export function conferirFrequencia(regra: RegraFigurinha, cfg: Pick<ConfigMax, "maxPorConversa">, historico: EnvioAnterior[], agora: Date): string | null {
  const recentes = historico.filter((h) => agora.getTime() - h.createdAt.getTime() < JANELA_CONVERSA_MS).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
  if (recentes.length >= Math.max(0, cfg.maxPorConversa)) return "teto de figurinhas da conversa atingido"
  const ultima = recentes[0]
  if (ultima && agora.getTime() - ultima.createdAt.getTime() < CATALOGO.intervaloGlobalSegundos * 1000) return "intervalo mínimo entre figurinhas"
  if (ultima && regra.repeticao.evitarConsecutiva && ultima.expressao === regra.id) return "seria a mesma figurinha em seguida"
  const desta = recentes.filter((h) => h.expressao === regra.id)
  if (desta.length >= regra.frequencia.maximoPorConversa) return "limite desta figurinha na conversa"
  if (desta[0] && agora.getTime() - desta[0].createdAt.getTime() < regra.frequencia.intervaloSegundos * 1000) return "intervalo desta figurinha"
  return null
}

// ─── Envio ──────────────────────────────────────────────────────────────────
export interface ContatoFigurinha { id: string; whatsappId: string; name: string; profilePhotoUrl: string | null; chatStatus: ChatStatus; assignedUserId: string | null }

export type ResultadoEnvio = { enviada: true; expressao: string; messageId: string } | { enviada: false; motivo: string }

const ESTADOS_QUE_CONTAM = ["RESERVADA", "ENVIADA", "INCERTA"]

export async function historicoDoContato(contactId: string, agora: Date = new Date()): Promise<EnvioAnterior[]> {
  return prisma.maxFigurinhaEnvio.findMany({
    where: { contactId, estado: { in: ESTADOS_QUE_CONTAM }, createdAt: { gt: new Date(agora.getTime() - JANELA_CONVERSA_MS) } },
    select: { expressao: true, createdAt: true },
  })
}

// Arquivo da figurinha no nosso armazenamento de mídia (guardado uma vez; o nome fica no Redis).
async function arquivoNoArmazenamento(regra: RegraFigurinha, animada: boolean): Promise<{ filename: string; mediaUrl: string; base64: string }> {
  const variante = animada ? "animated" : "static"
  const dados = await readFile(path.join(process.cwd(), "public", "max", variante, arquivoDe(regra)))
  const chave = `max:arquivo:v1:${variante}:${regra.id}`
  let filename = await redis.get(chave)
  if (!filename || !isSafeFilename(filename)) {
    const salvo = await saveMediaBuffer(dados, "image/webp", `max-${regra.id}.webp`)
    filename = salvo.filename
    await redis.set(chave, filename)
  }
  return { filename, mediaUrl: `/api/media/${filename}`, base64: dados.toString("base64") }
}

// Reserva (uma por resposta do assistente; uma por pedido), envia, grava no histórico e avisa a tela.
// Nunca lança erro e nunca reenvia: falha de figurinha não interrompe o atendimento.
async function despachar(contato: ContatoFigurinha, regra: RegraFigurinha, cfg: ConfigMax, respostaId: string, pedidoId: string | null, agora: Date): Promise<ResultadoEnvio> {
  const animada = opcaoDe(cfg, regra.id).animada
  let reserva: { id: string } | null = null
  try {
    // Trava por contato: dois webhooks ao mesmo tempo conferem o histórico um depois do outro.
    reserva = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"max:" + contato.id}, 0))`
      const historico = await tx.maxFigurinhaEnvio.findMany({
        where: { contactId: contato.id, estado: { in: ESTADOS_QUE_CONTAM }, createdAt: { gt: new Date(agora.getTime() - JANELA_CONVERSA_MS) } },
        select: { expressao: true, createdAt: true },
      })
      if (conferirFrequencia(regra, cfg, historico, agora)) return null
      return tx.maxFigurinhaEnvio.create({ data: { contactId: contato.id, expressao: regra.id, animada, respostaId, pedidoId }, select: { id: true } })
    })
  } catch {
    return { enviada: false, motivo: "já reservada para esta resposta ou pedido" } // índice único: duplicidade barrada
  }
  if (!reserva) return { enviada: false, motivo: "limite de frequência" }

  try {
    const arq = await arquivoNoArmazenamento(regra, animada)
    const envio = await sendSticker({ whatsappId: contato.whatsappId, filename: arq.filename, rawBase64: arq.base64 })
    if (!envio.ok) {
      // Sem resposta clara do provedor = INCERTA: fica reservada e NÃO é reenviada.
      const incerta = /timeout|abort|network|fetch|socket|ECONN/i.test(envio.errorMsg ?? "")
      await prisma.maxFigurinhaEnvio.update({ where: { id: reserva.id }, data: { estado: incerta ? "INCERTA" : "FALHOU" } })
      console.error(`[max] figurinha ${regra.id} não enviada: ${envio.errorMsg ?? "erro"}`)
      return { enviada: false, motivo: incerta ? "provedor não confirmou" : "provedor recusou" }
    }
    const msg = await prisma.message.create({
      data: {
        body: "", direction: MessageDirection.OUTBOUND, status: MessageStatus.SENT, contactId: contato.id, viaAtendente: true,
        mediaUrl: arq.mediaUrl, mediaType: "image/webp", ...(envio.messageId ? { whatsappKeyId: envio.messageId } : {}),
      },
    })
    await prisma.maxFigurinhaEnvio.update({ where: { id: reserva.id }, data: { estado: "ENVIADA", messageId: msg.id, providerMessageId: envio.messageId } })
    broadcast({
      type: "new_message",
      data: {
        id: msg.id, body: msg.body, direction: msg.direction, status: msg.status, createdAt: msg.createdAt.toISOString(),
        agentId: null, contactId: contato.id, viaAtendente: true, mediaUrl: msg.mediaUrl, mediaType: msg.mediaType,
        contact: { id: contato.id, name: contato.name, whatsappId: contato.whatsappId, profilePhotoUrl: contato.profilePhotoUrl, chatStatus: contato.chatStatus, assignedUserId: contato.assignedUserId },
      },
    })
    return { enviada: true, expressao: regra.id, messageId: msg.id }
  } catch (err) {
    await prisma.maxFigurinhaEnvio.update({ where: { id: reserva.id }, data: { estado: "INCERTA" } }).catch(() => {})
    console.error("[max] figurinha falhou:", err instanceof Error ? err.message : err)
    return { enviada: false, motivo: "erro ao enviar" }
  }
}

// Figurinha sugerida pela IA para uma resposta do assistente. respostaId = id da mensagem de texto.
export async function enviarFigurinhaSugerida(args: { contato: ContatoFigurinha; sugerida: string; fatos: Fatos; cfg: ConfigMax; respostaId: string }): Promise<ResultadoEnvio> {
  const { contato, sugerida, fatos, cfg, respostaId } = args
  if (!sugerida) return { enviada: false, motivo: "a IA não sugeriu figurinha" }
  if (!maxValePara(cfg, contato.whatsappId)) return { enviada: false, motivo: "MAX desligado para este contato" }
  const v = conferirFigurinha(sugerida, fatos, cfg, await historicoDoContato(contato.id, fatos.agora))
  if (!v.ok) return { enviada: false, motivo: v.motivo }
  return despachar(contato, v.regra, cfg, respostaId, null, fatos.agora)
}

// Comemoração de venda. SÓ com pedido confirmado pelo sistema de pedidos: quem chama precisa
// ter a prova (origem "sistema_pedidos" e o id do pedido). Um pedido comemora uma vez só.
export async function comemorarPedido(args: { contato: ContatoFigurinha; cfg: ConfigMax; pedido: { id: string; origem: string; status: string }; agora?: Date }): Promise<ResultadoEnvio> {
  const { contato, cfg, pedido } = args
  const agora = args.agora ?? new Date()
  const pedidoId = typeof pedido.id === "string" ? pedido.id.trim() : ""
  if (pedido.origem !== "sistema_pedidos" || pedido.status !== "confirmado" || !pedidoId) return { enviada: false, motivo: "sem pedido confirmado pelo sistema de pedidos" }
  if (!maxValePara(cfg, contato.whatsappId)) return { enviada: false, motivo: "MAX desligado para este contato" }
  const regra = regraDe("comemoracao")
  if (!regra || !opcaoDe(cfg, regra.id).ativa) return { enviada: false, motivo: "desligada no painel" }
  return despachar(contato, regra, cfg, `pedido:${pedidoId}`, pedidoId, agora)
}

// Envio de teste pelo painel: qualquer figurinha, só para número da lista de teste do MAX.
export async function enviarFigurinhaDeTeste(args: { contato: ContatoFigurinha; id: string; cfg: ConfigMax; animada: boolean }): Promise<ResultadoEnvio> {
  const regra = regraDe(args.id)
  if (!regra) return { enviada: false, motivo: "fora do catálogo" }
  if (!args.cfg.maxNumerosTeste.trim() || !maxValePara({ maxAtivo: true, maxNumerosTeste: args.cfg.maxNumerosTeste }, args.contato.whatsappId)) {
    return { enviada: false, motivo: "o número não está na lista de teste do MAX" }
  }
  const cfg: ConfigMax = { ...args.cfg, maxPorConversa: 999, maxConfig: { [regra.id]: { ativa: true, animada: args.animada } } }
  // Teste ignora limites de conversa, mas mantém o intervalo global (8 s) e não repete em seguida.
  const livre: RegraFigurinha = { ...regra, frequencia: { intervaloSegundos: 0, maximoPorConversa: 999 }, repeticao: { ...regra.repeticao, evitarConsecutiva: false } }
  return despachar(args.contato, livre, cfg, `teste:${Date.now()}:${regra.id}`, null, new Date())
}

// Trecho que vai no pedido à IA quando o MAX está ligado para o contato. As regras fixas do
// assistente não mudam: isto só acrescenta duas linhas ao rodapé de controle.
export function instrucaoParaIa(cfg: ConfigMax): string {
  const linhas = CATALOGO.expressoes
    .filter((r) => !r.restricoes.exigePedidoConfirmado && opcaoDe(cfg, r.id).ativa)
    .map((r) => `- ${r.id}: ${ROTULOS[r.id]?.quando ?? r.contextos.join(", ")}`)
  if (linhas.length === 0) return ""
  return `FIGURINHAS DO MAX (opcional). Depois do seu texto, o sistema pode enviar UMA figurinha do personagem. Você só sugere; o sistema confere e decide.\n` +
    `Acrescente ao rodapé, depois de TEMPERATURA, estas duas linhas:\n` +
    `FIGURINHA: um dos nomes abaixo ou NENHUMA\n` +
    `DELICADO: SIM se o assunto é reclamação, cobrança, problema financeiro, cliente irritado ou equipamento parado; senão NAO\n` +
    `Figurinhas disponíveis e quando cabem:\n${linhas.join("\n")}\n` +
    `Como escolher: na MAIORIA das respostas a resposta certa é NENHUMA. Sugira figurinha só quando ela acrescenta simpatia ao momento exato descrito acima, sem exagero: poucas por conversa e nunca a mesma duas vezes. Em assunto delicado só cabem desculpas, atendimentoTecnico ou pensamento. Nunca use figurinha para pressionar o cliente a comprar. Não existe figurinha de comemoração para você: venda só é comemorada pelo sistema, com pedido confirmado. Não cite a figurinha no texto.\n\n`
}
