import { redis } from "@/lib/redis"
import { readMediaFile } from "@/lib/mediaStorage"

// O MAX ouve áudio e vê foto do cliente (WhatsApp pela API oficial da Meta: a mídia já chega
// baixada e fica em /api/media/<arquivo>).
//  • Áudio: transcrito pela ElevenLabs (a mesma conta da voz do MAX). A transcrição fica
//    guardada 30 dias no Redis, para não pagar duas vezes pelo mesmo áudio.
//  • Foto: vai junto do pedido à IA, que enxerga imagens.
// Desligar o áudio sem deploy: MAX_OUVE_AUDIO=0 no .env. Desligar a foto: MAX_VE_FOTO=0.

const AUDIO_MAX_BYTES = 8 * 1024 * 1024 // nota de voz do WhatsApp: ~1 MB por 5 min
const IMAGEM_MAX_BYTES = 4 * 1024 * 1024
const TRANSCRICOES_POR_DIA = 150 // teto de custo
const TRANSCRICAO_DIAS = 30
const IMAGENS_ACEITAS = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const
export type TipoImagem = (typeof IMAGENS_ACEITAS)[number]

function arquivoDe(mediaUrl: string | null | undefined): string | null {
  const m = /^\/api\/media\/([^/?#]+)$/.exec(mediaUrl ?? "")
  return m ? m[1] : null
}

export function ouveAudio(): boolean {
  return Boolean(process.env.ELEVENLABS_API_KEY?.trim()) && process.env.MAX_OUVE_AUDIO !== "0"
}
export function veFoto(): boolean {
  return process.env.MAX_VE_FOTO !== "0"
}

// Texto do áudio do cliente, ou null se não deu (desligado, grande demais, falha, teto do dia).
export async function transcreverAudio(mensagemId: string, mediaUrl: string | null, mime: string | null): Promise<string | null> {
  if (!ouveAudio()) return null
  const chave = `av:transc:${mensagemId}`
  const guardada = await redis.get(chave)
  if (guardada !== null) return guardada || null
  const arquivo = arquivoDe(mediaUrl)
  if (!arquivo) return null
  const lido = await readMediaFile(arquivo)
  if (!lido || lido.data.length === 0 || lido.data.length > AUDIO_MAX_BYTES) return null

  const chaveDia = `av:transc:dia:${new Date().toISOString().slice(0, 10)}`
  const doDia = await redis.incr(chaveDia)
  if (doDia === 1) await redis.expire(chaveDia, 26 * 60 * 60)
  if (doDia > TRANSCRICOES_POR_DIA) return null

  try {
    const form = new FormData()
    form.append("model_id", process.env.ELEVENLABS_STT_MODELO?.trim() || "scribe_v1")
    form.append("language_code", "por")
    form.append("file", new Blob([new Uint8Array(lido.data)], { type: mime || "audio/ogg" }), arquivo)
    const r = await fetch("https://api.elevenlabs.io/v1/speech-to-text", {
      method: "POST",
      headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY!.trim() },
      body: form,
      signal: AbortSignal.timeout(45_000),
    })
    if (!r.ok) {
      console.error(`[midiaMax] transcrição recusada: HTTP ${r.status} ${(await r.text().catch(() => "")).slice(0, 200)}`)
      return null
    }
    const d = (await r.json()) as { text?: unknown }
    const texto = typeof d.text === "string" ? d.text.replace(/\s+/g, " ").trim().slice(0, 2000) : ""
    // Guarda até o vazio (áudio sem fala), para não tentar de novo.
    await redis.setex(chave, TRANSCRICAO_DIAS * 24 * 60 * 60, texto)
    return texto || null
  } catch (err) {
    console.error("[midiaMax] transcrição falhou:", err instanceof Error ? err.message : err)
    return null
  }
}

// Foto do cliente pronta para ir junto do pedido à IA, ou null.
export async function imagemParaIa(mediaUrl: string | null, mime: string | null): Promise<{ media_type: TipoImagem; data: string } | null> {
  if (!veFoto()) return null
  const tipo = IMAGENS_ACEITAS.find((t) => t === (mime ?? "").split(";")[0].trim().toLowerCase())
  const arquivo = arquivoDe(mediaUrl)
  if (!tipo || !arquivo) return null
  const lido = await readMediaFile(arquivo)
  if (!lido || lido.data.length === 0 || lido.data.length > IMAGEM_MAX_BYTES) return null
  return { media_type: tipo, data: lido.data.toString("base64") }
}
