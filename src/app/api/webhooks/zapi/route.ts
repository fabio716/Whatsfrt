// ═══════════════════════════════════════════════════════════════════════════
// Z-API Webhook handler
//
// Z-API manda payloads diferentes para cada tipo de evento, identificados
// pelo campo "type":
//   - ReceivedCallback       → mensagem recebida (inbound)
//   - MessageStatusCallback  → status (SENT/DELIVERED/READ)
//   - DisconnectedCallback   → WhatsApp Web desconectou
//   - ConnectedCallback      → WhatsApp Web (re)conectou
//   - SendStatusCallback     → confirmação de envio (ignorado, já tracking)
//
// Auth: se ZAPI_CLIENT_TOKEN estiver setada, validamos via header "Client-Token".
// Se não, aceitamos mas logamos warning.
// ═══════════════════════════════════════════════════════════════════════════

import { NextRequest, NextResponse } from "next/server"
import { registrarOptOutSePedido } from "@/lib/optOut"
import { timingSafeEqual } from "node:crypto"
import { prisma } from "@/lib/prisma"
import { ChatStatus, MessageDirection, MessageStatus } from "@/generated/prisma/enums"
import { broadcast, broadcastSystemEvent } from "@/lib/sse-emitter"
import { saveMediaBuffer } from "@/lib/mediaStorage"
import { safeFetchBuffer } from "@/lib/safeFetch"
import { enqueueInbound } from "@/lib/reliability/queue"
import { abandonRating, applyRating, encerrarPesquisa, parseRating, responderPesquisa, sessaoEmPesquisa, PERGUNTA_TEMPO } from "@/lib/serviceTracking"
import { ehDespedida } from "@/lib/despedida"
import { sendTextOk } from "@/lib/whatsapp"
import { findOrCreateContact } from "@/lib/contactLookup"
import { sendPushToUsers } from "@/lib/push"
import { BusinessHoursValidator } from "@/lib/ura/businessHours"
import { avisarFerias, tentarAtendenteVirtual } from "@/lib/atendenteVirtual"
import { ausenciaDe, primeiroRecado } from "@/lib/ausencia"
import { feriasParaContato } from "@/lib/ferias"

export const dynamic = "force-dynamic"
export const fetchCache = "force-no-store"

// ─── Payload types ───────────────────────────────────────────────────────────

interface ZapiTextPayload {
  type: "ReceivedCallback"
  instanceId?: string
  messageId: string
  phone: string                 // sender's phone
  fromMe?: boolean
  momment?: number
  senderName?: string
  chatName?: string
  senderPhoto?: string | null
  isGroup?: boolean
  participantPhone?: string
  // referenceMessageId: presente quando a mensagem é uma RESPOSTA (quote) a
  // outra — a Z-API varia onde coloca o campo, então aceitamos os dois lugares.
  referenceMessageId?: string
  text?: { message: string; referenceMessageId?: string }
  image?: { imageUrl?: string; mimeType?: string; caption?: string; thumbnailUrl?: string }
  video?: { videoUrl?: string; mimeType?: string; caption?: string }
  audio?: { audioUrl?: string; mimeType?: string }
  document?: { documentUrl?: string; mimeType?: string; fileName?: string; caption?: string }
  // Figurinha. A Z-API manda como objeto ({stickerUrl}) e, em algumas
  // versões, a URL crua numa string — daí os dois formatos aqui.
  sticker?: { stickerUrl?: string; mimeType?: string } | string
  // Cliente compartilhou um contato do WhatsApp (cartão de visita/vCard) —
  // sem tratar isso a mensagem chegava sem body e sem media, virando um
  // balão vazio na tela do agente.
  contact?: SharedContact
  contacts?: SharedContact[]
  // Presente quando o callback é uma REAÇÃO (não uma mensagem normal) — o
  // cliente reagiu com emoji numa mensagem nossa ou dele mesmo. value="" =
  // removeu a reação.
  reaction?: {
    value?: string
    referencedMessage?: { messageId?: string }
  }
  // Tipos que antes caíam no aviso "o sistema ainda não mostra". Formatos
  // conforme a doc da Z-API; todos opcionais e lidos com cuidado, porque a
  // Z-API varia os campos entre versões.
  location?: { latitude?: number; longitude?: number; name?: string; address?: string; url?: string }
  poll?: { question?: string; name?: string; options?: Array<{ name?: string; optionName?: string } | string> }
  pollVote?: { options?: Array<{ name?: string; optionName?: string } | string> }
  buttonsResponseMessage?: { buttonId?: string; message?: string }
  listResponseMessage?: { message?: string; title?: string; selectedRowId?: string }
  templateButtonReplyMessage?: { selectedDisplayText?: string; selectedId?: string }
  // Evento de sistema (ligação, mensagem apagada, mudança de configuração...)
  // — não é texto do cliente.
  notification?: string
  // A Z-API avisa que chegou uma mensagem que o WhatsApp ainda não liberou
  // (a famosa "Aguardando mensagem").
  waitingMessage?: boolean
}

interface ZapiStatusPayload {
  type: "MessageStatusCallback"
  // Z-API usa nomes diferentes entre versões. Aceitamos qualquer um:
  messageId?: string
  id?: string
  ids?: string[]
  phone: string
  status: "SENT" | "RECEIVED" | "DELIVERED" | "READ" | "VIEWED" | "PLAYED"
}

