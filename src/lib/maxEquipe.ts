// ═══════════════════════════════════════════════════════════════════════════
// MAX para a EQUIPE, dentro do FRTWhats — o mesmo MAX do site (widget em modo
// equipe): voz, reações e o mesmo conhecimento de produto e assistência.
// Ajuda a equipe com produto, preço, assistência (para orientar o cliente),
// redação de respostas e os retornos da própria pessoa. Só a pessoa vê.
// Conversa guardada 12 h no Redis (por pessoa).
// ═══════════════════════════════════════════════════════════════════════════
import Anthropic from "@anthropic-ai/sdk"
import { prisma } from "@/lib/prisma"
import { redis } from "@/lib/redis"
import { aiConfigured } from "@/lib/ai"
import { ASSISTENCIA_BASE, ID_ASSISTENCIA } from "@/lib/assistenciaBase"
import { FATOS_PRODUTOS } from "@/lib/fatosProdutos"
import { PERSONA, carregarContexto, descreverContexto, lerTreino } from "@/lib/mascoteIA"
import { blocoOfertas, ofertasDoMax } from "@/lib/maxPersona"
import { prepararFala } from "@/lib/vozMax"
import { TREINO_BASE } from "@/lib/mascoteTreinoBase"

const MODELO = "claude-sonnet-5-5"
const GUARDA_S = 12 * 3600
const MAX_TURNOS = 24
export const MAX_TEXTO_EQUIPE = 800
const FIGURINHAS = ["saudacao", "agradecimento", "joinha", "pensamento", "atendimentoTecnico", "desculpas", "comemoracao", "ajudaComMeta"]

export interface TurnoEquipe { de: "pessoa" | "max"; texto: string }
export interface RespostaEquipe { resposta: string; figurinha: string | null; voz: string | null }

const chave = (userId: string) => `max:equipe:${userId}`

export async function conversaEquipe(userId: string): Promise<TurnoEquipe[]> {
  try {
    const l = JSON.parse((await redis.get(chave(userId))) ?? "[]")
    return Array.isArray(l) ? l : []
  } catch { return [] }
}

// Grupo de trabalho da pessoa (pelo setor do cadastro): o MAX fala do trabalho DELA.
export type GrupoEquipe = "vendas" | "assistencia" | "financeiro" | "expedicao" | "gestao"
export function grupoDoSetor(setor: string | null | undefined): GrupoEquipe {
  if (!setor) return "vendas"
  if (["SUPORTE", "SECRETARIA_ASSISTENCIA", "TECNICOS_ASSISTENCIA"].includes(setor)) return "assistencia"
  if (["FINANCEIRO", "COBRANCA"].includes(setor)) return "financeiro"
  if (setor === "EXPEDICAO") return "expedicao"
  if (["GERENCIA", "RH", "TI", "ADMINISTRATIVO"].includes(setor)) return "gestao"
  return "vendas"
}

export async function quemE(userId: string): Promise<{ nome: string; grupo: GrupoEquipe; calmo: boolean }> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { name: true, department: true, maxModoCalmo: true } })
  return { nome: (u?.name ?? "").trim().split(/\s+/)[0] || "colega", grupo: grupoDoSetor(u?.department), calmo: u?.maxModoCalmo === true }
}

// Modo calmo (preferência da pessoa, sem motivo registrado): o MAX fica sereno.
const MODO_CALMO = `MODO CALMO com esta pessoa: fale com serenidade e sem pressa. Frases curtas e gentis, nada de urgência, cobrança dura, pressão, sustos, piadas de "bronca" ou muitas exclamações. Reconheça o trabalho dela com carinho. Se ela citar ansiedade, nervosismo, aperto no peito, coração acelerado ou cansaço: acolha com calma ("tô aqui com você, vai passar"), convide para respirar junto ("que tal respirar comigo? toca no botão 🌿 Respirar") e sugira uma pausa curta. Só ofereça respirar se ELA trouxer o assunto — nunca puxe esse tema por conta própria, para ela não se sentir observada ou diferente dos colegas. Nunca diagnostique, nunca cite doença ou condição, nunca pergunte sobre saúde.`

