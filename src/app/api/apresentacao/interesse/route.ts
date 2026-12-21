import { NextRequest, NextResponse } from "next/server"
import { redis } from "@/lib/redis"
import { checkRateLimit } from "@/lib/rateLimit"
import { emailConfigurado, enviarEmail } from "@/lib/email"

// "Tenho interesse" da apresentação pública /max-atendimento.
// Chega por e-mail na caixa do MAX Atendimento e fica guardado no Redis
// (cópia de segurança por 180 dias). Só aceita com a autorização marcada (LGPD).
// Para onde vai o aviso: APRESENTACAO_EMAIL_DESTINO no .env (um ou mais, separados
// por vírgula); sem ele, a caixa do MAX Atendimento.
const DESTINO_PADRAO = "frtwhats@frtautomacao.com.br"
const destinos = () => (process.env.APRESENTACAO_EMAIL_DESTINO || DESTINO_PADRAO).split(",").map((e) => e.trim()).filter(Boolean)
const LISTA = "apres:max:interesses"
const GUARDA_DIAS = 180
const FUNCIONARIOS = new Set(["1 a 5", "6 a 20", "21 a 50", "51 a 200", "Mais de 200"])

const txt = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "")
const erro = (msg: string, status = 400) => NextResponse.json({ ok: false, erro: msg }, { status })

export async function POST(req: NextRequest) {
  const origem = req.headers.get("origin")
  if (!origem || !/^https?:\/\/((www\.)?frtwhats\.com|localhost(:\d+)?)$/.test(origem)) return erro("Origem não permitida.", 403)
  const ip = (req.headers.get("x-forwarded-for") ?? req.headers.get("x-real-ip") ?? "desconhecido").split(",")[0].trim().slice(0, 45)
  const lim = await checkRateLimit(`apres:interesse:${ip}`, 5, 3600)
  if (!lim.allowed) return erro("Muitos envios seguidos. Tente de novo mais tarde.", 429)

  const bruto = await req.text().catch(() => "")
  if (bruto.length > 4000) return erro("Dados grandes demais.")
  let b: Record<string, unknown>
  try { b = JSON.parse(bruto) as Record<string, unknown> } catch { return erro("Dados inválidos.") }

  // Campo isca: pessoa não vê, robô preenche. Responde "ok" para não ensinar o robô.
  if (txt(b.sobrenome, 80)) return NextResponse.json({ ok: true })
  if (b.consentimento !== true) return erro("Marque a autorização para entrarmos em contato.")

  const d = {
    nome: txt(b.nome, 80), whatsapp: txt(b.whatsapp, 20).replace(/\D/g, ""), empresa: txt(b.empresa, 120), ramo: txt(b.ramo, 120),
    site: txt(b.site, 160), funcionarios: txt(b.funcionarios, 20), usaSolucao: b.usaSolucao === "sim" ? "sim" : b.usaSolucao === "nao" ? "não" : "",
    qualSolucao: txt(b.qualSolucao, 120), desenvolvedorSite: txt(b.desenvolvedorSite, 120),
  }
  if (d.nome.length < 2) return erro("Informe o seu nome.")
  if (d.whatsapp.length < 10 || d.whatsapp.length > 13) return erro("Informe um WhatsApp com DDD.")
  if (d.empresa.length < 2) return erro("Informe o nome da empresa.")
  if (d.ramo.length < 2) return erro("Conte o ramo da empresa.")
  if (!FUNCIONARIOS.has(d.funcionarios)) return erro("Escolha a quantidade de funcionários.")

  const quando = new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })
  const fone = d.whatsapp.length <= 11 ? `55${d.whatsapp}` : d.whatsapp
  const texto = [
    `Novo interesse no teste do MAX Atendimento (apresentação) — ${quando}`,
    "",
    `Nome: ${d.nome}`,
    `WhatsApp: +${fone}  (https://wa.me/${fone})`,
    `Empresa: ${d.empresa}`,
    `Ramo: ${d.ramo}`,
    `Site: ${d.site || "não informou"}`,
    `Funcionários: ${d.funcionarios}`,
    `Já usa solução parecida: ${d.usaSolucao || "não informou"}${d.usaSolucao === "sim" && d.qualSolucao ? ` (${d.qualSolucao})` : ""}`,
    `Quem desenvolveu o site: ${d.desenvolvedorSite || "não informou"}`,
    "",
    `Autorizou contato pelo WhatsApp sobre o teste (LGPD), em ${quando}.`,
  ].join("\n")

  let guardou = false
  try {
    guardou = (await redis.lpush(LISTA, JSON.stringify({ ...d, whatsapp: fone, quando, consentimento: true }))) > 0
    if (guardou) await redis.expire(LISTA, GUARDA_DIAS * 24 * 3600)
  } catch {
    guardou = false
  }
  const mandou = await enviarEmail(destinos(), `MAX Atendimento: interesse de ${d.empresa}`, texto).catch(() => false)
  if (!mandou) console.warn(`[APRESENTACAO] interesse recebido (guardado: ${guardou ? "sim" : "não"}), mas o e-mail não saiu: ${emailConfigurado() ? "falha no envio (ver [EMAIL])" : "SMTP não configurado no servidor"}`)
  if (!guardou && !mandou) return erro("Não consegui enviar agora. Tente de novo em instantes.", 500)
  return NextResponse.json({ ok: true })
}