// Extrai o messageId aceitando os 3 formatos possíveis do Z-API
function extractStatusMessageId(p: ZapiStatusPayload): string | null {
  if (p.messageId) return p.messageId
  if (p.id) return p.id
  if (Array.isArray(p.ids) && p.ids.length > 0) return p.ids[0]
  return null
}

interface ZapiConnectionPayload {
  type: "DisconnectedCallback" | "ConnectedCallback"
  phone?: string
  connected?: boolean
}

type ZapiPayload = ZapiTextPayload | ZapiStatusPayload | ZapiConnectionPayload

// ─── Auth ────────────────────────────────────────────────────────────────────

// Autenticação do webhook Z-API.
//
// Política:
//   - Produção: ZAPI_WEBHOOK_SECRET é OBRIGATÓRIO. Sem ele, a rota REJEITA
//     todo request. Sem isso, qualquer pessoa que descubra a URL pode forjar
//     mensagens inbound e status updates em nome de qualquer telefone.
//   - Desenvolvimento: tolerante (aceita sem secret) pra facilitar testes
//     locais com curl/postman.
//
// Como Z-API não permite configurar header custom no webhook, suportamos
// 3 formas de receber o secret (ordem de preferência):
//   1. Header  X-Webhook-Secret              (se algum provider permitir)
//   2. Query string  ?key=THE_SECRET         ← Z-API: usar essa
//   3. Header  Client-Token                  (legado)
function isAuthorized(request: NextRequest): boolean {
  const expected = process.env.ZAPI_WEBHOOK_SECRET

  if (!expected) {
    if (process.env.NODE_ENV === "production") {
      console.error("[CRITICAL] ZAPI_WEBHOOK_SECRET ausente em producao — rejeitando webhook")
      return false
    }
    return true // dev OK sem secret
  }

  const url = new URL(request.url)
  const received =
    request.headers.get("x-webhook-secret") ??
    url.searchParams.get("key") ??
    request.headers.get("client-token") ??
    ""

  if (!received) return false
  const a = Buffer.from(received)
  const b = Buffer.from(expected)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

// Mascara um telefone pra log — mantem so os 4 ultimos digitos visiveis.
// Reduz exposicao de PII em logs centralizados (Datadog, Splunk, etc).
function maskPhone(p: string | undefined | null): string {
  if (!p) return "<vazio>"
  const stripped = p.replace(/@.*$/, "")
  if (stripped.length <= 4) return `***${stripped}`
  return `***${stripped.slice(-4)}`
}

// Normaliza phone do Z-API ("5511999999999") pro nosso formato interno
// que usa "5511999999999@s.whatsapp.net" pra individuais e "@g.us" pra grupos.
function toWhatsappId(phone: string, isGroup: boolean): string {
  if (isGroup) return phone.endsWith("@g.us") ? phone : `${phone}@g.us`
  if (phone.includes("@")) return phone
  return `${phone}@s.whatsapp.net`
}

function extractMediaUrl(p: ZapiTextPayload): { url: string; mimetype: string; fileName?: string; caption?: string } | null {
  if (p.image?.imageUrl) return { url: p.image.imageUrl, mimetype: p.image.mimeType ?? "image/jpeg", caption: p.image.caption }
  if (p.video?.videoUrl) return { url: p.video.videoUrl, mimetype: p.video.mimeType ?? "video/mp4", caption: p.video.caption }
  if (p.audio?.audioUrl) return { url: p.audio.audioUrl, mimetype: p.audio.mimeType ?? "audio/ogg" }
  if (p.document?.documentUrl) return { url: p.document.documentUrl, mimetype: p.document.mimeType ?? "application/octet-stream", fileName: p.document.fileName, caption: p.document.caption }
  // Figurinha: sem isso a mensagem chegava sem texto e sem mídia e a vendedora
  // via uma bolha VAZIA no chat, sem saber que o cliente tinha mandado algo.
  if (p.sticker) {
    const url = typeof p.sticker === "string" ? p.sticker : p.sticker.stickerUrl
    const mime = typeof p.sticker === "string" ? undefined : p.sticker.mimeType
    if (url) return { url, mimetype: mime ?? "image/webp" }
  }
  return null
}

// Extrai nome+telefone de um vCard (campo TEL, formato "waid=5511999999999"
// ou número puro depois dos dois-pontos). Best-effort — se não achar telefone,
// mostra só o nome.
// A Z-API varia o formato entre versões: o vCard pode vir como "vcard" ou
// "vCard", e às vezes o telefone vem fora do vCard (phone/phones). Tentamos
// TODAS as fontes — sem número o cartão não serve de nada pra vendedora.
interface SharedContact {
  displayName?: string
  name?: string
  vcard?: string
  vCard?: string
  phone?: string
  phones?: string[]
}

function describeContact(c: SharedContact): string {
  const name = c.displayName?.trim() || c.name?.trim() || "Contato sem nome"
  const vcard = c.vcard ?? c.vCard
  const waidMatch = vcard?.match(/waid=(\d+)/)
  const telMatch = vcard?.match(/TEL[^:]*:\s*([+\d][\d\s.()-]*\d)/i)
  const phone = waidMatch?.[1]
    ?? telMatch?.[1]?.trim()
    ?? c.phone?.trim()
    ?? c.phones?.[0]?.trim()
  if (!phone && vcard) {
    // Último recurso: qualquer sequência longa de dígitos dentro do vCard.
    const digits = vcard.match(/\+?\d[\d\s.()-]{8,}\d/)
    if (digits) return `👤 ${name} — ${digits[0].trim()}`
  }
  return phone ? `👤 ${name} — ${phone}` : `👤 ${name}`
}

function extractContactsText(p: ZapiTextPayload): string | null {
  if (p.contact) return describeContact(p.contact)
  if (p.contacts?.length) return p.contacts.map(describeContact).join("\n")
  return null
}

const nomeDaOpcao = (o: { name?: string; optionName?: string } | string): string =>
  (typeof o === "string" ? o : o.name ?? o.optionName ?? "").trim()

// Texto legível pros tipos que não são texto/mídia comuns. null = não é
// nenhum deles.
function extractSpecialText(p: ZapiTextPayload): string | null {
  if (p.location) {
    const l = p.location
    const lugar = [l.name, l.address].filter((s) => s?.trim()).join(" — ")
    const mapa = l.url?.trim()
      || (typeof l.latitude === "number" && typeof l.longitude === "number"
        ? `https://maps.google.com/?q=${l.latitude},${l.longitude}` : "")
    return ["📍 Localização", lugar, mapa].filter(Boolean).join("\n")
  }
  if (p.poll) {
    const opcoes = (p.poll.options ?? []).map(nomeDaOpcao).filter(Boolean)
    const pergunta = (p.poll.question ?? p.poll.name ?? "").trim()
    return [`📊 Enquete${pergunta ? `: ${pergunta}` : ""}`, ...opcoes.map((o) => `• ${o}`)].join("\n")
  }
  if (p.pollVote) {
    const opcoes = (p.pollVote.options ?? []).map(nomeDaOpcao).filter(Boolean)
    return opcoes.length ? `📊 Votou na enquete: ${opcoes.join(", ")}` : "📊 Votou na enquete"
  }
  if (p.buttonsResponseMessage?.message) return p.buttonsResponseMessage.message
  if (p.listResponseMessage) {
    return p.listResponseMessage.message?.trim() || p.listResponseMessage.title?.trim() || null
  }
  if (p.templateButtonReplyMessage?.selectedDisplayText) return p.templateButtonReplyMessage.selectedDisplayText
  if (p.waitingMessage) {
    return "⏳ O WhatsApp ainda não liberou o conteúdo desta mensagem (\"Aguardando mensagem\"). Veja no celular da empresa."
  }
  return null
}

// Ligação é o único evento de sistema que vira mensagem no chat: o cliente
// tentou falar com a gente e merece retorno.
function ehLigacao(notification: string | undefined): boolean {
  return !!notification && /CALL/i.test(notification)
}

// "558422268945@s.whatsapp.net" → "+55 84 2226-8945". Usado como nome
// quando o WhatsApp não manda o nome do contato — antes aparecia o id cru.
function telefoneLegivel(whatsappId: string): string {
  const d = whatsappId.replace(/@.*$/, "").replace(/\D/g, "")
  if (d.startsWith("55") && (d.length === 12 || d.length === 13)) {
    const num = d.slice(4)
    return `+55 ${d.slice(2, 4)} ${num.slice(0, num.length - 4)}-${num.slice(-4)}`
  }
  return d ? `+${d}` : whatsappId
}

function extractText(p: ZapiTextPayload): string {
  return p.text?.message
    ?? p.image?.caption
    ?? p.video?.caption
    ?? p.document?.caption
    ?? extractContactsText(p)
    ?? extractSpecialText(p)
    ?? ""
}

async function downloadMediaToBuffer(url: string): Promise<Buffer | null> {
  // safeFetchBuffer aplica whitelist SSRF + timeout + limite de tamanho.
  return safeFetchBuffer(url)
}

// A CDN de mídia da Z-API (Backblaze) falha de forma INTERMITENTE com erro
// de rede ("fetch failed") — repetir imediatamente quase nunca resolve, mas
// com uma pausa costuma resolver. Até 4 tentativas com espera crescente.
async function downloadWithRetries(url: string): Promise<Buffer | null> {
  const delaysMs = [0, 2000, 5000, 10000]
  for (const delay of delaysMs) {
    if (delay) await new Promise((r) => setTimeout(r, delay))
    const buf = await downloadMediaToBuffer(url)
    if (buf && buf.length > 0) return buf
  }
  return null
}

// ─── Lead do site ────────────────────────────────────────────────────────────
// Toda conversa iniciada pelo botão de WhatsApp do site frtautomacao.com.br
// vai DIRETO pra agente do site (Amanda), SEM EXCEÇÃO — mesmo que o contato
// já esteja na carteira de outra vendedora. Detecção pelo texto pré-
// preenchido do botão do site. Termos extras: env SITE_LEAD_KEYWORDS
// (separados por vírgula). Agente alvo: env SITE_LEAD_AGENT_NAME (padrão
// "Amanda" — busca por nome entre agentes ativos).
const DEFAULT_SITE_KEYWORDS = [
  "frtautomacao.com.br",
  "frtautomacao",
  "vim do site",
  "vim pelo site",
  "vim atraves do site",
  "vi no site",
  "site da frt",
]

function isSiteLead(text: string): boolean {
  if (!text) return false
  const norm = text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
  const extras = (process.env.SITE_LEAD_KEYWORDS ?? "")
    .split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)
  return [...DEFAULT_SITE_KEYWORDS, ...extras].some((k) => norm.includes(k))
}

