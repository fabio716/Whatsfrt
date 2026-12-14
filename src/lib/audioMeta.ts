import { spawn } from "node:child_process"

// ═══════════════════════════════════════════════════════════════════════════
// Áudio gravado no navegador → formato aceito pela API oficial do WhatsApp.
//
// O Chrome/Edge gravam em WebM (Opus), que a Meta NÃO aceita (aceita OGG/Opus,
// MP3, AAC, MP4 e AMR). Aqui o ffmpeg (instalado na imagem Docker) converte
// para OGG/Opus mono — o mesmo formato do áudio de voz do WhatsApp.
// ═══════════════════════════════════════════════════════════════════════════

const ACEITOS_META = ["audio/ogg", "audio/mpeg", "audio/mp3", "audio/aac", "audio/mp4", "audio/amr"]

export function audioPrecisaConverter(mimetype: string): boolean {
  const base = mimetype.split(";")[0].trim().toLowerCase()
  return base.startsWith("audio/") && !ACEITOS_META.includes(base)
}

export function converterAudioParaOgg(entrada: Buffer): Promise<Buffer | null> {
  return new Promise((resolve) => {
    let fim = false
    const terminar = (v: Buffer | null) => { if (!fim) { fim = true; resolve(v) } }
    let proc: ReturnType<typeof spawn>
    try {
      proc = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", "pipe:0", "-vn", "-ac", "1", "-ar", "48000", "-c:a", "libopus", "-b:a", "32k", "-f", "ogg", "pipe:1"])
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