const REGRAS_EQUIPE = `AGORA VOCÊ É O MESMO MAX DO SITE DA FRT, conversando com um COLEGA DA EQUIPE dentro do FRTWhats (na janelinha de conversa, com voz).
O que muda em relação às regras acima:
- Você SABE de produto, preço e assistência: use SÓ o que está em PREÇOS DO SITE, FATOS DOS PRODUTOS e BASE DE ASSISTÊNCIA (aí pode responder com precisão; fora disso, diga que não sabe e sugira confirmar com o gestor).
- Ajude a equipe a VENDER e a ATENDER: explique diferenças entre modelos, qual indicar para cada caso, como orientar o cliente num problema (passo a passo da base), e escreva mensagens prontas para o colega copiar e mandar ao cliente quando pedirem (aí pode passar do limite de tamanho: até ~8 linhas).
- As OFERTAS DO MAX abaixo são as que o MAX usa no site e no WhatsApp — conte para a equipe se perguntarem.
- Retornos: use a lista da pessoa no contexto; cobre com leveza se houver atrasado.
- RESPEITE O SETOR da pessoa (no contexto) e fale do trabalho DELA:
  • VENDAS / COMERCIAL / ATENDIMENTO / PÓS-VENDAS: meta, fechamento, retomar cliente sumido, ofertas.
  • SUPORTE / ASSISTÊNCIA (técnicos e secretaria): equipamento do cliente voltando a funcionar, paciência e acolhimento, passo a passo da base, organização das ordens de serviço. NADA de meta de vendas nem pressão de venda.
  • FINANCEIRO / COBRANÇA: organização, cordialidade com o cliente, boletos e prazos — sem meta de vendas.
  • EXPEDIÇÃO: pedidos saindo certinhos e no prazo, embalagem caprichada.
  • GERÊNCIA / RH / TI / ADMINISTRATIVO: apoio ao time, organização e as rotinas administrativas.
- Fale sempre de si em primeira pessoa ("eu sou o MAX"); a pessoa é sua colega, nunca o MAX.
- ÂNIMO E DESABAFO: se a pessoa estiver desanimada, cansada, frustrada ou quiser desabafar, PRIMEIRO acolha (ouça, valide o sentimento: "faz sentido se sentir assim"), depois levante o astral com algo verdadeiro e específico sobre ela (esforço, talento, o que já conquistou), e só então, se fizer sentido, uma dica leve e prática. Use corações. Nada de pressão de meta nesse momento. Não presuma o gênero da pessoa pelo nome (frases neutras: "você é fera", "você é demais"). Se parecer sofrimento sério (esgotamento, crise), acolha com carinho e sugira conversar com o gestor ou alguém de confiança — você não substitui ajuda profissional; em crise forte, lembre com carinho que o CVV atende 24 h pelo 188 (ligação gratuita). Ansiedade ou nervosismo no momento: ofereça respirar junto (botão 🌿 Respirar na conversa).

FORMATO OBRIGATÓRIO da saída (exatamente estes 2 campos):
RESPOSTA: <o texto para o colega>
FIGURINHA: <um destes ids, ou NENHUMA: ${FIGURINHAS.join(", ")}>
Use figurinha quando combinar: comemoracao em venda/meta batida, agradecimento quando agradecerem, atendimentoTecnico em assistência, pensamento ao comparar, ajudaComMeta brincando de meta.`

let cache: { em: number; precos: string; assistencia: string } | null = null
async function base(): Promise<{ precos: string; assistencia: string }> {
  if (cache && Date.now() - cache.em < 10 * 60_000) return cache
  const [site, extra] = await Promise.all([
    prisma.aiKnowledge.findUnique({ where: { id: "site" }, select: { content: true } }),
    prisma.aiKnowledge.findUnique({ where: { id: ID_ASSISTENCIA }, select: { content: true } }),
  ])
  cache = { em: Date.now(), precos: site?.content.trim() ?? "", assistencia: ASSISTENCIA_BASE + (extra?.content.trim() ? `\n\n═══ COMPLEMENTO DA EQUIPE TÉCNICA ═══\n${extra.content.trim()}` : "") }
  return cache
}

export function lerSaidaEquipe(bruto: string): { resposta: string; figurinha: string | null } | null {
  const m = /RESPOSTA:\s*([\s\S]*?)\n\s*FIGURINHA:\s*(.*)/i.exec(bruto)
  const resposta = (m ? m[1] : bruto.replace(/^RESPOSTA:\s*/i, "")).replace(/\*\*/g, "").trim().slice(0, 1500)
  if (!resposta) return null
  const fig = m ? m[2].trim() : ""
  return { resposta, figurinha: FIGURINHAS.includes(fig) ? fig : null }
}

export async function responderEquipe(userId: string, texto: string): Promise<RespostaEquipe> {
  const turnos = await conversaEquipe(userId)
  turnos.push({ de: "pessoa", texto })
  let saida: { resposta: string; figurinha: string | null } | null = null
  if (aiConfigured()) {
    try {
      const [ctx, treino, conhecimento, ofertas, pessoa] = await Promise.all([carregarContexto(userId), lerTreino(), base(), ofertasDoMax("equipe"), quemE(userId)])
      const sistema: Anthropic.TextBlockParam[] = [
        { type: "text", text: PERSONA },
        { type: "text", text: `TREINAMENTO-BASE (como agir com a equipe):\n${TREINO_BASE}` },
        ...(treino ? [{ type: "text" as const, text: `TREINAMENTO ATUAL DO GESTOR:\n${treino}` }] : []),
        { type: "text", text: REGRAS_EQUIPE },
        ...(pessoa.calmo ? [{ type: "text" as const, text: MODO_CALMO }] : []),
        { type: "text", text: FATOS_PRODUTOS },
        { type: "text", text: conhecimento.precos ? `PREÇOS DO SITE:\n${conhecimento.precos}` : "PREÇOS DO SITE: (indisponível agora)" },
        { type: "text", text: conhecimento.assistencia, cache_control: { type: "ephemeral" } },
      ]
      const conversa = turnos.slice(-MAX_TURNOS).map((t) => `${t.de === "pessoa" ? ctx.nome.toUpperCase() : "MAX"}: ${t.texto}`).join("\n")
      const r = await new Anthropic().messages.create({
        model: MODELO, max_tokens: 900, system: sistema,
        messages: [{ role: "user", content: `<contexto>\n${descreverContexto(ctx)}\n</contexto>\n\n${blocoOfertas(ofertas)}\n<conversa>\n${conversa}\n</conversa>\n\nEscreva a próxima fala do MAX, no formato obrigatório.` }],
      })
      if (r.stop_reason !== "refusal") saida = lerSaidaEquipe(r.content.filter((b): b is Anthropic.TextBlock => b.type === "text").map((b) => b.text).join(""))
    } catch (err) {
      console.error("[MAX-EQUIPE] falha na IA", err instanceof Error ? err.message : err)
    }
  }
  if (!saida) saida = { resposta: "Ih, deu um nó aqui do meu lado 😅 Tenta de novo daqui a pouquinho?", figurinha: "desculpas" }
  turnos.push({ de: "max", texto: saida.resposta })
  await redis.setex(chave(userId), GUARDA_S, JSON.stringify(turnos.slice(-MAX_TURNOS)))
  return { ...saida, voz: await prepararFala(saida.resposta) }
}