// ─── Aviso de fora do horário ────────────────────────────────────────────────
// Quem escreve fora do expediente merece saber disso e quando voltamos. A URA
// já fazia isso, MAS só para contato sem vendedora — e o lead do site é
// atribuído à agente do site na hora, então ele caía num silêncio total até
// alguém abrir o painel no dia seguinte.
//
// Manda UM aviso por período fechado: guardamos o horário da reabertura em
// offHoursNoticeUntil, então cinco mensagens de madrugada geram um aviso só.
// Cliente escreveu e a atendente dele está ausente por alguns minutos: UMA mensagem do
// assistente virtual dizendo que ela já volta (nunca repete na mesma ausência).
async function avisarAusencia(contact: {
  id: string; whatsappId: string; name: string; profilePhotoUrl: string | null
  chatStatus: ChatStatus; assignedUserId: string | null
}): Promise<void> {
  if (!contact.assignedUserId || !contact.whatsappId.endsWith("@s.whatsapp.net")) return
  const aus = await ausenciaDe(contact.assignedUserId)
  if (!aus) return
  if (!(await primeiroRecado(contact.assignedUserId, contact.id, aus.ate))) return
  const dona = await prisma.user.findUnique({ where: { id: contact.assignedUserId }, select: { name: true } })
  const nome = (dona?.name ?? "").trim().split(/\s+/)[0] || "O atendimento"
  const texto = `Olá! 😊 Aqui é o assistente virtual da FRT. ${nome} saiu por alguns minutos e já volta para falar com você. Pode deixar sua mensagem aqui: ela será vista assim que voltar!`
  const ok = await sendTextOk(contact.whatsappId, texto)
  const saved = await prisma.message.create({
    data: { body: texto, direction: MessageDirection.OUTBOUND, status: ok ? MessageStatus.SENT : MessageStatus.FAILED, contactId: contact.id, viaAtendente: true },
  })
  broadcast({
    type: "new_message",
    data: {
      id: saved.id, body: saved.body, direction: saved.direction, status: saved.status, createdAt: saved.createdAt.toISOString(),
      agentId: null, contactId: contact.id,
      contact: { id: contact.id, name: contact.name, whatsappId: contact.whatsappId, profilePhotoUrl: contact.profilePhotoUrl, chatStatus: contact.chatStatus, assignedUserId: contact.assignedUserId },
    },
  }, contact.assignedUserId)
}

