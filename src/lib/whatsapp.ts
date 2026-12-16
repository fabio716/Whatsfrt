// ═══════════════════════════════════════════════════════════════════════════
// WhatsApp dispatcher — escolhe entre Evolution e Z-API conforme env.
//
// Uso em todo o código:
//   import { sendText, getConnectionState } from "@/lib/whatsapp"
//
// Em vez de chamar diretamente lib/evolution ou lib/zapi.
// ═══════════════════════════════════════════════════════════════════════════

import {
  fetchMediaBase64 as fetchEvolutionMediaBase64,
  resolvePublicBaseUrl,
  sendEvolutionTextDetailed,
  type EvolutionSendResult,
} from "@/lib/evolution"
import { evolutionFetch } from "@/lib/reliability/evolutionFetch"
import type { EvolutionState } from "@/lib/reliability/events"
import {
  deleteZapiMessage,
  disconnectZapi,
  editZapiText,
  getZapiConnectionState,
  getZapiProfilePicture,
  getZapiQrCode,
  isZapiEnvOk,
  sendZapiMedia,
  sendZapiSticker,
  sendZapiStatus,
  sendZapiReaction,
  sendZapiText,
  zapiPhoneExists,
  type ZapiSendResult,
} from "@/lib/zapi"
import { signMediaUrl } from "@/lib/mediaStorage"
import {
  isMetaEnvOk, sendMetaMedia, sendMetaReaction, sendMetaSticker, sendMetaText, situacaoMeta, subirMidiaMeta,
} from "@/lib/meta"

export type WhatsAppProvider = "evolution" | "zapi" | "meta"

export function activeProvider(): WhatsAppProvider {
  const v = (process.env.WHATSAPP_PROVIDER ?? "evolution").toLowerCase()
  if (v === "meta" && isMetaEnvOk()) return "meta"
  if (v === "zapi" && isZapiEnvOk()) return "zapi"
  return "evolution"
}

export interface SendResult {
  ok: boolean
  messageId: string | null
  attempts: number
  errorMsg: string | null
}

export async function sendText(
  whatsappId: string,
  text: string,
  // ID (do provedor) da mensagem sendo respondida — vira quote no WhatsApp.
  // Evolution não suporta; lá a mensagem vai sem a citação (só no nosso chat).
  replyMessageId?: string,
): Promise<SendResult> {
  if (activeProvider() === "meta") return sendMetaText(whatsappId, text, replyMessageId)
  if (activeProvider() === "zapi") {
    const r: ZapiSendResult = await sendZapiText(whatsappId, text, replyMessageId)
    return r
  }
  const r: EvolutionSendResult = await sendEvolutionTextDetailed(whatsappId, text)
  return r
}

// Edita uma mensagem de texto já enviada. Só suportado no provider Z-API —
// Evolution não tem esse recurso, retorna erro claro nesse caso.
export async function editText(
  whatsappId: string,
  newText: string,
  providerMessageId: string,
): Promise<SendResult> {
  if (activeProvider() === "zapi") {
    const r: ZapiSendResult = await editZapiText(whatsappId, newText, providerMessageId)
    return r
  }
  return { ok: false, messageId: null, attempts: 0, errorMsg: activeProvider() === "meta" ? "A API oficial do WhatsApp não permite editar mensagem enviada" : "Edição de mensagem não é suportada no provedor Evolution" }
}

// Apaga (pra todos) uma mensagem já enviada. Só suportado no provider Z-API.
export async function deleteMessage(
  whatsappId: string,
  providerMessageId: string,
): Promise<{ ok: boolean; errorMsg: string | null }> {
  if (activeProvider() === "zapi") {
    return deleteZapiMessage(whatsappId, providerMessageId)
  }
  return { ok: false, errorMsg: activeProvider() === "meta" ? "A API oficial do WhatsApp não permite apagar mensagem enviada" : "Apagar mensagem não é suportado no provedor Evolution" }
}

