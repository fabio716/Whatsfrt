import { NextRequest, NextResponse } from "next/server"
import { timingSafeEqual } from "node:crypto"
import { sendText } from "@/lib/whatsapp"
import { checkRateLimit } from "@/lib/rateLimit"

// Envio de aviso pelo WhatsApp da central, chamado pelo sistema FRT web (agenda do técnico).
// Protegido por chave: cabeçalho "x-chave-integracao" igual à variável INTEGRACAO_CHAVE (sem a variável, a rota fica desligada).
// Só texto, para um número por vez. Não passa pelo login de atendente porque é sistema chamando sistema.

function chaveConfere(recebida: string | null): boolean {
  const esperada = process.env.INTEGRACAO_CHAVE
  if (!esperada || !recebida) return false
  const a = Buffer.from(recebida)
  const b = Buffer.from(esperada)
  return a.length === b.length && timingSafeEqual(a, b)
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!process.env.INTEGRACAO_CHAVE) {
    return NextResponse.json({ ok: false, erro: "Integração desligada: falta INTEGRACAO_CHAVE no servidor do FRTWhats" }, { status: 503 })
  }
  if (!chaveConfere(request.headers.get("x-chave-integracao"))) {
    return NextResponse.json({ ok: false, erro: "Chave de integração inválida" }, { status: 401 })
  }

  let body: { telefone?: string; texto?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: false, erro: "JSON inválido" }, { status: 400 })
  }
  const telefone = (body.telefone ?? "").replace(/\D/g, "")
  const texto = (body.texto ?? "").trim()
  if (telefone.length < 12 || telefone.length > 13) {
    return NextResponse.json({ ok: false, erro: "Telefone inválido: use 55 + DDD + número" }, { status: 400 })
  }
  if (!texto || texto.length > 2000) {
    return NextResponse.json({ ok: false, erro: "Texto vazio ou maior que 2.000 caracteres" }, { status: 400 })
  }

  const limite = await checkRateLimit(`integracao:${telefone}`, 20, 60)
  if (!limite.allowed) {
    return NextResponse.json({ ok: false, erro: "Muitos avisos para este número em pouco tempo" }, { status: 429 })
  }

  const r = await sendText(telefone, texto)
  if (!r.ok) {
    console.error("[INTEGRACAO] falha ao enviar aviso", { telefone: telefone.slice(0, 4) + "…", erro: r.errorMsg })
    return NextResponse.json({ ok: false, erro: r.errorMsg ?? "Falha no envio" }, { status: 502 })
  }
  return NextResponse.json({ ok: true, id: r.messageId ?? null })
}
