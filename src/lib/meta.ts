// ═══════════════════════════════════════════════════════════════════════════
// WhatsApp pela API OFICIAL da Meta (Cloud API).
//
// Variáveis no .env do servidor (nunca no código):
//   META_TOKEN            token permanente do usuário do sistema (Bearer)
//   META_PHONE_NUMBER_ID  id do número na Meta (não é o telefone)
//   META_WABA_ID          id da conta do WhatsApp Business (modelos de mensagem)
//   META_APP_SECRET       segredo do app: confere a assinatura de cada webhook
//   META_VERIFY_TOKEN     texto combinado para a Meta validar a URL do webhook
//   META_API_VERSION      opcional (padrão abaixo)
//   META_API_BASE         opcional: outro endereço compatível (parceiro da Meta)
//
// Regras da Meta que mudam o jeito de enviar:
//   • texto livre só dentro da janela de 24 h desde a última mensagem do cliente;
//     fora dela, só MODELO aprovado (sendMetaTemplate);
//   • mídia vai por link público (a nossa URL assinada) ou por upload;
//   • não existe editar nem apagar mensagem enviada.
// ═══════════════════════════════════════════════════════════════════════════

const VERSAO_PADRAO = "v23.0"
const TIMEOUT_MS = 20_000

export interface MetaSendResult { ok: boolean; messageId: string | null; attempts: number; errorMsg: string | null }

interface MetaCfg { token: string; phoneId: string; wabaId: string; base: string }

// Só o token basta para os modelos (ficam na conta, META_WABA_ID). Enviar e receber exigem
// também o número (META_PHONE_NUMBER_ID): sem ele, metaConfig() devolve null e nada é enviado.
function metaBase(): MetaCfg | null {
  const token = process.env.META_TOKEN?.trim()
  if (!token) return null
  const versao = process.env.META_API_VERSION?.trim() || VERSAO_PADRAO
  const base = (process.env.META_API_BASE?.trim() || `https://graph.facebook.com/${versao}`).replace(/\/+$/, "")
  return { token, phoneId: process.env.META_PHONE_NUMBER_ID?.trim() ?? "", wabaId: process.env.META_WABA_ID?.trim() ?? "", base }
}

export function metaConfig(): MetaCfg | null {
  const cfg = metaBase()
  const phoneId = cfg?.phoneId
  if (!cfg || !phoneId) return null
  return cfg
}

export function isMetaEnvOk(): boolean {
  return metaConfig() !== null
}

// "5543999998888@s.whatsapp.net" → "5543999998888". Grupo não existe na API oficial.
export function paraDestino(whatsappId: string): string | null {
  if (whatsappId.endsWith("@g.us")) return null
  const d = whatsappId.split("@")[0].replace(/\D/g, "")
  return d.length >= 10 ? d : null
}

// Erros da Meta em português, para a equipe entender o que fazer.
const ERROS: Record<number, string> = {
  131047: "Fora da janela de 24 horas: o cliente não escreve há mais de 24 h. Só dá para enviar um modelo de mensagem aprovado.",
  131026: "Mensagem não entregue: o número pode não ter WhatsApp ou não aceitar mensagens agora.",
  131049: "A Meta segurou esta mensagem de marketing para proteger o cliente (muitas mensagens recentes). Tente mais tarde.",
  131050: "O cliente pediu para não receber mensagens de marketing.",
  131056: "Muitas mensagens seguidas para o mesmo cliente. Espere um pouco antes de enviar de novo.",
  130429: "Limite de envio da Meta atingido. Espere alguns minutos.",
  131048: "Envio limitado pela Meta por qualidade baixa (muitos bloqueios ou denúncias).",
  132000: "O modelo foi enviado com a quantidade errada de campos.",
  132001: "Modelo inexistente ou ainda não aprovado neste idioma.",
  190: "Token da Meta inválido ou vencido. Gere um novo e atualize no servidor.",
  368: "A Meta bloqueou temporariamente o envio desta conta por violação de política.",
}

function traduzirErro(corpo: unknown, status: number): string {
  const e = (corpo as { error?: { code?: number; message?: string; error_data?: { details?: string } } } | null)?.error
  if (e?.code && ERROS[e.code]) return ERROS[e.code]
  const detalhe = e?.error_data?.details || e?.message
  return detalhe ? `Meta: ${detalhe}${e?.code ? ` (código ${e.code})` : ""}` : `Meta respondeu ${status}`
}