async function avisarForaDoHorario(contact: {
  id: string
  whatsappId: string
  name: string
  profilePhotoUrl: string | null
  chatStatus: ChatStatus
  assignedUserId: string | null
  offHoursNoticeUntil: Date | null
}): Promise<void> {
  const agora = new Date()
  if (contact.offHoursNoticeUntil && contact.offHoursNoticeUntil > agora) return

  const expediente = await BusinessHoursValidator.check()
  if (expediente.isOpen && !expediente.isLunchTime) return

  const cfg = await prisma.uraConfig.findFirst({
    where: { isActive: true },
    select: { outOfOfficeMessage: true, lunchMessage: true },
  })
  if (!cfg) return

  let texto: string
  let avisadoAte: Date | null
  if (expediente.isLunchTime) {
    // A mensagem de almoço já diz a hora da volta — não duplicar.
    texto = cfg.lunchMessage
    avisadoAte = new Date(agora.getTime() + 60 * 60 * 1000)
  } else {
    const volta = BusinessHoursValidator.formatNextOpenTime(expediente.nextOpenTime)
    texto = `${cfg.outOfOfficeMessage}\n\n🕐 Voltamos ${volta} e entraremos em contato com você.`
    avisadoAte = expediente.nextOpenTime ?? new Date(agora.getTime() + 12 * 60 * 60 * 1000)
  }
  if (!texto.trim()) return

  const ok = await sendTextOk(contact.whatsappId, texto)
  const saved = await prisma.message.create({
    data: {
      body: texto,
      direction: MessageDirection.OUTBOUND,
      status: ok ? MessageStatus.SENT : MessageStatus.FAILED,
      contactId: contact.id,
    },
  })
  // Só marca como avisado se realmente saiu — falhou, tenta na próxima.
  if (ok) {
    await prisma.contact.update({
      where: { id: contact.id },
      data: { offHoursNoticeUntil: avisadoAte },
    })
  }
  // A vendedora vê o aviso no chat dela, pra saber o que o cliente recebeu.
  broadcast({
    type: "new_message",
    data: {
      id: saved.id, body: saved.body, direction: saved.direction,
      status: saved.status, createdAt: saved.createdAt.toISOString(),
      agentId: null, contactId: contact.id,
      contact: {
        id: contact.id,
        name: contact.name,
        whatsappId: contact.whatsappId,
        profilePhotoUrl: contact.profilePhotoUrl,
        // Acabou de virar IN_SERVICE no 5b — o objeto local ainda tem o antigo.
        chatStatus: ChatStatus.IN_SERVICE,
        assignedUserId: contact.assignedUserId,
      },
    },
  })
}

// ─── Tipo: mensagem recebida ─────────────────────────────────────────────────

