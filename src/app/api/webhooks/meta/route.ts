// ═══════════════════════════════════════════════════════════════════════════
// Webhook da API OFICIAL do WhatsApp (Meta / Cloud API).
//
//   GET  → a Meta valida a URL (hub.verify_token = META_VERIFY_TOKEN)
//   POST → mensagens recebidas e confirmações de entrega/leitura
//
// Segurança: todo POST precisa da assinatura X-Hub-Signature-256 feita com o
// META_APP_SECRET. Sem assinatura válida, nada é processado.
// Enquanto o provedor ativo não for "meta" (WHATSAPP_PROVIDER), as MENSAGENS são
// ignoradas (evita duplicar na troca); os avisos da conta vão aos administradores sempre.
// ═══════════════════════════════════════════════════════════════════════════
import { NextRequest, NextResponse } from "next/server"
import { createHash, timingSafeEqual } from "node:crypto"
import { redis } from "@/lib/redis"
import { avisarAdminsMeta } from "@/lib/gerenteVirtual"
import { prisma } from "@/lib/prisma"
import { broadcast } from "@/lib/sse-emitter"
import { activeProvider } from "@/lib/whatsapp"
import { handleMessageStatus, handleReceived, maskPhone } from "@/lib/inbound/recebimento"
import { assinaturaValida, avisoDaConta, traduzirMensagem, traduzirStatus, type MetaWebhook } from "@/lib/inbound/meta"

export const dynamic = "force-dynamic"
export const fetchCache = "force-no-store"

export async function GET(request: NextRequest): Promise<NextResponse> {
  const p = request.nextUrl.searchParams
  const esperado = process.env.META_VERIFY_TOKEN ?? ""
  const recebido = p.get("hub.verify_token") ?? ""
  const ok = p.get("hub.mode") === "subscribe" && esperado.length > 0 && recebido.length === esperado.length
    && timingSafeEqual(Buffer.from(recebido), Buffer.from(esperado))
  if (!ok) return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  return new NextResponse(p.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } })
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const corpo = await request.text()
  if (!assinaturaValida(corpo, request.headers.get("x-hub-signature-256"), process.env.META_APP_SECRET)) {
    console.error("[meta-webhook] assinatura inválida ou META_APP_SECRET ausente — rejeitado")
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }
  let dados: MetaWebhook
  try { dados = JSON.parse(corpo) as MetaWebhook } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }) }

  // Mensagens só com a Meta ativa (evita duplicar durante a troca). Avisos da conta valem sempre.
  const metaAtiva = activeProvider() === "meta"

  const meuNumero = process.env.META_PHONE_NUMBER_ID?.trim()
  try {
    for (const entrada of dados.entry ?? []) {
      for (const mudanca of entrada.changes ?? []) {
        const valor = mudanca.value
        if (mudanca.field !== "messages" || !valor) {
          // Avisos da conta (qualidade, alertas, segurança, modelos): vão para os administradores, uma vez só.
          const aviso = valor ? avisoDaConta(mudanca.field ?? "", valor as unknown as Record<string, unknown>) : null
          if (aviso) {
            const chave = `meta:aviso:${createHash("sha1").update(JSON.stringify(mudanca)).digest("hex")}`
            if ((await redis.incr(chave)) === 1) {
              await redis.expire(chave, 86_400)
              await avisarAdminsMeta(aviso.titulo, aviso.corpo)
            }
          }
          console.log(`[meta-webhook] campo ${mudanca.field ?? "?"} ${aviso ? "avisado aos administradores" : "ignorado"}`)
          continue
        }
        if (!metaAtiva) { console.warn("[meta-webhook] mensagem recebida, mas o provedor ativo não é a Meta — ignorada"); continue }
        // Só o NOSSO número: outro número da mesma conta não entra neste sistema.
        if (meuNumero && valor.metadata?.phone_number_id && valor.metadata.phone_number_id !== meuNumero) continue

        for (const m of valor.messages ?? []) {
          console.log(`[meta-webhook] mensagem ${m.type} de ${maskPhone(m.from)}`)
          const p = await traduzirMensagem(m, valor)
          if (p) await handleReceived(p)
        }

        for (const s of valor.statuses ?? []) {
          const p = traduzirStatus(s)
          if (p) { await handleMessageStatus(p); continue }
          if (s.status === "failed") {
            // A Meta recusou a entrega depois de aceitar: marca a mensagem como FALHOU, com o motivo.
            const motivo = s.errors?.[0]?.title || s.errors?.[0]?.message || "A Meta não entregou a mensagem"
            const msg = await prisma.message.findFirst({ where: { whatsappKeyId: s.id }, select: { id: true, contactId: true } })
            await prisma.campaignLog.updateMany({ where: { messageKeyId: s.id }, data: { status: "FAILED", errorMsg: motivo.slice(0, 300) } })
            if (msg) {
              await prisma.message.update({ where: { id: msg.id }, data: { status: "FAILED", errorMsg: motivo.slice(0, 300) } })
              broadcast({ type: "message_update", data: { id: msg.id, status: "FAILED", contactId: msg.contactId } })
            }
          }
        }
      }
    }
  } catch (err) {
    // 200 mesmo com erro: a Meta reenviaria em loop (o recebimento já ignora repetidas).
    console.error("[meta-webhook] erro:", err instanceof Error ? err.message : err)
    return NextResponse.json({ received: true, error: true }, { status: 200 })
  }
  return NextResponse.json({ received: true, processed: true })
}
