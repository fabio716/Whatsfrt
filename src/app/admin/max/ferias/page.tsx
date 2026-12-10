"use client"

import MaxPagina from "../MaxPagina"
import FeriasPainel from "../../copiloto/FeriasPainel"

export default function Pagina() {
  return (
    <MaxPagina titulo="Férias" descricao="Datas das férias coletivas: o MAX atende sozinho no site e no WhatsApp e avisa que o envio é a partir da volta.">
      <FeriasPainel />
    </MaxPagina>
  )
}
