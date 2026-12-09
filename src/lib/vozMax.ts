// ═══════════════════════════════════════════════════════════════════════════
// Voz do MAX no site (ElevenLabs). Só fala o que o PRÓPRIO MAX respondeu: cada
// resposta ganha um id curto (guardado 1 h); o widget toca /api/site/voz?id=...
// Ninguém consegue usar a nossa conta para falar texto qualquer.
// Áudio já gerado fica guardado 30 dias (frase repetida não é cobrada de novo).
// Teto de caracteres por dia (custo). Sem ELEVENLABS_API_KEY/ELEVENLABS_VOZ_ID: sem voz.
// ═══════════════════════════════════════════════════════════════════════════
import { createHash, randomBytes } from "node:crypto"
import { redis } from "@/lib/redis"

const MAX_FALA = 300
const GUARDA_AUDIO_S = 30 * 24 * 3600
const GUARDA_ID_S = 3600
const TETO_DIA_PADRAO = 20_000
export const SAUDACAO_FALADA = "Opa! Eu sou o MAX, da FRT. Me conta: o que você está procurando hoje?"
const FALAS_FIXAS: Record<string, string> = { saudacao: SAUDACAO_FALADA, voltei: "Voltei! Quer continuar de onde paramos?" }

export function vozLigada(): boolean {
  return Boolean(process.env.ELEVENLABS_API_KEY?.trim() && process.env.ELEVENLABS_VOZ_ID?.trim())
}

// Texto falado: sem links, sem emojis, sem "[...]", até ~300 caracteres terminando numa frase.
// Escreve como se fala: a voz lê exatamente o que recebe ("10x" virava "10 plus").
function comoSeFala(t: string): string {
  return t
    .replace(/R\$\s*([\d.]+),(\d{2})/g, (_, inteiro: string, cent: string) => {
      const reais = inteiro.replace(/\./g, "")
      return `${reais} ${reais === "1" ? "real" : "reais"}${cent !== "00" ? ` e ${Number(cent)} centavos` : ""}`
    })
    .replace(/R\$\s*([\d.]+)/g, (_, inteiro: string) => `${inteiro.replace(/\./g, "")} reais`)
    .replace(/\b(\d+)\s*[xX]\b/g, "$1 vezes")
    .replace(/(\d+(?:,\d+)?)\s*%/g, "$1 por cento")
    .replace(/\bHT[\s-]?/g, "agá tê ")
    .replace(/\bS(\d{3,})/g, "S $1")
    .replace(/\bPix\b/gi, "píks")
    .replace(/\s*[—–]\s*/g, ", ")
    .replace(/\s*\+\s*/g, " e ")
    .replace(/\(([^)]*)\)/g, ", $1,")
}

export function textoParaFala(texto: string): string {
  let t = comoSeFala(texto
    .replace(/https?:\/\/\S+/g, ""))
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.!?])/g, "$1")
    .replace(/,+/g, ",")
    .trim()
  if (t.length > MAX_FALA) {
    const corte = t.slice(0, MAX_FALA)
    const fim = Math.max(corte.lastIndexOf(". "), corte.lastIndexOf("! "), corte.lastIndexOf("? "))
    t = fim > 80 ? corte.slice(0, fim + 1) : corte.slice(0, corte.lastIndexOf(" ")) + "..."
  }
  return t
}

// Registra a fala de uma resposta do MAX e devolve o id para o widget (null = sem voz).
export async function prepararFala(texto: string): Promise<string | null> {
  if (!vozLigada()) return null
  const fala = textoParaFala(texto)
  if (fala.length < 2) return null
  const id = randomBytes(12).toString("hex")
  await redis.setex(`site:voz:id:${id}`, GUARDA_ID_S, fala)
  return id
}

function hojeBrasilia(): string {
  return new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10)
}

// Devolve o MP3 da fala (do cache ou gerado agora). null = sem voz / teto do dia / falha.
export async function audioDaFala(id: string): Promise<Buffer | null> {
  if (!vozLigada()) return null
  const fala = FALAS_FIXAS[id] ? FALAS_FIXAS[id] : /^[a-f0-9]{24}$/.test(id) ? await redis.get(`site:voz:id:${id}`) : null
  if (!fala) return null
  const voz = process.env.ELEVENLABS_VOZ_ID!.trim()
  const chave = `site:voz:mp3:${createHash("sha1").update(`${voz}|${fala}`).digest("hex")}`
  const guardado = await redis.get(chave)
  if (guardado) return Buffer.from(guardado, "base64")

  // Teto diário de caracteres gerados (o que veio do cache não conta).
  const usados = await redis.incrby(`site:voz:dia:${hojeBrasilia()}`, fala.length)
  if (usados === fala.length) await redis.expire(`site:voz:dia:${hojeBrasilia()}`, 26 * 3600)
  if (usados > (Number(process.env.VOZ_MAX_CARACTERES_DIA) || TETO_DIA_PADRAO)) return null

  try {
    const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voz)}?output_format=mp3_44100_64`, {
      method: "POST",
      headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY!.trim(), "Content-Type": "application/json", Accept: "audio/mpeg" },
      body: JSON.stringify({
        text: fala,
        model_id: process.env.ELEVENLABS_MODELO?.trim() || "eleven_multilingual_v2",
        voice_settings: { stability: 0.6, similarity_boost: 0.8, style: 0.25, use_speaker_boost: true, speed: 0.9 },
      }),
      signal: AbortSignal.timeout(20_000),
    })
    if (!r.ok) {
      console.error("[VOZ-MAX] ElevenLabs recusou", r.status, (await r.text().catch(() => "")).slice(0, 200))
      return null
    }
    const mp3 = Buffer.from(await r.arrayBuffer())
    if (mp3.length > 0 && mp3.length < 1_500_000) await redis.setex(chave, GUARDA_AUDIO_S, mp3.toString("base64"))
    return mp3
  } catch (err) {
    console.error("[VOZ-MAX] falha", err instanceof Error ? err.message : err)
    return null
  }
}