// Reage (ou remove, com reaction="") numa mensagem já enviada. Só suportado
// no provider Z-API — no Evolution simplesmente não faz nada (reação é só
// cosmética, não vale travar o fluxo se o provedor não suportar).
export async function sendReaction(
  whatsappId: string,
  providerMessageId: string,
  reaction: string,
): Promise<{ ok: boolean; errorMsg: string | null }> {
  if (activeProvider() === "meta") return sendMetaReaction(whatsappId, providerMessageId, reaction)
  if (activeProvider() === "zapi") {
    return sendZapiReaction(whatsappId, providerMessageId, reaction)
  }
  return { ok: false, errorMsg: "Reação não é suportada no provedor Evolution" }
}

// Publica um Status (story) do número conectado. Só Z-API — Evolution não
// tem esse recurso. Pra mídia, mesma URL assinada usada no envio de mídia.
export async function sendStatus(args: {
  kind: "text" | "image" | "video"
  text?: string          // texto do status (kind=text) ou legenda (image/video)
  filename?: string      // arquivo salvo pelo saveMediaBuffer (image/video)
  mimetype?: string
}): Promise<SendResult> {
  if (activeProvider() !== "zapi") {
    return { ok: false, messageId: null, attempts: 0, errorMsg: "Status só é suportado no provedor Z-API" }
  }
  if (args.kind === "text") {
    return sendZapiStatus({ kind: "text", message: args.text })
  }
  const publicBase = resolvePublicBaseUrl()
  if (!publicBase || !args.filename) {
    return { ok: false, messageId: null, attempts: 0, errorMsg: "Sem APP_PUBLIC_URL ou arquivo pra publicar status de mídia" }
  }
  const signed = signMediaUrl(args.filename, 30 * 60).queryString
  return sendZapiStatus({
    kind: args.kind,
    mediaUrlOrBase64: `${publicBase}/api/media/${args.filename}?${signed}`,
    caption: args.text,
  })
}

// Mais simples — quando só precisa saber se foi ou não.
export async function sendTextOk(whatsappId: string, text: string): Promise<boolean> {
  const r = await sendText(whatsappId, text)
  return r.ok
}

export async function getConnectionState(): Promise<EvolutionState> {
  if (activeProvider() === "meta") {
    // Uma consulta que falhou (Meta lenta, rede oscilando) não é queda: tenta de novo
    // antes de dar "desconhecido", senão a faixa vermelha aparece por 2 min à toa.
    let s = await situacaoMeta()
    for (let tentativa = 1; tentativa <= 2 && s.status === "ERRO"; tentativa++) {
      console.warn(`[meta] consulta do status falhou (tentativa ${tentativa}): ${s.erro ?? "erro"}`)
      await new Promise((r) => setTimeout(r, tentativa * 5_000))
      s = await situacaoMeta()
    }
    return s.conectado ? "open" : s.status === "ERRO" || s.status === "NAO_CONFIGURADO" ? "unknown" : "close"
  }
  if (activeProvider() === "zapi") return getZapiConnectionState()
  return getEvolutionConnectionState()
}

async function getEvolutionConnectionState(): Promise<EvolutionState> {
  const apiUrl = process.env.EVOLUTION_API_URL
  const apiKey = process.env.EVOLUTION_API_KEY
  const instance = process.env.EVOLUTION_INSTANCE_NAME
  if (!apiUrl || !apiKey || !instance) return "unknown"
  const res = await evolutionFetch(`${apiUrl}/instance/connectionState/${instance}`, {
    label: "evolution:state",
    headers: { apikey: apiKey },
    method: "GET",
    timeoutMs: 8_000,
    maxAttempts: 2,
  })
  if (!res.ok) return "unknown"
  const data = res.responseJson as { instance?: { state?: EvolutionState } } | null
  return (data?.instance?.state ?? "unknown") as EvolutionState
}

// ─── Envio de mídia (texto + arquivo) ────────────────────────────────────────
// Caller passa o filename salvo no nosso media storage; nós montamos a URL
// assinada pra Evolution/Z-API baixar.

export interface SendMediaArgs {
  whatsappId: string
  filename: string    // o que o saveMediaBuffer retornou
  mimetype: string
  caption?: string
  fileName?: string   // nome amigável pro destinatário
  rawBase64?: string  // fallback quando não temos APP_PUBLIC_URL
}

