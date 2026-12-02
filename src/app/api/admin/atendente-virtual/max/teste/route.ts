import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { requireAdmin, isErrorResponse } from "@/lib/auth"
import { getAtendenteConfig } from "@/lib/atendenteVirtual"
import { enviarFigurinhaDeTeste, maxValePara, regraDe } from "@/lib/max/figurinhas"

export const dynamic = "force-dynamic"

// Envia UMA figurinha de teste para um número da lista de teste do MAX. Só admin.
// O número precisa já ter conversa no sistema (a figurinha entra no histórico dela).
export async function POST(request: NextRequest): Promise<NextResponse> {
  const auth = await requireAdmin(request)
  if (isErrorResponse(auth)) return auth
  const c = (await request.json().catch(() => null)) as { id?: unknown; animada?: unknown; numero?: unknown } | null
  const id = typeof c?.id === "string" ? c.id : ""
  const digitos = (typeof c?.numero === "string" ? c.numero : "").replace(/\D/g, "")
  if (!regraDe(id)) return NextResponse.json({ erro: "Figurinha desconhecida." }, { status: 400 })
  if (digitos.length < 10) return NextResponse.json({ erro: "Informe o número de teste com DDD." }, { status: 400 })
  const cfg = await getAtendenteConfig()
  if (!cfg.maxNumerosTeste.trim()) return NextResponse.json({ erro: "Cadastre e salve a lista de números de teste do MAX antes de enviar um teste." }, { status: 400 })
  const contato = (await prisma.contact.findMany({
    where: { whatsappId: { endsWith: `${digitos.slice(-8)}@s.whatsapp.net` } },
    select: { id: true, whatsappId: true, name: true, profilePhotoUrl: true, chatStatus: true, assignedUserId: true },
    take: 5,
  })).find((k) => maxValePara({ maxAtivo: true, maxNumerosTeste: cfg.maxNumerosTeste }, k.whatsappId))
  if (!contato) return NextResponse.json({ erro: "Esse número não está na lista de teste do MAX ou ainda não tem conversa no sistema." }, { status: 400 })
  const r = await enviarFigurinhaDeTeste({ contato, id, cfg, animada: c?.animada === true })
  if (!r.enviada) return NextResponse.json({ erro: `Não enviada: ${r.motivo}.` }, { status: 409 })
  return NextResponse.json({ ok: true })
}
