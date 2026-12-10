"use client"

import MaxPagina from "../MaxPagina"
import AssistenciaPainel from "../../copiloto/AssistenciaPainel"

export default function Pagina() {
  return (
    <MaxPagina titulo="Assistência" descricao="O MAX só orienta o que estiver aqui, para o modelo certo. Se não resolver, encaminha para a equipe técnica.">
      <AssistenciaPainel />
    </MaxPagina>
  )
}
