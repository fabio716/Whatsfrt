// ═══════════════════════════════════════════════════════════════════════════
// Voz do MAX no site (ElevenLabs). Só fala o que o PRÓPRIO MAX respondeu: cada
// resposta ganha um id curto (guardado 1 h); o widget toca /api/site/voz?id=...
// Ninguém consegue usar a nossa conta para falar texto qualquer.
// Áudio já gerado fica guardado 30 dias (frase repetida não é cobrada de novo).
// Teto de caracteres por dia (custo). Sem ELEVENLABS_API_KEY/ELEVENLABS_VOZ_ID: sem voz.
// ═══════════════════════════════════════════════════════════════════════════
import { createHash, randomBytes } from "node:crypto"
import { redis } from "@/lib/redis"
import { FALAS_APRESENTACAO } from "@/lib/apresentacaoMax"

const MAX_FALA = 300
const GUARDA_AUDIO_S = 30 * 24 * 3600
const GUARDA_ID_S = 3600
const TETO_DIA_PADRAO = 20_000
export const SAUDACAO_FALADA = "Opa! Eu sou o MAX, da FRT. Me conta: o que você está procurando hoje?"
// Falas fixas: saudação do widget e a narração da apresentação pública (/max-atendimento).
const FALAS_FIXAS: Record<string, string> = { saudacao: SAUDACAO_FALADA, voltei: "Voltei! Quer continuar de onde paramos?", ...FALAS_APRESENTACAO }

export function vozLigada(): boolean {
  return Boolean(process.env.ELEVENLABS_API_KEY?.trim() && process.env.ELEVENLABS_VOZ_ID?.trim())
}

// Texto falado: sem links, sem emojis, sem "[...]", até ~300 caracteres terminando numa frase.
// Número por extenso (pt-BR), até 999.999.999. A voz lê palavras sem tropeçar; algarismos não.
const UNI = ["zero", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"]
const DEZ = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"]
const CEM = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos"]
function ate999(n: number): string {
  if (n === 100) return "cem"
  const c = Math.floor(n / 100), r = n % 100
  const partes: string[] = []
  if (c) partes.push(CEM[c])
  if (r) partes.push(r < 20 ? UNI[r] : DEZ[Math.floor(r / 10)] + (r % 10 ? ` e ${UNI[r % 10]}` : ""))
  return partes.join(" e ")
}
export function porExtenso(n: number): string {
  if (!Number.isFinite(n) || n < 0 || n > 999_999_999) return String(n)
  if (n < 1000) return n === 0 ? "zero" : ate999(n)
  const milhoes = Math.floor(n / 1_000_000), milhares = Math.floor((n % 1_000_000) / 1000), resto = n % 1000
  const partes: string[] = []
  if (milhoes) partes.push(milhoes === 1 ? "um milhão" : `${ate999(milhoes)} milhões`)
  if (milhares) partes.push(milhares === 1 ? "mil" : `${ate999(milhares)} mil`)
  if (resto) partes.push(ate999(resto))
  // "e" antes do último grupo quando ele é redondo ou menor que 100 ("mil e quinhentos", "dois mil e cinco").
  if (partes.length > 1 && (resto < 100 || resto % 100 === 0)) return partes.slice(0, -1).join(" ") + " e " + partes[partes.length - 1]
  return partes.join(" ")
}
const numero = (txt: string) => porExtenso(Number(txt.replace(/\./g, "")))

// Escreve como se fala: a voz lê exatamente o que recebe ("10x" virava "10 plus").
function comoSeFala(t: string): string {
  return t
    .replace(/R\$\s*([\d.]+),(\d{2})/g, (_, inteiro: string, cent: string) => {
      const reais = Number(inteiro.replace(/\./g, ""))
      return `${porExtenso(reais)} ${reais === 1 ? "real" : "reais"}${cent !== "00" ? ` e ${porExtenso(Number(cent))} ${Number(cent) === 1 ? "centavo" : "centavos"}` : ""}`
    })
    .replace(/R\$\s*([\d.]+)/g, (_, inteiro: string) => `${numero(inteiro)} reais`)
    .replace(/\b(\d+)\s*[xX]\b/g, (_, n: string) => `${numero(n)} vezes`)
    .replace(/(\d+),(\d+)\s*%/g, (_, a: string, b: string) => `${numero(a)} vírgula ${numero(b)} por cento`)
    .replace(/(\d+)\s*%/g, (_, n: string) => `${numero(n)} por cento`)
    .replace(/\bHT[\s-]?/g, "agá tê ")
    .replace(/\bS(\d{3,})/g, "S $1")
    .replace(/\bPix\b/gi, "píks")
    .replace(/\s*[—–]\s*/g, ", ")
    .replace(/\s*\+\s*/g, " e ")
    .replace(/\(([^)]*)\)/g, ", $1,")
    .replace(/(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?/g, (m: string, n: string, dec?: string) =>
      dec ? `${numero(n)} vírgula ${numero(dec)}` : n.length > 1 && n.startsWith("0") ? n.split("").map((d) => UNI[Number(d)]).join(" ") : numero(n))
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
  const fala = Object.hasOwn(FALAS_FIXAS, id) ? FALAS_FIXAS[id] : /^[a-f0-9]{24}$/.test(id) ? await redis.get(`site:voz:id:${id}`) : null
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