async function chamar(caminho: string, init: { method?: string; body?: unknown; form?: FormData } = {}): Promise<{ ok: boolean; status: number; json: unknown }> {
  const cfg = metaBase()
  if (!cfg) return { ok: false, status: 0, json: { error: { message: "API da Meta não configurada no servidor" } } }
  try {
    const r = await fetch(`${cfg.base}/${caminho.replace(/^\//, "")}`, {
      method: init.method ?? (init.body || init.form ? "POST" : "GET"),
      headers: { Authorization: `Bearer ${cfg.token}`, ...(init.body ? { "Content-Type": "application/json" } : {}) },
      body: init.form ?? (init.body ? JSON.stringify(init.body) : undefined),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    const json = await r.json().catch(() => null)
    return { ok: r.ok, status: r.status, json }
  } catch (err) {
    return { ok: false, status: 0, json: { error: { message: err instanceof Error ? err.message : "falha de rede" } } }
  }
}

// Envia um objeto de mensagem (texto, mídia, modelo, reação…). Uma tentativa só:
// repetir envio pode duplicar mensagem para o cliente.
async function enviar(whatsappId: string, mensagem: Record<string, unknown>): Promise<MetaSendResult> {
  const cfg = metaConfig()
  if (!cfg) return { ok: false, messageId: null, attempts: 0, errorMsg: "API da Meta não configurada no servidor" }
  const to = paraDestino(whatsappId)
  if (!to) return { ok: false, messageId: null, attempts: 0, errorMsg: "A API oficial não envia para grupos nem para este tipo de número" }
  const r = await chamar(`${cfg.phoneId}/messages`, { body: { messaging_product: "whatsapp", recipient_type: "individual", to, ...mensagem } })
  if (!r.ok) return { ok: false, messageId: null, attempts: 1, errorMsg: traduzirErro(r.json, r.status) }
  const id = (r.json as { messages?: { id?: string }[] } | null)?.messages?.[0]?.id ?? null
  return { ok: true, messageId: id, attempts: 1, errorMsg: null }
}

export function sendMetaText(whatsappId: string, texto: string, replyMessageId?: string): Promise<MetaSendResult> {
  return enviar(whatsappId, {
    type: "text",
    text: { body: texto, preview_url: /https?:\/\//i.test(texto) },
    ...(replyMessageId ? { context: { message_id: replyMessageId } } : {}),
  })
}

export function tipoDaMidia(mimetype: string): "image" | "video" | "audio" | "document" {
  if (mimetype.startsWith("image/") && mimetype !== "image/webp") return "image"
  if (mimetype.startsWith("video/")) return "video"
  if (mimetype.startsWith("audio/")) return "audio"
  return "document"
}

// Sobe o arquivo para a Meta e devolve o id da mídia (quando não há link público).
export async function subirMidiaMeta(buffer: Buffer, mimetype: string, nome: string): Promise<{ id: string | null; errorMsg: string | null }> {
  const cfg = metaConfig()
  if (!cfg) return { id: null, errorMsg: "API da Meta não configurada no servidor" }
  const form = new FormData()
  form.append("messaging_product", "whatsapp")
  form.append("type", mimetype)
  form.append("file", new Blob([new Uint8Array(buffer)], { type: mimetype }), nome)
  const r = await chamar(`${cfg.phoneId}/media`, { form })
  if (!r.ok) return { id: null, errorMsg: traduzirErro(r.json, r.status) }
  return { id: (r.json as { id?: string } | null)?.id ?? null, errorMsg: null }
}

// Mídia por link público (URL assinada do nosso armazenamento) ou por id já enviado.
export function sendMetaMedia(whatsappId: string, args: { link?: string; mediaId?: string; mimetype: string; caption?: string; fileName?: string }): Promise<MetaSendResult> {
  const tipo = tipoDaMidia(args.mimetype)
  const origem = args.mediaId ? { id: args.mediaId } : { link: args.link }
  const extra = tipo === "audio" ? {} : {
    ...(args.caption ? { caption: args.caption } : {}),
    ...(tipo === "document" && args.fileName ? { filename: args.fileName } : {}),
  }
  return enviar(whatsappId, { type: tipo, [tipo]: { ...origem, ...extra } })
}

export function sendMetaSticker(whatsappId: string, args: { link?: string; mediaId?: string }): Promise<MetaSendResult> {
  return enviar(whatsappId, { type: "sticker", sticker: args.mediaId ? { id: args.mediaId } : { link: args.link } })
}

export async function sendMetaReaction(whatsappId: string, messageId: string, emoji: string): Promise<{ ok: boolean; errorMsg: string | null }> {
  const r = await enviar(whatsappId, { type: "reaction", reaction: { message_id: messageId, emoji } })
  return { ok: r.ok, errorMsg: r.errorMsg }
}

// Modelo aprovado. componentes = parâmetros do corpo/cabeçalho/botões, no formato da Meta.
export function sendMetaTemplate(whatsappId: string, args: { nome: string; idioma: string; componentes?: unknown[] }): Promise<MetaSendResult> {
  return enviar(whatsappId, {
    type: "template",
    template: { name: args.nome, language: { code: args.idioma }, ...(args.componentes?.length ? { components: args.componentes } : {}) },
  })
}

// Marca a mensagem do cliente como lida e mostra "digitando…" (a Meta apaga sozinha
// quando a resposta sai ou depois de ~25 s).
export async function marcarLidaEDigitando(messageId: string): Promise<void> {
  const cfg = metaConfig()
  if (!cfg) return
  await chamar(`${cfg.phoneId}/messages`, { body: { messaging_product: "whatsapp", status: "read", message_id: messageId, typing_indicator: { type: "text" } } })
}

// Baixa a mídia que o cliente mandou (o arquivo da Meta exige o token para baixar).
export async function baixarMidiaMeta(mediaId: string): Promise<{ buffer: Buffer; mimetype: string } | null> {
  const cfg = metaConfig()
  if (!cfg) return null
  const info = await chamar(mediaId)
  const url = (info.json as { url?: string } | null)?.url
  const mime = (info.json as { mime_type?: string } | null)?.mime_type ?? "application/octet-stream"
  if (!info.ok || !url) return null
  // O arquivo só pode vir do domínio da Meta (evita que um link forjado leve o servidor a outro lugar).
  let host = ""
  try { host = new URL(url).hostname } catch { return null }
  if (!/(^|\.)(fbcdn\.net|facebook\.com|whatsapp\.net|fbsbx\.com)$/i.test(host)) return null
  for (const espera of [0, 2_000, 5_000]) {
    if (espera) await new Promise((r) => setTimeout(r, espera))
    try {
      const r = await fetch(url, { headers: { Authorization: `Bearer ${cfg.token}` }, signal: AbortSignal.timeout(30_000) })
      if (!r.ok) continue
      const buf = Buffer.from(await r.arrayBuffer())
      if (buf.length > 0 && buf.length <= 100 * 1024 * 1024) return { buffer: buf, mimetype: mime.split(";")[0].trim() }
    } catch { /* tenta de novo */ }
  }
  return null
}

// Situação do número na Meta: conectado, qualidade e limite de envio.
export interface SituacaoMeta { conectado: boolean; status: string; qualidade: string | null; limite: string | null; numero: string | null; nome: string | null; erro: string | null }

export async function situacaoMeta(): Promise<SituacaoMeta> {
  const cfg = metaConfig()
  if (!cfg) return { conectado: false, status: "NAO_CONFIGURADO", qualidade: null, limite: null, numero: null, nome: null, erro: "API da Meta não configurada no servidor" }
  const r = await chamar(`${cfg.phoneId}?fields=status,quality_rating,messaging_limit_tier,display_phone_number,verified_name,code_verification_status`)
  if (!r.ok) return { conectado: false, status: "ERRO", qualidade: null, limite: null, numero: null, nome: null, erro: traduzirErro(r.json, r.status) }
  const d = (r.json ?? {}) as { status?: string; quality_rating?: string; messaging_limit_tier?: string; display_phone_number?: string; verified_name?: string }
  const status = (d.status ?? "DESCONHECIDO").toUpperCase()
  return { conectado: status === "CONNECTED", status, qualidade: d.quality_rating ?? null, limite: d.messaging_limit_tier ?? null, numero: d.display_phone_number ?? null, nome: d.verified_name ?? null, erro: null }
}

// ─── Modelos de mensagem (templates) ────────────────────────────────────────
// Ficam na conta do WhatsApp Business (META_WABA_ID). A Meta analisa cada modelo
// antes de liberar; só modelo APROVADO pode ser enviado.

export type CategoriaModelo = "UTILITY" | "MARKETING"

export interface ModeloMeta {
  id: string
  nome: string
  idioma: string
  categoria: string
  status: string // APPROVED | PENDING | REJECTED | PAUSED | DISABLED
  motivo: string | null
  corpo: string
  rodape: string | null
  cabecalho: string | null
  botoes: { tipo: string; texto: string; url?: string }[]
  variaveis: number // quantidade de {{n}} no corpo
}

// Quantos campos {{1}}, {{2}}… o texto tem (o maior número usado).
export function contarVariaveis(texto: string): number {
  return Math.max(0, ...[...texto.matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map((m) => Number(m[1])))
}

// Texto final com os valores no lugar de {{n}} (para o histórico do chat).
export function preencherModelo(texto: string, valores: string[]): string {
  return texto.replace(/\{\{\s*(\d+)\s*\}\}/g, (_, n: string) => valores[Number(n) - 1] ?? `{{${n}}}`)
}

interface ComponenteBruto { type?: string; format?: string; text?: string; buttons?: { type?: string; text?: string; url?: string }[] }

export async function listarModelosMeta(): Promise<{ modelos: ModeloMeta[]; erro: string | null }> {
  const cfg = metaBase()
  if (!cfg?.wabaId) return { modelos: [], erro: "META_WABA_ID não configurado no servidor" }
  const r = await chamar(`${cfg.wabaId}/message_templates?fields=id,name,language,category,status,rejected_reason,components&limit=200`)
  if (!r.ok) return { modelos: [], erro: traduzirErro(r.json, r.status) }
  const dados = ((r.json as { data?: unknown[] } | null)?.data ?? []) as { id: string; name: string; language: string; category: string; status: string; rejected_reason?: string; components?: ComponenteBruto[] }[]
  return {
    erro: null,
    modelos: dados.map((t) => {
      const c = t.components ?? []
      const corpo = c.find((x) => x.type === "BODY")?.text ?? ""
      const cab = c.find((x) => x.type === "HEADER" && x.format === "TEXT")?.text ?? null
      return {
        id: t.id, nome: t.name, idioma: t.language, categoria: t.category, status: t.status,
        motivo: t.rejected_reason && t.rejected_reason !== "NONE" ? t.rejected_reason : null,
        corpo, cabecalho: cab, rodape: c.find((x) => x.type === "FOOTER")?.text ?? null,
        botoes: (c.find((x) => x.type === "BUTTONS")?.buttons ?? []).map((b) => ({ tipo: b.type ?? "", texto: b.text ?? "", ...(b.url ? { url: b.url } : {}) })),
        variaveis: contarVariaveis(corpo),
      }
    }),
  }
}

export interface NovoModelo {
  nome: string // minúsculas, números e _ (regra da Meta)
  categoria: CategoriaModelo
  idioma: string // ex.: pt_BR
  corpo: string
  exemplos: string[] // um exemplo para cada {{n}} do corpo (a Meta exige)
  cabecalho?: string
  rodape?: string
  botoesResposta?: string[] // até 3 botões de resposta rápida
  botaoSite?: { texto: string; url: string } // botão "Visitar site" (URL fixa)
}

export async function criarModeloMeta(m: NovoModelo): Promise<{ ok: boolean; id: string | null; status: string | null; erro: string | null }> {
  const cfg = metaBase()
  if (!cfg?.wabaId) return { ok: false, id: null, status: null, erro: "META_WABA_ID não configurado no servidor" }
  const componentes: Record<string, unknown>[] = []
  if (m.cabecalho?.trim()) componentes.push({ type: "HEADER", format: "TEXT", text: m.cabecalho.trim() })
  componentes.push({
    type: "BODY", text: m.corpo,
    ...(m.exemplos.length ? { example: { body_text: [m.exemplos] } } : {}),
  })
  if (m.rodape?.trim()) componentes.push({ type: "FOOTER", text: m.rodape.trim() })
  const botoes = [
    ...(m.botoesResposta ?? []).filter((t) => t.trim()).map((t) => ({ type: "QUICK_REPLY", text: t.trim() })),
    ...(m.botaoSite?.url ? [{ type: "URL", text: m.botaoSite.texto.trim() || "Visitar site", url: m.botaoSite.url.trim() }] : []),
  ]
  if (botoes.length) componentes.push({ type: "BUTTONS", buttons: botoes })
  const r = await chamar(`${cfg.wabaId}/message_templates`, { body: { name: m.nome, language: m.idioma, category: m.categoria, components: componentes } })
  if (!r.ok) return { ok: false, id: null, status: null, erro: traduzirErro(r.json, r.status) }
  const d = (r.json ?? {}) as { id?: string; status?: string }
  return { ok: true, id: d.id ?? null, status: d.status ?? null, erro: null }
}

export async function apagarModeloMeta(nome: string): Promise<{ ok: boolean; erro: string | null }> {
  const cfg = metaBase()
  if (!cfg?.wabaId) return { ok: false, erro: "META_WABA_ID não configurado no servidor" }
  const r = await chamar(`${cfg.wabaId}/message_templates?name=${encodeURIComponent(nome)}`, { method: "DELETE" })
  return r.ok ? { ok: true, erro: null } : { ok: false, erro: traduzirErro(r.json, r.status) }
}

// Envia um modelo com os valores das variáveis do corpo, na ordem {{1}}, {{2}}…
export function sendMetaTemplateTexto(whatsappId: string, nome: string, idioma: string, valores: string[]): Promise<MetaSendResult> {
  return sendMetaTemplate(whatsappId, {
    nome, idioma,
    componentes: valores.length ? [{ type: "body", parameters: valores.map((v) => ({ type: "text", text: v })) }] : [],
  })
}