export async function sendMedia(args: SendMediaArgs): Promise<SendResult> {
  const provider = activeProvider()
  const publicBase = resolvePublicBaseUrl()
  // 30min de TTL — algumas vezes a Z-API baixa a midia com atraso (fila
  // interna dela). Com 5min PDFs grandes davam token expirado antes de
  // chegar no cliente.
  const signed = signMediaUrl(args.filename, 30 * 60).queryString
  const url = publicBase
    ? `${publicBase}/api/media/${args.filename}?${signed}`
    : null

  if (provider === "meta") {
    // Com endereço público a Meta baixa pela URL assinada; sem ele, sobe o arquivo antes.
    // Áudio e vídeo SEMPRE sobem antes: pelo link a Meta baixava depois e falhava de vez em
    // quando ("Media upload error", sem motivo). Subindo, o arquivo já está lá e, se a Meta
    // recusar o formato, o erro volta na hora com o motivo.
    const tipoBase = args.mimetype.split("/")[0].toLowerCase()
    const sobeAntes = (tipoBase === "audio" || tipoBase === "video") && Boolean(args.rawBase64)
    if (url && !sobeAntes) return sendMetaMedia(args.whatsappId, { link: url, mimetype: args.mimetype, caption: args.caption, fileName: args.fileName })
    if (!args.rawBase64) return { ok: false, messageId: null, attempts: 0, errorMsg: "Sem APP_PUBLIC_URL nem arquivo para enviar a mídia" }
    const up = await subirMidiaMeta(Buffer.from(args.rawBase64, "base64"), args.mimetype, args.fileName ?? args.filename)
    if (!up.id) {
      console.warn(`[meta] mídia recusada no envio do arquivo (${args.mimetype}): ${up.errorMsg ?? "erro"}`)
      return { ok: false, messageId: null, attempts: 1, errorMsg: up.errorMsg }
    }
    return sendMetaMedia(args.whatsappId, { mediaId: up.id, mimetype: args.mimetype, caption: args.caption, fileName: args.fileName })
  }

  if (provider === "zapi") {
    if (!url && !args.rawBase64) {
      return { ok: false, messageId: null, attempts: 0, errorMsg: "Sem APP_PUBLIC_URL nem base64 pra enviar mídia via Z-API" }
    }
    const r = await sendZapiMedia(args.whatsappId, {
      mediaUrlOrBase64: url ?? `data:${args.mimetype};base64,${args.rawBase64}`,
      mimetype: args.mimetype,
      caption: args.caption,
      fileName: args.fileName,
    })
    return r
  }

  // Evolution
  const apiUrl = process.env.EVOLUTION_API_URL
  const apiKey = process.env.EVOLUTION_API_KEY
  const instance = process.env.EVOLUTION_INSTANCE_NAME
  if (!apiUrl || !apiKey || !instance) {
    return { ok: false, messageId: null, attempts: 0, errorMsg: "Evolution env ausente" }
  }
  const number = args.whatsappId.endsWith("@g.us")
    ? args.whatsappId
    : args.whatsappId.replace(/@.*/, "")

  const media = url ?? args.rawBase64 ?? ""
  if (!media) {
    return { ok: false, messageId: null, attempts: 0, errorMsg: "Sem mídia (nem URL nem base64)" }
  }

  const res = await evolutionFetch(`${apiUrl}/message/sendMedia/${instance}`, {
    label: "evolution:send-media",
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: apiKey },
    body: JSON.stringify({
      number,
      mediatype: args.mimetype.startsWith("image/") ? "image"
        : args.mimetype.startsWith("video/") ? "video"
        : args.mimetype.startsWith("audio/") ? "audio"
        : "document",
      mimetype: args.mimetype,
      caption: args.caption ?? "",
      media,
      fileName: args.fileName,
    }),
    timeoutMs: 30_000,
  })
  if (!res.ok) {
    return { ok: false, messageId: null, attempts: res.attempts, errorMsg: res.lastError ?? `status ${res.status}` }
  }
  const data = res.responseJson as { key?: { id?: string } } | null
  return { ok: true, messageId: data?.key?.id ?? null, attempts: res.attempts, errorMsg: null }
}