async function handleReceived(p: ZapiTextPayload): Promise<void> {
  // Ignora outbound nosso voltando em loop. Mesmo com dedupe, evita trabalho.
  if (p.fromMe === true) return

  // Reação do cliente (👍❤️😂😮😢🙏) numa mensagem — não é uma mensagem nova,
  // só atualiza theirReaction na mensagem referenciada e notifica a UI.
  const referencedId = p.reaction?.referencedMessage?.messageId
  if (referencedId) {
    const target = await prisma.message.findFirst({
      where: { whatsappKeyId: referencedId },
      select: { id: true, status: true, contactId: true, contact: { select: { assignedUserId: true } } },
    })
    if (target) {
      const theirReaction = p.reaction?.value?.trim() || null
      await prisma.message.update({ where: { id: target.id }, data: { theirReaction } })
      broadcast({
        type: "message_update",
        data: { id: target.id, status: target.status, contactId: target.contactId, theirReaction },
      }, target.contact.assignedUserId)
    }
    return
  }

  const whatsappId = toWhatsappId(p.phone, !!p.isGroup)

  // Evento de sistema que não é mensagem do cliente (mensagem apagada,
  // mudança de configuração, etc.): antes virava o aviso "tipo que o sistema
  // não mostra" e ainda jogava o contato na fila de espera. Só registra.
  if (p.notification && !ehLigacao(p.notification)) {
    console.log(`[zapi-webhook] evento de sistema ignorado notification=${p.notification} phone=${p.phone}`)
    return
  }

  const messageText = ehLigacao(p.notification)
    ? `📞 O cliente tentou ligar (${/MISSED/i.test(p.notification ?? "") ? "ligação perdida" : "ligação"}${/VIDEO/i.test(p.notification ?? "") ? " de vídeo" : ""}). Retorne o contato.`
    : extractText(p)
  const pushName = p.senderName || p.chatName || telefoneLegivel(whatsappId)

  // 1 — Acha (considerando variante com/sem 9º dígito) ou cria contato
  let contact = await findOrCreateContact(whatsappId, {
    name: p.senderName,
    fallbackName: pushName,
    profilePhotoUrl: p.senderPhoto,
  })

  // 1b — LEAD DO SITE: vai direto pra agente do site, sem exceção. Se o
  // contato tinha outra vendedora, é transferido (com registro no log de
  // transferências pra auditoria).
  if (isSiteLead(messageText)) {
    const targetName = process.env.SITE_LEAD_AGENT_NAME?.trim() || "Amanda"
    const siteAgent = await prisma.user.findFirst({
      where: { isActive: true, role: "AGENT", name: { contains: targetName, mode: "insensitive" } },
      select: { id: true, name: true },
    })
    if (siteAgent && contact.assignedUserId !== siteAgent.id) {
      const fromUser = contact.assignedUserId
        ? await prisma.user.findUnique({ where: { id: contact.assignedUserId }, select: { id: true, name: true } })
        : null
      const [updated] = await prisma.$transaction([
        prisma.contact.update({
          where: { id: contact.id },
          data: {
            assignedUserId: siteAgent.id,
            lastAgentUserId: siteAgent.id,
            chatStatus: ChatStatus.IN_SERVICE,
            inServiceSince: new Date(),
            pendingDepartment: null,
          },
        }),
        prisma.contactTransferLog.create({
          data: {
            contactId: contact.id,
            contactName: contact.name,
            fromUserId: fromUser?.id ?? null,
            fromUserName: fromUser?.name ?? null,
            toUserId: siteAgent.id,
            toUserName: siteAgent.name,
          },
        }),
      ])
      contact = updated
      console.log(`[zapi-webhook] LEAD DO SITE → ${siteAgent.name}${fromUser ? ` (transferido de ${fromUser.name})` : ""}`)
    } else if (!siteAgent) {
      console.error(`[zapi-webhook] lead do site detectado, mas agente "${targetName}" não encontrado/ativo — seguiu fluxo normal`)
    }
  }

  // 2 — Baixa mídia se houver, salva privado, gera mediaUrl interno.
  // Retry 1x: a URL da Z-API às vezes falha na primeira tentativa (CDN
  // ainda propagando). Se falhar de vez, a mensagem entra COM AVISO no
  // corpo — antes ficava uma bolha vazia/quebrada e ninguém sabia que o
  // cliente tinha mandado algo.
  let media: { mediaUrl: string; mediaType: string } | null = null
  let mediaLost = false
  const rawMedia = extractMediaUrl(p)
  if (rawMedia) {
    const buf = await downloadWithRetries(rawMedia.url)
    if (buf && buf.length > 0) {
      try {
        const saved = await saveMediaBuffer(buf, rawMedia.mimetype, rawMedia.fileName)
        media = { mediaUrl: saved.mediaUrl, mediaType: saved.mediaType }
      } catch (err) {
        // Disco cheio (ENOSPC) ou erro de escrita: não derruba o webhook —
        // perder a mídia é ruim, perder a mensagem inteira é pior.
        mediaLost = true
        console.error(
          `[zapi-webhook] FALHA AO GRAVAR mídia no disco messageId=${p.messageId} ` +
          `tipo=${rawMedia.mimetype} tamanho=${buf.length} erro=${err instanceof Error ? err.message : String(err)}`,
        )
      }
    } else {
      mediaLost = true
      console.error(
        `[zapi-webhook] FALHA AO BAIXAR mídia (4 tentativas) messageId=${p.messageId} ` +
        `tipo=${rawMedia.mimetype} url=${rawMedia.url.slice(0, 120)}`,
      )
    }
  }

  // Cliente respondeu citando uma mensagem (quote do WhatsApp): localiza a
  // original pelo id do provedor e guarda o snapshot pra UI mostrar a citação.
  let quoted: { id: string; body: string; sender: string } | null = null
  const refId = p.referenceMessageId ?? p.text?.referenceMessageId
  if (refId) {
    const original = await prisma.message.findFirst({
      where: { whatsappKeyId: refId, contactId: contact.id },
      select: { id: true, body: true, direction: true, mediaType: true },
    })
    if (original) {
      const preview = original.body?.trim()
        || (original.mediaType === "image/webp" ? "🧩 Figurinha"
          : original.mediaType?.startsWith("image/") ? "🖼️ Imagem"
          : original.mediaType?.startsWith("video/") ? "🎬 Vídeo"
          : original.mediaType?.startsWith("audio/") ? "🎤 Áudio"
          : original.mediaType ? "📎 Arquivo" : "")
      quoted = {
        id: original.id,
        body: preview.slice(0, 300),
        sender: original.direction === MessageDirection.INBOUND ? (contact.name || "Cliente") : "Você",
      }
    }
  }

  // Aviso visível no chat quando a mídia se perdeu.
  const mediaKind = rawMedia?.mimetype === "image/webp" ? "uma figurinha"
    : rawMedia?.mimetype.startsWith("image/") ? "uma imagem"
    : rawMedia?.mimetype.startsWith("video/") ? "um vídeo"
    : rawMedia?.mimetype.startsWith("audio/") ? "um áudio"
    : "um arquivo"
  const naoLida = !messageText && !media && !rawMedia
  if (naoLida) {
    // Só os NOMES dos campos (nunca o conteúdo) — é o que basta pra saber
    // qual tipo ainda falta tratar, sem gravar dado do cliente no log.
    console.warn(`[zapi-webhook] tipo de mensagem não reconhecido messageId=${p.messageId} campos=${Object.keys(p).join(",")}`)
  }
  const finalText = mediaLost && !messageText
    ? `⚠️ O cliente enviou ${mediaKind}, mas não foi possível baixar. Peça para reenviar.`
    // Sem texto, sem mídia e sem falha de download = tipo de mensagem que ainda
    // não sabemos ler. Antes a vendedora via uma bolha VAZIA, sem pista de
    // que o cliente tinha mandado algo. Melhor dizer o que houve.
    // ATENÇÃO: o começo deste texto é usado pelo relatório pra não cobrar a
    // vendedora (PREFIXO_NAO_EXIBIDA em src/lib/reports/dailyReport.ts).
    : naoLida
      ? "⚠️ O cliente enviou um tipo de mensagem que o sistema ainda não mostra. Veja no celular da empresa se precisar."
      : messageText

  // 3 — Cria Message com dedupe por messageId (whatsappKeyId)
  let saved
  try {
    saved = await prisma.message.create({
      data: {
        body: finalText,
        direction: MessageDirection.INBOUND,
        status: MessageStatus.DELIVERED,
        contactId: contact.id,
        whatsappKeyId: p.messageId,
        ...(media ? { mediaUrl: media.mediaUrl, mediaType: media.mediaType } : {}),
        ...(quoted ? { quotedMsgId: quoted.id, quotedBody: quoted.body, quotedSender: quoted.sender } : {}),
      },
    })
  } catch (err) {
    if (err && typeof err === "object" && "code" in err && err.code === "P2002") {
      console.log(`[zapi-webhook] duplicata ignorada messageId=${p.messageId}`)
      return
    }
    throw err
  }

  // Cliente pediu "SAIR"/"parar": sai das próximas transmissões.
  await registrarOptOutSePedido(contact.id, messageText)

  // 4 — SSE broadcast pra UI
  broadcast({
    type: "new_message",
    data: {
      id: saved.id, body: saved.body, direction: saved.direction,
      status: saved.status, createdAt: saved.createdAt.toISOString(),
      agentId: saved.agentId, contactId: contact.id,
      mediaUrl: saved.mediaUrl, mediaType: saved.mediaType,
      quotedMsgId: saved.quotedMsgId, quotedBody: saved.quotedBody, quotedSender: saved.quotedSender,
      contact: {
        id: contact.id, whatsappId: contact.whatsappId,
        name: contact.name, profilePhotoUrl: contact.profilePhotoUrl,
        chatStatus: contact.chatStatus,
        assignedUserId: contact.assignedUserId,
      },
    },
  })

  // 4b — Push real (funciona com o navegador fechado). Vai pro agente dono
  // do contato; sem dono ainda (fila), vai pra todos os admins.
  void (async () => {
    const targetIds = contact.assignedUserId
      ? [contact.assignedUserId]
      : (await prisma.user.findMany({ where: { role: "ADMIN", isActive: true }, select: { id: true } })).map((u) => u.id)
    await sendPushToUsers(targetIds, {
      title: contact.name || "Novo cliente",
      body: media ? "📎 Anexo" : finalText,
      tag: `chat-${contact.id}`,
      url: "/admin/chats",
    })
  })()

  // 5a — Contato na pesquisa de satisfação (3 perguntas + mensagem). A mensagem pode ser uma
  // resposta, uma despedida ("obrigado") ou um assunto novo. Só número no COMEÇO da mensagem é
  // nota: "preciso de 1 peça" NÃO é avaliação.
  if (contact.chatStatus === ChatStatus.AWAITING_RATING) {
    const responder = async (texto: string) => {
      const ok = await sendTextOk(contact.whatsappId, texto)
      await prisma.message.create({
        data: { body: texto, direction: MessageDirection.OUTBOUND, status: ok ? MessageStatus.SENT : MessageStatus.FAILED, contactId: contact.id },
      })
    }
    const pesquisa = await sessaoEmPesquisa(contact.id)
    if (pesquisa) {
      // Já respondeu a pergunta 1: está no tempo, no "foi resolvido?" ou na mensagem.
      const naMensagem = pesquisa.etapa === "MENSAGEM"
      if (!messageText.trim() || (ehDespedida(messageText) && !naMensagem)) { await encerrarPesquisa(contact.id, pesquisa.id); return }
      if (naMensagem && ehDespedida(messageText)) { await encerrarPesquisa(contact.id, pesquisa.id); return }
      const r = await responderPesquisa(contact.id, pesquisa, messageText)
      if (r.entendeu) { if (r.proxima) await responder(r.proxima); return }
      // Não era resposta da pergunta: encerra a pesquisa e atende o assunto novo normalmente.
      await encerrarPesquisa(contact.id, pesquisa.id)
      contact = { ...contact, chatStatus: ChatStatus.IDLE, assignedUserId: null }
    } else {
      const parsed = parseRating(messageText)
      if (parsed) {
        const { sessionId } = await applyRating(contact.id, parsed.rating, parsed.comment)
        if (sessionId) await responder(PERGUNTA_TEMPO)
        return
      }
      // Despedida ou mensagem sem texto: continua aguardando a nota, sem responder.
      if (ehDespedida(messageText) || !messageText.trim()) return
      // Assunto novo: desiste da pesquisa e atende o cliente normalmente (antes a mensagem era ignorada).
      await abandonRating(contact.id)
      contact = { ...contact, chatStatus: ChatStatus.IDLE, assignedUserId: null }
    }
  }

  // 5b — Contato com agente atribuído: marca IN_SERVICE
  if (contact.assignedUserId !== null) {
    if (contact.chatStatus !== ChatStatus.IN_SERVICE) {
      await prisma.contact.update({
        where: { id: contact.id },
        data: { chatStatus: ChatStatus.IN_SERVICE },
      })
    }
    // Fora do expediente a vendedora não vai responder agora — o cliente
    // precisa saber disso e quando voltamos. Vale inclusive pro lead do site,
    // que é atribuído na hora e por isso nunca passava pela URA.
    // O atendente virtual conversa no lugar do aviso; desligado ou com
    // falha, vale o aviso de sempre.
    const expediente = await BusinessHoursValidator.check()
    // FÉRIAS COLETIVAS: a atendente do cliente não está. O assistente conversa no lugar dela e
    // agenda o retorno para a volta; se ele não puder, vai o aviso fixo de férias.
    const emFerias = Boolean(await feriasParaContato(contact.whatsappId))
    if (emFerias) {
      const iaFerias = await tentarAtendenteVirtual(contact, "FERIAS", () => avisarFerias(contact)).catch(() => false)
      if (!iaFerias) await avisarFerias(contact).catch((e: unknown) => console.error("[férias] aviso falhou:", e instanceof Error ? e.message : e))
    }
    // Atendente "ausente" (banheiro, saiu da posição…): o assistente avisa o cliente UMA vez.
    if (!emFerias && expediente.isOpen && !expediente.isLunchTime) {
      // Atendente escolhida ausente: o assistente virtual assume, conversa e agenda o retorno.
      // Se ele estiver desligado ou não puder, vale o aviso simples de sempre.
      const ausente = contact.assignedUserId ? await ausenciaDe(contact.assignedUserId) : null
      const iaAssumiu = ausente
        ? await tentarAtendenteVirtual(contact, "AUSENCIA", () => avisarAusencia(contact)).catch(() => false)
        : false
      if (!iaAssumiu) await avisarAusencia(contact).catch((e: unknown) => console.error("[ausência] aviso falhou:", e instanceof Error ? e.message : e))
    }
    if (!emFerias && (!expediente.isOpen || expediente.isLunchTime)) {
      const assumiu = await tentarAtendenteVirtual(
        contact,
        expediente.isLunchTime ? "ALMOCO" : "NOITE",
        () => avisarForaDoHorario(contact),
      )
      if (!assumiu) await avisarForaDoHorario(contact)
    }
    return
  }

  // 5c — Sem agente: enfileira URA na fila durável
  await enqueueInbound({
    whatsappKeyId: p.messageId,
    whatsappId: contact.whatsappId,
    messageText,
    contactName: contact.name,
  })
}

