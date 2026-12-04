// ═══════════════════════════════════════════════════════════════════════════
// Tradução do webhook da API oficial da Meta para o formato que o recebimento
// já entende (o mesmo da Z-API). Assim contato, fila, URA, assistente virtual,
// avaliação e gerente virtual funcionam igual nos dois provedores.
// ═══════════════════════════════════════════════════════════════════════════
import { createHmac, timingSafeEqual } from "node:crypto"
import { baixarMidiaMeta } from "@/lib/meta"
import type { ZapiStatusPayload, ZapiTextPayload } from "@/lib/inbound/recebimento"

// Confere o cabeçalho X-Hub-Signature-256 (HMAC-SHA256 do corpo com o segredo do app).
export function assinaturaValida(corpo: string, cabecalho: string | null, segredo: string | undefined): boolean {
  if (!segredo || !cabecalho?.startsWith("sha256=")) return false
  const esperado = Buffer.from(createHmac("sha256", segredo).update(corpo, "utf8").digest("hex"))
  const recebido = Buffer.from(cabecalho.slice(7))
  return esperado.length === recebido.length && timingSafeEqual(esperado, recebido)
}

interface MetaMidia { id?: string; mime_type?: string; caption?: string; filename?: string }
export interface MetaMensagem {
  id: string
  from: string
  timestamp?: string
  type: string
  text?: { body?: string }
  image?: MetaMidia; video?: MetaMidia; audio?: MetaMidia; document?: MetaMidia; sticker?: MetaMidia
  reaction?: { message_id?: string; emoji?: string }
  location?: { latitude?: number; longitude?: number; name?: string; address?: string; url?: string }
  contacts?: { name?: { formatted_name?: string }; phones?: { phone?: string; wa_id?: string }[] }[]
  button?: { text?: string; payload?: string }
  interactive?: { type?: string; button_reply?: { id?: string; title?: string }; list_reply?: { id?: string; title?: string; description?: string } }
  context?: { id?: string; from?: string }
  errors?: { code?: number; title?: string }[]
}
export interface MetaStatus { id: string; status: "sent" | "delivered" | "read" | "failed" | string; recipient_id?: string; errors?: { code?: number; title?: string; message?: string }[] }
export interface MetaValor {
  messaging_product?: string
  metadata?: { phone_number_id?: string; display_phone_number?: string }
  contacts?: { wa_id?: string; profile?: { name?: string } }[]
  messages?: MetaMensagem[]
  statuses?: MetaStatus[]
}
export interface MetaWebhook { object?: string; entry?: { id?: string; changes?: { field?: string; value?: MetaValor }[] }[] }

// Uma mensagem da Meta → payload do recebimento. A mídia é baixada aqui (exige o token).
export async function traduzirMensagem(m: MetaMensagem, valor: MetaValor): Promise<ZapiTextPayload | null> {
  const nome = valor.contacts?.find((c) => c.wa_id === m.from)?.profile?.name ?? valor.contacts?.[0]?.profile?.name
  const base: ZapiTextPayload = {
    type: "ReceivedCallback",
    messageId: m.id,
    phone: m.from,
    fromMe: false,
    isGroup: false,
    ...(nome ? { senderName: nome } : {}),
    ...(m.timestamp ? { momment: Number(m.timestamp) * 1000 } : {}),
    ...(m.context?.id ? { referenceMessageId: m.context.id } : {}),
  }
  switch (m.type) {
    case "text":
      return { ...base, text: { message: m.text?.body ?? "", ...(m.context?.id ? { referenceMessageId: m.context.id } : {}) } }
    case "reaction":
      return { ...base, reaction: { value: m.reaction?.emoji ?? "", referencedMessage: { messageId: m.reaction?.message_id } } }
    case "image": case "video": case "audio": case "document": case "sticker": {
      const midia = m[m.type] as MetaMidia | undefined
      const baixada = midia?.id ? await baixarMidiaMeta(midia.id) : null
      const caption = midia?.caption?.trim() || undefined
      const legenda = m.type === "image" ? { image: { caption } } : m.type === "video" ? { video: { caption } } : m.type === "document" ? { document: { caption, fileName: midia?.filename } } : {}
      return {
        ...base, ...legenda,
        midiaPronta: baixada ? { buffer: baixada.buffer, mimetype: baixada.mimetype || midia?.mime_type || "application/octet-stream", fileName: midia?.filename, caption } : null,
      }
    }
    case "location":
      return { ...base, location: { ...m.location } }
    case "contacts":
      return {
        ...base,
        contacts: (m.contacts ?? []).map((c) => ({ displayName: c.name?.formatted_name, phone: c.phones?.[0]?.wa_id ?? c.phones?.[0]?.phone })),
      }
    case "button":
      return { ...base, templateButtonReplyMessage: { selectedDisplayText: m.button?.text ?? m.button?.payload ?? "" } }
    case "interactive": {
      const r = m.interactive?.button_reply ?? m.interactive?.list_reply
      return { ...base, buttonsResponseMessage: { buttonId: r?.id, message: r?.title ?? "" } }
    }
    case "unsupported":
    default:
      // Tipo que a API oficial não entrega (ex.: enquete, mensagem temporária): avisa a equipe.
      return { ...base, text: { message: "⚠️ O cliente enviou um tipo de mensagem que a API oficial não mostra. Veja no celular da empresa." } }
  }
}

// Status da Meta → payload de status do recebimento. "failed" é tratado à parte (null aqui).
export function traduzirStatus(s: MetaStatus): ZapiStatusPayload | null {
  const mapa: Record<string, ZapiStatusPayload["status"]> = { sent: "SENT", delivered: "DELIVERED", read: "READ" }
  const st = mapa[s.status]
  return st ? { type: "MessageStatusCallback", messageId: s.id, phone: s.recipient_id ?? "", status: st } : null
}
