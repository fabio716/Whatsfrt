import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { requireSession, isErrorResponse } from "@/lib/auth"
import { checkRateLimit } from "@/lib/rateLimit"
import { activeProvider } from "@/lib/whatsapp"
import { listarModelosMeta, preencherModelo, sendMetaTemplateTexto } from "@/lib/meta"
import { broadcast } from "@/lib/sse-emitter"
import { ChatStatus, MessageDirection, MessageStatus } from "@/generated/prisma/enums"

export const dynamic = "force-dynamic"

// Envia um MODELO aprovado para um contato (fora da janela de 24 h só modelo é aceito).
// Mesmas regras do envio normal: agente só para a própria carteira; limite por minuto.
export async function POST(request: NextRequest): Promise<NextResponse> {
  const auth = await requireSession(request)
  if (isErrorResponse(auth)) return auth
  if (activeProvider() !== "meta") return NextResponse.json({ error: "Modelos só existem com a API oficial do WhatsApp ativa." }, { status: 400 })

  const c = (await request.json().catch(() => null)) as { contactId?: unknown; nome?: unknown; idioma?: unknown; valores?: unknown } | null
  const contactId = typeof c?.contactId === "string" ? c.contactId : ""
  const nome = typeof c?.nome === "string" ? c.nome : ""
  const valores = Array.isArray(c?.valores) ? (c.valores as unknown[]).map((v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 300) : "")) : []

  const contact = await prisma.contact.findUnique({ where: { id: contactId, deletedAt: null } })
  if (!contact) return NextResponse.json({ error: "Contato não encontrado" }, { status: 404 })
  if (auth.role === "AGENT" && contact.assignedUserId !== auth.id) return NextResponse.json({ error: "Sem permissão para este contato" }, { status: 403 })

  const burst = await checkRateLimit(`send-burst:${auth.id}`, 10, 60)
  if (!burst.allowed) return NextResponse.json({ error: `Muitas mensagens em menos de 1 minuto. Aguarde ${burst.retryAfterSec}s.` }, { status: 429 })

  // Confere o modelo na Meta: aprovado e com todos os campos preenchidos.
  const { modelos, erro } = await listarModelosMeta()
  const m = modelos.find((x) => x.nome === nome && x.status === "APPROVED" && (typeof c?.idioma !== "string" || x.idioma === c.idioma))
  if (!m) return NextResponse.json({ error: erro ?? "Modelo não encontrado ou ainda não aprovado pela Meta." }, { status: 400 })
  // Quem pediu para não receber ofertas não recebe modelo de MARKETING (retorno e aviso continuam).
  if (contact.optOutAt && m.categoria === "MARKETING") return NextResponse.json({ error: "Este cliente pediu para não receber ofertas. Use um modelo de utilidade (retorno, aviso)." }, { status: 400 })
  if (valores.length < m.variaveis || valores.slice(0, m.variaveis).some((v) => !v)) return NextResponse.json({ error: `Preencha os ${m.variaveis} campo(s) do modelo.` }, { status: 400 })

  const texto = preencherModelo(m.corpo, valores)
  const r = await sendMetaTemplateTexto(contact.whatsappId, m.nome, m.idioma, valores.slice(0, m.variaveis))
  const salva = await prisma.message.create({
    data: {
      body: texto, direction: MessageDirection.OUTBOUND, status: r.ok ? MessageStatus.SENT : MessageStatus.FAILED,
      contactId, agentId: auth.id, attempts: r.attempts, errorMsg: r.ok ? null : r.errorMsg,
      ...(r.messageId ? { whatsappKeyId: r.messageId } : {}),
    },
  })
  let status = contact.chatStatus
  if (r.ok && contact.chatStatus === ChatStatus.IDLE && contact.assignedUserId) {
    await prisma.contact.update({ where: { id: contact.id }, data: { chatStatus: ChatStatus.IN_SERVICE, inServiceSince: contact.inServiceSince ?? new Date() } })
    status = ChatStatus.IN_SERVICE
  }
  broadcast({
    type: "new_message",
    data: {
      id: salva.id, body: salva.body, direction: salva.direction, status: salva.status, createdAt: salva.createdAt.toISOString(),
      agentId: auth.id, contactId, mediaUrl: null, mediaType: null,
      contact: { id: contact.id, whatsappId: contact.whatsappId, name: contact.name, profilePhotoUrl: contact.profilePhotoUrl, chatStatus: status, assignedUserId: contact.assignedUserId },
    },
  }, contact.assignedUserId)
  return NextResponse.json({ id: salva.id, status: salva.status, error: r.ok ? null : r.errorMsg }, { status: r.ok ? 200 : 502 })
}