// ─── Tipo: status (entregue/lido) ────────────────────────────────────────────

interface StatusUpdateResult {
  matched: boolean
  skipped?: string
  oldStatus?: string
  newStatus?: string
}

async function handleMessageStatus(p: ZapiStatusPayload): Promise<StatusUpdateResult> {
  const isRead = p.status === "READ" || p.status === "VIEWED" || p.status === "PLAYED"
  const isDelivered = p.status === "DELIVERED" || p.status === "RECEIVED"
  if (!isRead && !isDelivered) return { matched: false, skipped: `status=${p.status}` }

  const messageId = extractStatusMessageId(p)
  if (!messageId) return { matched: false, skipped: `no messageId in payload (keys: ${Object.keys(p).join(",")})` }

  const newStatus = isRead ? MessageStatus.READ : MessageStatus.DELIVERED

  // Recibos de TRANSMISSAO (CampaignLog): campanhas so criam linha em CampaignLog,
  // nunca em Message. Por isso atualizamos aqui ANTES de procurar a Message —
  // senao o recibo batia no early-return de "Message nao encontrada" e a
  // transmissao ficava eternamente como "nao recebido".
  // Guarda de ordem: um DELIVERED atrasado nao rebaixa um log ja em READ.
  const campaignUpd = await prisma.campaignLog.updateMany({
    where: isRead
      ? { messageKeyId: messageId }
      : { messageKeyId: messageId, status: { not: "READ" } },
    data: isRead
      ? { status: "READ", readAt: new Date(), deliveredAt: new Date() }
      : { status: "DELIVERED", deliveredAt: new Date() },
  })

  const message = await prisma.message.findFirst({
    where: { whatsappKeyId: messageId },
    select: {
      id: true,
      contactId: true,
      status: true,
      contact: { select: { whatsappId: true } },
    },
  })
  if (!message) {
    // Sem Message de chat: se o recibo bateu numa transmissao, foi sucesso.
    if (campaignUpd.count > 0) return { matched: true, newStatus }
    return { matched: false, skipped: `messageId=${messageId} not found in DB` }
  }

  // Anti-spoofing relaxado: o campo p.phone do Z-API nem sempre eh o
  // destinatario (pode vir como phoneDevice/sender em alguns callbacks).
  // Em vez de REJEITAR o update, apenas logamos warning quando diferente.
  // Defesa principal eh o secret de webhook (so o Z-API consegue chamar);
  // o phone-check seria reforco que pode causar falsos negativos.
  const expectedPhone = message.contact.whatsappId.replace(/@.*$/, "")
  const receivedPhone = (p.phone ?? "").replace(/@.*$/, "")
  if (receivedPhone && expectedPhone && receivedPhone !== expectedPhone) {
    console.warn(`[zapi-webhook] phone mismatch (nao bloqueando) messageId=${messageId} expected=${maskPhone(expectedPhone)} got=${maskPhone(receivedPhone)}`)
  }

  const ranks: Record<string, number> = { PENDING: 0, SENT: 1, FAILED: 1, DELIVERED: 2, READ: 3 }
  if ((ranks[newStatus] ?? 0) <= (ranks[message.status] ?? 0)) {
    return { matched: true, skipped: `already at ${message.status}`, oldStatus: message.status, newStatus }
  }

  await prisma.message.update({
    where: { id: message.id },
    data: { status: newStatus },
  })

  broadcast({
    type: "message_update",
    data: { id: message.id, status: newStatus, contactId: message.contactId },
  })

  return { matched: true, oldStatus: message.status, newStatus }
}

