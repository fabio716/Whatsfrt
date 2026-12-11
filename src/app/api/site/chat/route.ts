import { NextRequest, NextResponse } from "next/server"
import {
  MAX_TEXTO, WHATSAPP_CENTRAL, conferirLimites, lerConversa, origemPermitida, podeCutucar, responderVisitante,
  sessaoValida, siteChatLigado,
} from "@/lib/siteChat"
import { vozLigada } from "@/lib/vozMax"
import { equipeAtendendoAgora } from "@/lib/atendenteVirtual"

// Chat do MAX no site da loja. Rota pública (o visitante não tem login), chamada
// pelo widget public/widget/chat.js de dentro do site. Só aceita os domínios de
// SITE_CHAT_ORIGENS (CORS) e tem limite por visitante, por IP e por dia.

function cors(origem: string | null): Record<string, string> {
  return origemPermitida(origem)
    ? { "Access-Control-Allow-Origin": origem!, "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400", Vary: "Origin" }
    : { Vary: "Origin" }
}

function ipDe(req: NextRequest): string {
  const xff = req.headers.get("x-forwarded-for")
  return xff ? xff.split(",")[0].trim() : req.headers.get("x-real-ip") ?? "desconhecido"
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, { status: 204, headers: cors(req.headers.get("origin")) })
}

// Situação do chat + conversa do visitante (para reabrir a janela com o histórico).
export async function GET(req: NextRequest) {
  const origem = req.headers.get("origin")
  const h = cors(origem)
  // GET da própria frtwhats.com (página de teste) não manda "Origin".
  const mesmoSite = !origem && req.headers.get("sec-fetch-site") === "same-origin"
  if (!mesmoSite && !origemPermitida(origem)) return NextResponse.json({ ok: false }, { status: 403, headers: h })
  const sessao = req.nextUrl.searchParams.get("sessao")
  const conversa = siteChatLigado() && sessaoValida(sessao)
    ? (await lerConversa(sessao)).map((t) => ({ de: t.de, texto: t.texto.replace(/^\[figurinha\]\s*/, "") }))
    : []
  const equipe = await equipeAtendendoAgora().catch(() => ({ online: true }))
  return NextResponse.json({ ok: true, ligado: siteChatLigado(), voz: vozLigada(), whatsapp: WHATSAPP_CENTRAL, equipeOnline: equipe.online, conversa }, { headers: h })
}

export async function POST(req: NextRequest) {
  const origem = req.headers.get("origin")
  const h = cors(origem)
  if (!origemPermitida(origem)) return NextResponse.json({ ok: false, erro: "Origem não permitida" }, { status: 403, headers: h })
  if (!siteChatLigado()) return NextResponse.json({ ok: false, erro: "Chat desligado" }, { status: 503, headers: h })

  let body: { sessao?: unknown; texto?: unknown; pagina?: unknown; evento?: unknown; time?: unknown; propostaEnviada?: unknown }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ ok: false, erro: "JSON inválido" }, { status: 400, headers: h })
  }
  const texto = typeof body.texto === "string" ? body.texto.trim().slice(0, MAX_TEXTO) : ""
  const pagina = typeof body.pagina === "string" ? body.pagina.slice(0, 300) : ""
  const evento = body.evento === "silencio" || body.evento === "saida" ? body.evento : undefined
  if (!sessaoValida(body.sessao) || (!texto && !evento)) {
    return NextResponse.json({ ok: false, erro: "Mensagem inválida" }, { status: 400, headers: h })
  }

  // O MAX puxando conversa sozinho: no máximo 2 vezes por conversa, e só se já houve conversa.
  if (evento && (!(await lerConversa(body.sessao)).some((t) => t.de === "visitante") || !(await podeCutucar(body.sessao)))) {
    return NextResponse.json({ ok: true, nada: true }, { headers: h })
  }
  const bloqueio = await conferirLimites(body.sessao, ipDe(req))
  if (bloqueio) {
    if (evento) return NextResponse.json({ ok: true, nada: true }, { headers: h })
    return NextResponse.json({ ok: true, resposta: bloqueio, figurinha: null, whatsapp: true, resumo: "", cupom: null }, { headers: h })
  }
  // O widget é quem sabe a camisa que o MAX está vestindo e se o formulário já foi enviado.
  const time = typeof body.time === "string" ? body.time.replace(/[^\p{L}\p{N} .'-]/gu, "").trim().slice(0, 30) : ""
  const r = await responderVisitante(body.sessao, texto, pagina, evento, { time, propostaEnviada: body.propostaEnviada === true })
  return NextResponse.json({ ok: true, ...r }, { headers: h })
}
