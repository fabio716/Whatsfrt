"use client"

import MaxPagina from "../MaxPagina"
import AtendenteVirtualPainel from "../../copiloto/AtendenteVirtualPainel"
import MaxPainel from "../../copiloto/MaxPainel"

export default function Pagina() {
  return (
    <MaxPagina titulo="MAX no WhatsApp" descricao="Quando a equipe está fora, o MAX atende no WhatsApp da central. Aqui ficam o atendente virtual, os números de teste e as figurinhas.">
      <AtendenteVirtualPainel />
      <MaxPainel />
    </MaxPagina>
  )
}
