"use client"

import { useEffect, useState } from "react"
import MaxPagina from "../MaxPagina"

// Boletim do MAX: o que ele fez no período, em números simples. Só leitura.
interface Boletim {
  dias: number
  whats: { conversas: number; respostas: number; semEquipe: number; comEquipe: number; audiosTranscritos: number }
  retornos: { total: number; feitos: number; atrasados: number; pendentes: number; urgentes: number }
  site: { conversas: number; cupom: number; proposta: number; avaliacoes: number; resolveu: number; parte: number; nao: number; supermax: number }
  avaliacaoWhats: { total: number; sim: number; parte: number; nao: number } | null
}

const pct = (n: number, t: number) => (t ? `${Math.round((n / t) * 100)}%` : "—")

function Numero({ valor, rotulo, detalhe }: Readonly<{ valor: string | number; rotulo: string; detalhe?: string }>) {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white px-3 py-3">
      <p className="text-[26px] font-semibold leading-tight text-zinc-900 tabular-nums">{valor}</p>
      <p className="text-[12.5px] font-medium text-zinc-700">{rotulo}</p>
      {detalhe && <p className="mt-0.5 text-[11.5px] text-zinc-500">{detalhe}</p>}
    </div>
  )
}

function Bloco({ titulo, children }: Readonly<{ titulo: string; children: React.ReactNode }>) {
  return (
    <section className="rounded-2xl border border-zinc-200 bg-zinc-50/60 p-3">
      <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">{titulo}</h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{children}</div>
    </section>
  )
}

export default function Pagina() {
  const [dias, setDias] = useState(30)
  const [b, setB] = useState<Boletim | null>(null)
  const [erro, setErro] = useState("")

  useEffect(() => {
    let vivo = true
    fetch(`/api/admin/max/boletim?dias=${dias}`, { cache: "no-store" })
      .then(async (r) => { if (!r.ok) throw new Error(); return (await r.json()) as Boletim })
      .then((d) => { if (vivo) { setB(d); setErro("") } })
      .catch(() => { if (vivo) setErro("Não consegui carregar o boletim. Tente de novo em instantes.") })
    return () => { vivo = false }
  }, [dias])

  const aw = b?.avaliacaoWhats
  return (
    <MaxPagina titulo="Boletim do MAX" descricao="O que o MAX fez no período: conversas no WhatsApp e no site, retornos agendados para a equipe e o que os clientes acharam dele.">
      <div className="flex gap-1.5" role="group" aria-label="Período">
        {[7, 30, 90].map((d) => (
          <button key={d} type="button" onClick={() => { setB(null); setDias(d) }} aria-pressed={dias === d}
            className={`rounded-full border px-3 py-1 text-[12.5px] font-semibold ${dias === d ? "border-emerald-600 bg-emerald-600 text-white" : "border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100"}`}>
            Últimos {d} dias
          </button>
        ))}
      </div>

      {erro && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-700">{erro}</p>}
      {!b && !erro && <p className="text-[13px] text-zinc-400">Carregando…</p>}

      {b && (
        <>
          <Bloco titulo="WhatsApp">
            <Numero valor={b.whats.conversas} rotulo="Clientes atendidos pelo MAX" detalhe={`${b.whats.respostas} respostas dele, com a equipe fora`} />
            <Numero valor={pct(b.whats.semEquipe, b.whats.conversas)} rotulo="Sem precisar de pessoa (até agora)" detalhe={`${b.whats.semEquipe} de ${b.whats.conversas}; ${b.whats.comEquipe} já tiveram resposta da equipe`} />
            <Numero valor={b.whats.audiosTranscritos} rotulo="Áudios que ele ouviu" detalhe="transcritos nos últimos 30 dias" />
          </Bloco>

          <Bloco titulo="Retornos que o MAX agendou para a equipe">
            <Numero valor={b.retornos.total} rotulo="Agendados" detalhe={`${b.retornos.urgentes} marcados como URGENTE`} />
            <Numero valor={b.retornos.feitos} rotulo="Feitos pela equipe" />
            <Numero valor={b.retornos.atrasados} rotulo="Atrasados" detalhe={`${b.retornos.pendentes} ainda no prazo`} />
          </Bloco>

          <Bloco titulo="Site">
            <Numero valor={b.site.conversas} rotulo="Conversas com visitantes" />
            <Numero valor={b.site.cupom} rotulo="Receberam cupom" detalhe="o cupom é a última carta" />
            <Numero valor={b.site.proposta} rotulo="Pediram proposta" />
          </Bloco>

          <Bloco titulo="O que os clientes acharam">
            <Numero valor={pct(b.site.resolveu, b.site.avaliacoes)} rotulo="Resolveu, no site" detalhe={`${b.site.avaliacoes} avaliações · ${b.site.supermax} 🦸 SUPERMAX`} />
            <Numero valor={aw ? pct(aw.sim, aw.total) : "—"} rotulo="Resolveu, no WhatsApp" detalhe={`${aw?.total ?? 0} avaliações (últimos 90 dias)`} />
            <Numero valor={(b.site.nao + (aw?.nao ?? 0)) || 0} rotulo="Não resolveu" detalhe="abra Conversas do site para ver quais" />
          </Bloco>

          <p className="text-[11.5px] leading-relaxed text-zinc-500">
            &quot;Sem precisar de pessoa&quot; conta os clientes do MAX que ainda não receberam mensagem de alguém da equipe depois dele. Nas férias, quase todos ganham retorno para a volta, então esse número sobe e desce conforme a equipe responde.
          </p>
        </>
      )}
    </MaxPagina>
  )
}
