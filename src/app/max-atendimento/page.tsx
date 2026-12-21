import { createHash } from "node:crypto"
import { QRCodeSVG } from "qrcode.react"
import type { Metadata, Viewport } from "next"
import { Inter, Space_Grotesk } from "next/font/google"
import { CENAS_APRESENTACAO } from "@/lib/apresentacaoMax"
import ApresentacaoMax from "./ApresentacaoMax"
import "./apresentacao.css"

// Página pública: o MAX apresenta o MAX Atendimento, com a voz dele.
// Não usa login, não guarda dado pessoal. "Quero minha vaga" abre um e-mail.
export const dynamic = "force-dynamic"

const fonteTitulo = Space_Grotesk({ subsets: ["latin"], weight: ["500", "700"], variable: "--ma-fonte-titulo" })
const fonteTexto = Inter({ subsets: ["latin"], weight: ["400", "600", "700"], variable: "--ma-fonte-texto" })

const TITULO = "Convite: 5 empresas, 30 dias sem custo · MAX Atendimento"
const DESCRICAO = "Nenhum cliente sem resposta. A central de WhatsApp da sua empresa, com atendente de IA 24h. Toque e assista o MAX em 3 minutos."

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
    images: [{ url: "/max/apresentacao-convite.jpg", width: 1200, height: 630, alt: "MAX acenando ao lado do convite: nenhum cliente sem resposta, nunca mais. Botão Assistir o MAX, 3 minutos." }],
  },
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#0B1F19" }

export default function PaginaApresentacao() {
  return (
    <main className={`${fonteTitulo.variable} ${fonteTexto.variable} ma-raiz`}>
      <aside className="ma-lado" aria-label="Assistir no celular">
        <p>Prefere ver no celular?</p>
        <QRCodeSVG value="https://frtwhats.com/max-atendimento" size={168} marginSize={2} fgColor="#0b1f19" bgColor="#ffffff" />
        <small>Aponte a câmera</small>
      </aside>
      <ApresentacaoMax
        cenas={CENAS_APRESENTACAO.map(({ id, chave, legenda, fala, marcas }) => ({ id, chave, legenda, marcas, letras: fala.length, versao: createHash("sha1").update(fala).digest("hex").slice(0, 8) }))}
      />
    </main>
  )
}
