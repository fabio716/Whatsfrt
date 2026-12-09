import { NextRequest, NextResponse } from "next/server"
import { audioDaFala } from "@/lib/vozMax"

// Áudio da fala do MAX (o widget toca num <audio>). Só falas que o próprio MAX
// respondeu (id de 1 h) ou a saudação fixa.
export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id") ?? ""
  const mp3 = await audioDaFala(id)
  if (!mp3) return new NextResponse(null, { status: 204 })
  return new NextResponse(new Uint8Array(mp3), {
    headers: { "Content-Type": "audio/mpeg", "Content-Length": String(mp3.length), "Cache-Control": "private, max-age=3600", "Cross-Origin-Resource-Policy": "cross-origin" },
  })
}