// ─── Tipo: conexão (banner vermelho ↔ verde) ─────────────────────────────────

function handleConnection(p: ZapiConnectionPayload): void {
  const isConnected = p.type === "ConnectedCallback" || p.connected === true
  const state = isConnected ? "open" : "close"
  console.warn(`[zapi-webhook] Z-API reportou estado: ${state}`)
  broadcastSystemEvent({ type: "evolution_state", state })
}

// ─── Route ───────────────────────────────────────────────────────────────────

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!isAuthorized(request)) {
    console.error("[CRITICAL] z-api webhook 403 — Client-Token mismatch", {
      ip: request.headers.get("x-forwarded-for") ?? request.headers.get("x-real-ip"),
      receivedKeyLength: (request.headers.get("client-token") ?? "").length,
      hasExpected: !!process.env.ZAPI_CLIENT_TOKEN,
      at: new Date().toISOString(),
    })
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  let payload: ZapiPayload
  try {
    payload = (await request.json()) as ZapiPayload
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
  }

  // Log estratégico — todo webhook que chega aparece aqui pra debug.
  if (payload.type === "MessageStatusCallback") {
    const p = payload as ZapiStatusPayload
    console.log(`[zapi-webhook] type=MessageStatusCallback status=${p.status} messageId=${extractStatusMessageId(p)} (raw keys: ${Object.keys(p).join(",")})`)
  } else if (payload.type === "ReceivedCallback") {
    console.log(`[zapi-webhook] type=ReceivedCallback from=${maskPhone((payload as ZapiTextPayload).phone)}`)
  } else {
    console.log(`[zapi-webhook] type=${payload.type}`)
  }

  try {
    switch (payload.type) {
      case "ReceivedCallback":
        await handleReceived(payload)
        return NextResponse.json({ received: true, processed: true, event: payload.type })

      case "MessageStatusCallback": {
        const result = await handleMessageStatus(payload)
        console.log(`[zapi-webhook] status update result:`, result)
        return NextResponse.json({ received: true, processed: true, event: payload.type, ...result })
      }

      case "ConnectedCallback":
      case "DisconnectedCallback":
        handleConnection(payload)
        return NextResponse.json({ received: true, processed: true, event: payload.type })

      default:
        return NextResponse.json({ received: true, processed: false, event: (payload as { type?: string }).type })
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown"
    console.error("[zapi-webhook] erro:", msg)
    // Retorna 200 mesmo com erro pra Z-API não reenviar em loop (já temos dedupe)
    return NextResponse.json({ received: true, error: msg }, { status: 200 })
  }
}
