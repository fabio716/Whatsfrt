"use client"

import MaxPagina from "../MaxPagina"
import RodizioSitePainel from "../../copiloto/RodizioSitePainel"

export default function Pagina() {
  return (
    <MaxPagina titulo="Rodízio do site" descricao="Cliente que vem do site vai para a próxima vendedora online de Vendas. 3 min sem resposta, passa para a próxima; ninguém respondeu, vem para a administração.">
      <RodizioSitePainel />
    </MaxPagina>
  )
}
