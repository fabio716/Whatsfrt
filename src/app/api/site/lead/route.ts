import { NextRequest, NextResponse } from "next/server"
import { origemPermitida, siteChatLigado } from "@/lib/siteChat"
import { checkRateLimit } from "@/lib/rateLimit"
import { registrarProposta, telefoneBr } from "@/lib/leadSite"

// Formulário OPCIONAL do MAX no site: o visitante deixa o contato para receber uma
// proposta. Só com consentimento marcado. CORS só para os domínios da loja.
function cors(origem: string | null): Record<string, string> {
  return origemPermitida(origem)
    ? { "Access-Control-Allow-Origin": origem!, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", Vary: "Origin" }
    : { Vary: "Origin" }
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, { status: 204, headers: cors(req.headers.get("origin")) })
}

const txt = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "")

export async function POST(req: NextRequest) {
  const origem = req.headers.get("origin")
  const h = cors(origem)
  if (!origemPermitida(origem)) return NextResponse.json({ ok: false, erro: "Origem não permitida" }, { status: 403, headers: h })
  if (!siteChatLigado()) return NextResponse.json({ ok: false, erro: "Indisponível agora" }, { status: 503, headers: h })
  const ip = (req.headers.get("x-forwarded-for") ?? req.headers.get("x-real-ip") ?? "desconhecido").split(",")[0].trim()
  const lim = await checkRateLimit(`site:lead:${ip}`, 5, 3600)
  if (!lim.allowed) return NextResponse.json({ ok: false, erro: "Muitos pedidos. Tente mais tarde." }, { status: 429, headers: h })

  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (!b || b.consentimento !== true) return NextResponse.json({ ok: false, erro: "É preciso marcar a autorização para receber a proposta." }, { status: 400, headers: h })
  const nome = txt(b.nome, 80), telefone = txt(b.telefone, 30), email = txt(b.email, 120), empresa = txt(b.empresa, 120), resumo = txt(b.resumo, 300)
  if (nome.length < 2) return NextResponse.json({ ok: false, erro: "Informe seu nome." }, { status: 400, headers: h })
  if (!telefoneBr(telefone)) return NextResponse.json({ ok: false, erro: "Informe um WhatsApp válido, com DDD." }, { status: 400, headers: h })
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return NextResponse.json({ ok: false, erro: "E-mail inválido (ou deixe em branco)." }, { status: 400, headers: h })
  try {
    await registrarProposta({ nome, telefone, email, empresa, resumo }, ip)
  } catch {
    return NextResponse.json({ ok: false, erro: "Não consegui registrar agora. Tente de novo." }, { status: 500, headers: h })
  }
  return NextResponse.json({ ok: true }, { headers: h })
}
