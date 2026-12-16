import { spawn } from "node:child_process"

// ═══════════════════════════════════════════════════════════════════════════
// Áudio gravado no navegador → formato aceito pela API oficial do WhatsApp.
//
// O Chrome/Edge gravam em WebM (Opus), que a Meta NÃO aceita (aceita OGG/Opus,
// MP3, AAC, MP4 e AMR). Converter para OGG não bastou: com microfone real a
// gravação vem com pacotes defeitosos ("Error parsing Opus packet header") e a
// Meta recebia o OGG mas falhava ao processar ("Media upload error") — uns iam,
// outros não. Agora o ffmpeg (instalado na imagem Docker) descarta os pacotes
// defeituosos e gera MP3 mono, que a Meta processa sem erro.
// ═══════════════════════════════════════════════════════════════════════════

const ACEITOS_META = ["audio/ogg", "audio/mpeg", "audio/mp3", "audio/aac", "audio/mp4", "audio/amr"]

export function audioPrecisaConverter(mimetype: string): boolean {
  const base = mimetype.split(";")[0].trim().toLowerCase()
  return base.startsWith("audio/") && !ACEITOS_META.includes(base)
}

export function converterAudioParaMp3(entrada: Buffer): Promise<Buffer | null> {
  return new Promise((resolve) => {
    let fim = false
    const terminar = (v: Buffer | null) => { if (!fim) { fim = true; resolve(v) } }
    let proc: ReturnType<typeof spawn>
    try {
      proc = spawn("ffmpeg", [
        "-hide_banner", "-loglevel", "error",
        "-err_detect", "ignore_err", "-fflags", "+discardcorrupt+genpts", "-i", "pipe:0",
        "-vn", "-map_metadata", "-1", "-ac", "1", "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "64k", "-f", "mp3", "pipe:1",
      ])
    } catch {
      return terminar(null)
    }
    const partes: Buffer[] = []
    const relogio = setTimeout(() => { proc.kill("SIGKILL"); terminar(null) }, 60_000)
    proc.stdout?.on("data", (d: Buffer) => partes.push(d))
    proc.stderr?.on("data", (d: Buffer) => console.warn("[audioMeta] ffmpeg:", d.toString().trim()))
    proc.on("error", (e) => { clearTimeout(relogio); console.error("[audioMeta] ffmpeg indisponível:", e.message); terminar(null) })
    proc.on("close", (codigo) => {
      clearTimeout(relogio)
      const saida = Buffer.concat(partes)
      terminar(codigo === 0 && saida.length > 0 ? saida : null)
    })
    proc.stdin?.on("error", () => { /* ffmpeg fechou antes: o close trata */ })
    proc.stdin?.end(entrada)
  })
}
