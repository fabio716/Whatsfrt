import { NextRequest, NextResponse } from "next/server"
import { origemPermitida, salvarAvaliacao, sessaoValida, siteChatLigado, type NotaMax, type Resolveu } from "@/lib/siteChat"
import { checkRateLimit } from "@/lib/rateLimit"

// Avaliação do MAX pelo visitante do site, no fim da conversa (opcional).
// Rota pública chamada pelo widget: só os domínios do chat, limite por IP, só os valores fixos.

const RESOLVEU: Resolveu[] = ["sim", "parte", "nao"]
const NOTAS: NotaMax[] = ["super", "bem", "melhorar"]

function cors(origem: string | null): Record<string, string> {
  return origemPermitida(origem)
    ? { "Access-Control-Allow-Origin": origem!, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400", Vary: "Origin" }
    : { Vary: "Origin" }
}

function ipDe(req: NextRequest): string {
  const xff = req.headers.get("x-forwarded-for")
  return xff ? xff.split(",")[0].trim() : req.headers.get("x-real-ip") ?? "desconhecido"
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, { status: 204, headers: cors(req.headers.get("origin")) })
}

export async function POST(req: NextRequest) {
  const origem = req.headers.get("origin")
  const h = cors(origem)
  if (!origemPermitida(origem)) return NextResponse.json({ ok: false }, { status: 403, headers: h })
  if (!siteChatLigado()) return NextResponse.json({ ok: false }, { status: 503, headers: h })
  const limite = await checkRateLimit(`site:aval:ip:${ipDe(req)}`, 20, 3600)
  if (!limite.allowed) return NextResponse.json({ ok: false }, { status: 429, headers: h })

  let body: { sessao?: unknown; resolveu?: unknown; nota?: unknown }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ ok: false }, { status: 400, headers: h })
  }
  const resolveu = RESOLVEU.find((v) => v === body.resolveu)
  const nota = NOTAS.find((v) => v === body.nota) ?? ""
  if (!sessaoValida(body.sessao) || !resolveu) return NextResponse.json({ ok: false }, { status: 400, headers: h })
  const ok = await salvarAvaliacao(body.sessao, resolveu, nota)
  return NextResponse.json({ ok }, { status: ok ? 200 : 404, headers: h })
}
