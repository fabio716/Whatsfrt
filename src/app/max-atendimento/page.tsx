import type { Metadata, Viewport } from "next"
import { Inter, Space_Grotesk } from "next/font/google"
import { CENAS_APRESENTACAO } from "@/lib/apresentacaoMax"
import ApresentacaoMax from "./ApresentacaoMax"
import "./apresentacao.css"

// Página pública: o MAX apresenta o MAX Atendimento, com a voz dele.
// Não usa login, não guarda dado pessoal. O número do botão "Quero minha vaga"
// vem de APRESENTACAO_WHATSAPP (com DDI, ex.: 5511999999999); sem ele, o botão
// vira "responda no grupo".
export const dynamic = "force-dynamic"

const fonteTitulo = Space_Grotesk({ subsets: ["latin"], weight: ["500", "700"], variable: "--ma-fonte-titulo" })
const fonteTexto = Inter({ subsets: ["latin"], weight: ["400", "600", "700"], variable: "--ma-fonte-texto" })

const TITULO = "MAX Atendimento · o MAX te apresenta"
const DESCRICAO = "Em 3 minutos, o MAX mostra como faz a sua equipe cumprir o combinado no WhatsApp e no site."

export const metadata: Metadata = {
  metadataBase: new URL("https://frtwhats.com"),
  title: TITULO,
  description: DESCRICAO,
  robots: { index: false, follow: false },
  openGraph: {
    title: TITULO,
    description: DESCRICAO,
    url: "/max-atendimento",
    siteName: "FRT Automação",
    locale: "pt_BR",
    type: "website",
    images: [{ url: "/max/apresentacao-capa.jpg", width: 1200, height: 630, alt: "MAX, o mascote da FRT, acenando ao lado do título MAX Atendimento" }],
  },
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#0B1F19" }

export default function PaginaApresentacao() {
  const numero = (process.env.APRESENTACAO_WHATSAPP || "").replace(/\D/g, "")
  return (
    <main className={`${fonteTitulo.variable} ${fonteTexto.variable} ma-raiz`}>
      <ApresentacaoMax
        cenas={CENAS_APRESENTACAO.map(({ id, legenda }) => ({ id, legenda }))}
        whatsapp={numero.length >= 12 && numero.length <= 13 ? numero : ""}
      />
    </main>
  )
}
