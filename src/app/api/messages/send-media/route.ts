import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { ChatStatus, MessageDirection, MessageStatus } from "@/generated/prisma/enums"
import { broadcast } from "@/lib/sse-emitter"
import { requireSession, isErrorResponse } from "@/lib/auth"
import { sendMedia as sendWhatsAppMedia } from "@/lib/whatsapp"
import { audioPrecisaConverter, converterAudioParaMp3 } from "@/lib/audioMeta"
import {
  isMimeAllowed,
  MAX_UPLOAD_BYTES,
  saveMediaBuffer,
} from "@/lib/mediaStorage"
import { conferirEnvioMidia, idDaArte } from "@/lib/protecaoMidia"

export async function POST(request: NextRequest): Promise<NextResponse> {
  const auth = await requireSession(request)
  if (isErrorResponse(auth)) return auth
  const session = auth

  const clientKey = request.headers.get("idempotency-key") ?? null

  let formData: FormData
  try {
    formData = await request.formData()
  } catch (err) {
    // Log detalhado — "Corpo inválido" sozinho não diz se foi upload
    // interrompido (timeout/conexão caiu no meio) ou multipart malformado.
    console.error(
      `[send-media] falha ao ler formData: content-length=${request.headers.get("content-length")} ` +
      `content-type=${request.headers.get("content-type")} erro=${err instanceof Error ? err.message : String(err)}`,
    )
    return NextResponse.json({ error: "Corpo inválido — upload pode ter sido interrompido (conexão lenta/instável). Tente de novo." }, { status: 400 })
  }

  const file      = formData.get("file") as File | null
  const contactId = formData.get("contactId") as string | null
  const caption   = (formData.get("caption") as string | null) ?? ""

  if (!file || !contactId) {
    return NextResponse.json({ error: "file e contactId são obrigatórios" }, { status: 400 })
  }

  // Curto-circuito idempotente ANTES de gravar o arquivo no disco.
  if (clientKey) {
    const existing = await prisma.message.findUnique({
      where: { clientKey },
      select: { id: true, status: true, mediaUrl: true },
    })
    if (existing) {
      return NextResponse.json({
        id: existing.id, status: existing.status, mediaUrl: existing.mediaUrl, idempotent: true,
      })
    }
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json(
      { error: `Arquivo excede o limite de ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)} MB.` },
      { status: 413 }
    )
  }

  let mediaType = file.type || "application/octet-stream"
  if (!isMimeAllowed(mediaType, file.name)) {
    return NextResponse.json({ error: `Tipo de arquivo não permitido: ${mediaType}` }, { status: 415 })
  }

  const contact = await prisma.contact.findUnique({ where: { id: contactId } })
  if (!contact) return NextResponse.json({ error: "Contato não encontrado" }, { status: 404 })

  // Chat privado: AGENT só envia mídia para contato da própria carteira.
  if (session.role === "AGENT" && contact.assignedUserId !== session.id) {
    return NextResponse.json({ error: "Sem permissão para este contato" }, { status: 403 })
  }

  if (contact.whatsappId.includes("@lid")) {
    return NextResponse.json({
      error: "Não é possível enviar para este contato. O número não é um telefone válido (formato @lid).",
    }, { status: 400 })
  }

  // Validação Z-API foi removida pra nao bloquear envio em casos onde o
  // Z-API trial retorna falso-negativo. Status FAILED da Z-API ja sinaliza
  // se a entrega nao foi possivel.

  const bytes = await file.arrayBuffer()
  let buffer = Buffer.from(bytes)
  let nomeArquivo = file.name

  // Áudio gravado no navegador (WebM): a API oficial não aceita — converte
  // para MP3 (o OGG convertido falhava na Meta de vez em quando) antes de salvar e enviar.
  if (audioPrecisaConverter(mediaType)) {
    const mp3 = await converterAudioParaMp3(buffer)
    if (mp3) {
      buffer = Buffer.from(mp3)
      mediaType = "audio/mpeg"
      nomeArquivo = `${(file.name || "audio").replace(/\.[^.]+$/, "")}.mp3`
    } else {
      return NextResponse.json({ error: "Não consegui preparar o áudio para envio. Grave de novo; se continuar, avise o administrador." }, { status: 500 })
    }
  }

  // Proteção do número: rajada, cliente que nunca respondeu, limite do dia,
  // mesma arte para muitos clientes e artes por hora (pessoa e número).
  // Áudio gravado é conversa (cada um é único): só passa pelos freios gerais.
  const ehAudio = mediaType.startsWith("audio/")
  const protecao = await conferirEnvioMidia({ agenteId: session.id, contatoId: contactId, artes: ehAudio ? [] : [idDaArte(buffer)], qtdMidias: ehAudio ? 0 : 1 })
  if (!protecao.ok) return NextResponse.json({ error: protecao.erro, code: protecao.codigo }, { status: protecao.status })
  const saved = await saveMediaBuffer(buffer, mediaType, nomeArquivo)
  const mediaUrl = saved.mediaUrl

  // Admin respondendo direto num contato que é carteira de outro agente:
  // fica privado (só o admin vê) — o dono do contato não recebe nem em
  // tempo real, nem no histórico. A carteira dele não muda.
  const isAdminOverride = Boolean(
    session.role === "ADMIN" && contact.assignedUserId && contact.assignedUserId !== session.id,
  )

  let msg
  try {
    msg = await prisma.message.create({
      data: {
        body: caption,
        direction: MessageDirection.OUTBOUND,
        status: MessageStatus.PENDING,
        contactId,
        agentId: session.id,
        clientKey,
        attempts: 0,
        mediaUrl,
        mediaType,
        adminPrivate: isAdminOverride,
      },
    })
  } catch (err) {
    if (clientKey && err && typeof err === "object" && "code" in err && err.code === "P2002") {
      const existing = await prisma.message.findUnique({
        where: { clientKey },
        select: { id: true, status: true, mediaUrl: true },
      })
      if (existing) return NextResponse.json({
        id: existing.id, status: existing.status, mediaUrl: existing.mediaUrl, idempotent: true,
      })
    }
    throw err
  }

  // Envia via provider ativo (Evolution OU Z-API). O dispatcher gera URL
  // assinada do nosso /api/media + fallback pra base64 se não houver APP_PUBLIC_URL.
  const sendResult = await sendWhatsAppMedia({
    whatsappId: contact.whatsappId,
    filename: saved.filename,
    mimetype: mediaType,
    caption,
    fileName: nomeArquivo,
    rawBase64: buffer.toString("base64"),
  })
  const finalStatus: MessageStatus = sendResult.ok ? MessageStatus.SENT : MessageStatus.FAILED
  const attempts = sendResult.attempts
  const errorMsg = sendResult.ok ? null : sendResult.errorMsg

  // Salva o messageId do provedor — necessário pra webhook MessageStatus
  // achar a mensagem e atualizar os ticks ✓✓ azul (entregue/lido).
  await prisma.message.update({
    where: { id: msg.id },
    data: {
      status: finalStatus,
      attempts,
      errorMsg,
      ...(sendResult.messageId ? { whatsappKeyId: sendResult.messageId } : {}),
    },
  })

  // Enviar mídia = estou atendendo. Promove IDLE→IN_SERVICE (mesma razão do
  // /api/messages/send): sem isso o contato ficava "Inativo" e sumia da lista.
  let effectiveStatus: ChatStatus = contact.chatStatus
  if (contact.chatStatus === ChatStatus.IDLE && contact.assignedUserId) {
    await prisma.contact.update({
      where: { id: contact.id },
      data: {
        chatStatus: ChatStatus.IN_SERVICE,
        inServiceSince: contact.inServiceSince ?? new Date(),
      },
    })
    effectiveStatus = ChatStatus.IN_SERVICE
  }

  broadcast({
    type: "new_message",
    data: {
      id: msg.id, body: caption, direction: "OUTBOUND",
      status: finalStatus, createdAt: msg.createdAt.toISOString(),
      agentId: session.id, contactId,
      mediaUrl, mediaType,
      contact: {
        id: contact.id, whatsappId: contact.whatsappId,
        name: contact.name, profilePhotoUrl: contact.profilePhotoUrl,
        chatStatus: effectiveStatus,
        assignedUserId: contact.assignedUserId,
      },
    },
  }, isAdminOverride ? null : contact.assignedUserId)

  return NextResponse.json({
    id: msg.id, status: finalStatus, mediaUrl,
    attempts, error: errorMsg,
  }, { status: finalStatus === MessageStatus.SENT ? 201 : 502 })
}
