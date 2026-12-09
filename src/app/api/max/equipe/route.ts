import { NextRequest, NextResponse } from "next/server"
import { requireSession, isErrorResponse } from "@/lib/auth"
import { checkRateLimit } from "@/lib/rateLimit"
import { MAX_TEXTO_EQUIPE, conversaEquipe, primeiroNome, responderEquipe } from "@/lib/maxEquipe"
import { prepararFala, vozLigada } from "@/lib/vozMax"

export const dynamic = "force-dynamic"

// MAX da equipe (widget em modo equipe dentro do FRTWhats). Só a pessoa logada.
export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireSession(request)
  if (isErrorResponse(auth)) return auth
  const [nome, conversa] = await Promise.all([primeiroNome(auth.id), conversaEquipe(auth.id)])
  const saudacao = `Oi, ${nome}! 👋 Eu sou o MAX. Posso te ajudar com produto, preço, assistência, uma resposta pro cliente ou os seus retornos. Manda!`
  return NextResponse.json({
    ok: true, ligado: true, equipe: true, voz: vozLigada(), saudacao, nome,
    vozSaudacao: conversa.length ? null : await prepararFala(saudacao),
    conversa: conversa.map((t) => ({ de: t.de === "pessoa" ? "visitante" : "max", texto: t.texto })),
  })
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const auth = await requireSession(request)
  if (isErrorResponse(auth)) return auth
  const corpo = (await request.json().catch(() => null)) as { texto?: unknown } | null
  const texto = typeof corpo?.texto === "string" ? corpo.texto.trim().slice(0, MAX_TEXTO_EQUIPE) : ""
  if (!texto) return NextResponse.json({ ok: false, erro: "Mensagem vazia." }, { status: 400 })
  const limite = await checkRateLimit(`rl:max-equipe:${auth.id}`, 60, 3600)
  if (!limite.allowed) return NextResponse.json({ ok: true, resposta: "Ufa, conversamos muito nesta hora! 😄 Me dá um respiro e daqui a pouco eu volto.", figurinha: "pensamento", voz: null })
  return NextResponse.json({ ok: true, ...(await responderEquipe(auth.id, texto)) })
}
