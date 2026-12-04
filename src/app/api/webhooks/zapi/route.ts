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
// O processamento em si fica em lib/inbound/recebimento.ts (compartilhado
// com o webhook da API oficial da Meta).
// ═══════════════════════════════════════════════════════════════════════════

import { NextRequest, NextResponse } from "next/server"
import { timingSafeEqual } from "node:crypto"
import {
  extractStatusMessageId, handleConnection, handleMessageStatus, handleReceived, maskPhone,
  type ZapiPayload, type ZapiStatusPayload, type ZapiTextPayload,
} from "@/lib/inbound/recebimento"

export const dynamic = "force-dynamic"
export const fetchCache = "force-no-store"

// ─── Payload types ───────────────────────────────────────────────────────────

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
