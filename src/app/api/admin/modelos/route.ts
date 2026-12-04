import { NextRequest, NextResponse } from "next/server"
import { requireAdmin, isErrorResponse } from "@/lib/auth"
import { apagarModeloMeta, contarVariaveis, criarModeloMeta, listarModelosMeta, type CategoriaModelo } from "@/lib/meta"

export const dynamic = "force-dynamic"

// Modelos de mensagem da API oficial (Meta). Só administrador cria e apaga.
export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdmin(request)
  if (isErrorResponse(auth)) return auth
  return NextResponse.json(await listarModelosMeta())
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdmin(request)
  if (isErrorResponse(auth)) return auth
  const c = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const txt = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").trim().slice(0, max) : "")
  const nome = txt(c?.nome, 100).toLowerCase()
  const corpo = txt(c?.corpo, 1024)
  const categoria = c?.categoria === "MARKETING" ? "MARKETING" : "UTILITY"
  const exemplos = Array.isArray(c?.exemplos) ? (c.exemplos as unknown[]).map((e) => txt(e, 200)) : []
  const botoesResposta = Array.isArray(c?.botoesResposta) ? (c.botoesResposta as unknown[]).map((b) => txt(b, 25)).filter(Boolean).slice(0, 3) : []
  const siteTexto = txt(c?.siteTexto, 25)
  const siteUrl = txt(c?.siteUrl, 2000)

  if (!/^[a-z0-9_]{3,100}$/.test(nome)) return NextResponse.json({ erro: "Nome do modelo: só letras minúsculas sem acento, números e _ (ex.: retorno_combinado)." }, { status: 400 })
  if (!corpo) return NextResponse.json({ erro: "Escreva o texto do modelo." }, { status: 400 })
  const n = contarVariaveis(corpo)
  const usados = new Set([...corpo.matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map((m) => Number(m[1])))
  for (let i = 1; i <= n; i++) if (!usados.has(i)) return NextResponse.json({ erro: `Os campos precisam seguir a ordem {{1}}, {{2}}…: falta o {{${i}}}.` }, { status: 400 })
  if (/^\s*\{\{\d+\}\}|\{\{\d+\}\}\s*[.!?]?\s*$/.test(corpo)) return NextResponse.json({ erro: "A Meta recusa modelo que começa ou termina com um campo {{n}}. Coloque texto antes e depois." }, { status: 400 })
  if (exemplos.length < n || exemplos.slice(0, n).some((e) => !e)) return NextResponse.json({ erro: `Preencha um exemplo para cada campo (${n}). A Meta usa os exemplos na análise.` }, { status: 400 })
  if (siteUrl && !/^https:\/\//i.test(siteUrl)) return NextResponse.json({ erro: "O link do botão precisa começar com https://" }, { status: 400 })

  const r = await criarModeloMeta({
    nome, categoria: categoria as CategoriaModelo, idioma: "pt_BR", corpo, exemplos: exemplos.slice(0, n),
    cabecalho: txt(c?.cabecalho, 60) || undefined, rodape: txt(c?.rodape, 60) || undefined,
    botoesResposta, ...(siteUrl ? { botaoSite: { texto: siteTexto || "Visitar site", url: siteUrl } } : {}),
  })
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: 400 })
  return NextResponse.json({ ok: true, status: r.status })
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdmin(request)
  if (isErrorResponse(auth)) return auth
  const nome = request.nextUrl.searchParams.get("nome") ?? ""
  if (!/^[a-z0-9_]{1,100}$/.test(nome)) return NextResponse.json({ erro: "Modelo inválido." }, { status: 400 })
  const r = await apagarModeloMeta(nome)
  return r.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ erro: r.erro }, { status: 400 })
}
