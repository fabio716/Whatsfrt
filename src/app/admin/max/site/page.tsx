"use client"

import MaxPagina from "../MaxPagina"
import SiteOfertasPainel from "../../copiloto/SiteOfertasPainel"

export default function Pagina() {
  return (
    <MaxPagina titulo="Ofertas e promoções" descricao="O MAX só oferece o que estiver ligado aqui, no site e no WhatsApp. Crie os cupons na loja antes.">
      <SiteOfertasPainel />
    </MaxPagina>
  )
}