// ─── Figurinha ───────────────────────────────────────────────────────────────
// Pela Z-API ou pela Meta (Evolution não envia). filename = arquivo do nosso media storage.
export async function sendSticker(args: { whatsappId: string; filename: string; rawBase64: string }): Promise<SendResult> {
  const provedor = activeProvider()
  if (provedor === "evolution") return { ok: false, messageId: null, attempts: 0, errorMsg: "Figurinha não é enviada pelo provedor Evolution" }
  const publicBase = resolvePublicBaseUrl()
  const signed = signMediaUrl(args.filename, 30 * 60).queryString
  if (provedor === "meta") {
    if (publicBase) return sendMetaSticker(args.whatsappId, { link: `${publicBase}/api/media/${args.filename}?${signed}` })
    const up = await subirMidiaMeta(Buffer.from(args.rawBase64, "base64"), "image/webp", args.filename)
    return up.id ? sendMetaSticker(args.whatsappId, { mediaId: up.id }) : { ok: false, messageId: null, attempts: 1, errorMsg: up.errorMsg }
  }
  return sendZapiSticker(args.whatsappId, publicBase ? `${publicBase}/api/media/${args.filename}?${signed}` : `data:image/webp;base64,${args.rawBase64}`)
}

// ─── Outros ─────────────────────────────────────────────────────────────────

export async function fetchInboundMediaBase64(
  key: { id: string; remoteJid: string; fromMe: boolean },
): Promise<{ base64: string; mimetype?: string } | null> {
  // Z-API entrega base64 direto no webhook payload na maioria dos casos,
  // então quando provider=zapi a gente nunca chega aqui. Pra Evolution,
  // delegamos ao helper existente.
  if (activeProvider() !== "evolution") return null // Z-API e Meta entregam a mídia pelo próprio webhook
  return fetchEvolutionMediaBase64(key)
}

// Busca a foto de perfil do contato pelo provedor ativo. null se não houver.
export async function getProfilePicture(whatsappId: string): Promise<string | null> {
  if (activeProvider() === "zapi") return getZapiProfilePicture(whatsappId)
  if (activeProvider() === "meta") return null // a API oficial não fornece a foto do cliente
  // Evolution
  const apiUrl = process.env.EVOLUTION_API_URL
  const apiKey = process.env.EVOLUTION_API_KEY
  const instance = process.env.EVOLUTION_INSTANCE_NAME
  if (!apiUrl || !apiKey || !instance) return null
  const number = whatsappId.replace("@s.whatsapp.net", "").replace(/@.*$/, "")
  const res = await evolutionFetch(`${apiUrl}/chat/fetchProfilePictureUrl/${instance}`, {
    label: "evolution:profile-picture",
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: apiKey },
    body: JSON.stringify({ number }),
    timeoutMs: 8_000,
    maxAttempts: 1,
  })
  if (!res.ok) return null
  const data = res.responseJson as { profilePictureUrl?: string | null } | null
  const url = data?.profilePictureUrl
  return url && url.startsWith("http") ? url : null
}

export async function validateNumberOnWhatsApp(whatsappId: string): Promise<boolean | null> {
  if (activeProvider() === "zapi") return zapiPhoneExists(whatsappId)
  // Evolution: skip (endpoint instável conforme versão). Retorna null = inconclusivo.
  return null
}

export async function getQrCode(): Promise<{ base64: string | null; connected: boolean }> {
  if (activeProvider() === "zapi") return getZapiQrCode()
  if (activeProvider() === "meta") return { base64: null, connected: (await situacaoMeta()).conectado } // sem QR na API oficial
  // Evolution: usa a rota existente /api/whatsapp/qrcode (que chama o helper).
  return { base64: null, connected: false }
}

export async function disconnectInstance(): Promise<boolean> {
  if (activeProvider() === "zapi") return disconnectZapi()
  if (activeProvider() === "meta") return false // a conexão é gerida no painel da Meta
  const apiUrl = process.env.EVOLUTION_API_URL
  const apiKey = process.env.EVOLUTION_API_KEY
  const instance = process.env.EVOLUTION_INSTANCE_NAME
  if (!apiUrl || !apiKey || !instance) return false
  const res = await evolutionFetch(`${apiUrl}/instance/logout/${instance}`, {
    label: "evolution:logout",
    method: "DELETE",
    headers: { apikey: apiKey },
    timeoutMs: 8_000,
    maxAttempts: 1,
  })
  return res.ok
}
