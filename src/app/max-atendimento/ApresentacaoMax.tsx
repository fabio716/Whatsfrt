"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { MARCAS_RECURSOS, RECURSOS_MONTAGEM, type ChaveCena } from "@/lib/apresentacaoMax"
import FormInteresse from "./FormInteresse"

// ═══════════════════════════════════════════════════════════════════════════
// O MAX apresenta o MAX Atendimento: cenas curtas, o MAX animado, a voz dele
// (ElevenLabs, já em cache no servidor) e a legenda acompanhando a fala.
// Sem voz (servidor sem ElevenLabs, teto do dia, falha): a cena segue num
// relógio pelo tamanho da legenda, e a apresentação continua igual.
// Telas e números das cenas 6 a 8 são ILUSTRATIVOS (nomes e valores fictícios).
// ═══════════════════════════════════════════════════════════════════════════

// versao muda quando a fala muda: o celular não toca áudio antigo guardado.
type Cena = { id: string; chave: ChaveCena; legenda: string; letras: number; versao: string; marcas: number[] }

// Números reais da prova (painel de vendas da FRT). Atualizar antes do lançamento.
const MESES_PROVA = [
  { mes: "Mai", pct: "+1.178%" }, { mes: "Jun", pct: "+25.712%" }, { mes: "Jul", pct: "+5.538%" }, { mes: "Ago", pct: "+1.849%" },
  { mes: "Set", pct: "+3.315%" }, { mes: "Out", pct: "+2.032%" }, { mes: "Dez*", pct: "+1.078%" },
]
const FONTE_PROVA = "Faturamento online da FRT (site e marketplaces), cada mês de 2026 contra o mesmo mês de 2025. Novembro: +668%. *Dezembro até o dia 20."

// O MAX reage em cada cena: em certo ponto da fala (0 a 1) ele troca de pose,
// fala um balão e, quando é o caso, veste a camisa do time do cliente.
// destaque: o MAX vem para a frente da tela (ex.: quando fala da camisa).
type Momento = { f: number; pose?: string; balao?: string; camisa?: boolean; destaque?: boolean }
type ConfigCena = { titulo: string; pose: string; momentos: (marcas: number[]) => Momento[] }

// Momento no ponto da marca k da fala (um pouco antes, para a tela acompanhar a voz).
const em = (marcas: number[], k: number) => Math.max(0.01, (marcas[k] ?? 0) - 0.015)

const CENAS_UI: Record<ChaveCena, ConfigCena> = {
  oi: { titulo: "Oi, eu sou o MAX.", pose: "01-aceno", momentos: () => [{ f: 0, balao: "Oi! 👋" }, { f: 0.62, pose: "04-joinha-piscando", balao: "Som ligado?" }] },
  somos: {
    titulo: "A central de WhatsApp da sua empresa.", pose: "04-joinha-piscando",
    momentos: (m) => [{ f: 0 }, { f: em(m, 0), balao: "Um número só." }, { f: em(m, 1), balao: "Todo mundo junto." }, { f: em(m, 2), pose: "10-de-plantao", balao: "E eu, 24h!" }],
  },
  oferecemos: {
    titulo: "Atender. Organizar. Vender.", pose: "06-apontando-para-baixo",
    momentos: (m) => [{ f: 0 }, { f: em(m, 0) }, { f: em(m, 1), pose: "07-pensando" }, { f: em(m, 2), pose: "05-ajuda-com-a-meta" }, { f: em(m, 3), pose: "04-joinha-piscando", balao: "Tudo no WhatsApp!" }],
  },
  funciona: {
    titulo: "Como funciona.", pose: "06-apontando-para-baixo",
    momentos: (m) => [{ f: 0 }, { f: em(m, 0) }, { f: em(m, 1), pose: "10-de-plantao", balao: "Respondo na hora." }, { f: em(m, 2), pose: "07-pensando", balao: "Retorno agendado!" }, { f: em(m, 3), pose: "04-joinha-piscando" }, { f: em(m, 4), pose: "02-coracao", balao: "Tudo ao vivo." }],
  },
  dor: { titulo: "Quantos ficaram sem resposta ontem?", pose: "07-pensando", momentos: () => [{ f: 0, balao: "Hmm…" }, { f: 0.55, pose: "09-desculpas", balao: "Esse foi embora." }] },
  prova: { titulo: "", pose: "03-comemoracao", momentos: (m) => [{ f: 0, balao: "Olha isso!" }, { f: em(m, 0), pose: "05-ajuda-com-a-meta", balao: "Eu tenho meta! 🎯" }] },
  vende: {
    titulo: "Ele vende no WhatsApp.", pose: "04-joinha-piscando",
    momentos: (m) => [
      { f: 0, balao: "Posso ajudar?" },
      { f: em(m, 0), pose: "07-pensando", balao: "Sei negociar." },
      { f: em(m, 1), pose: "03-comemoracao", balao: "Vesti a camisa! ⚽", camisa: true, destaque: true },
      { f: (m[1] + m[2]) / 2, pose: "04-joinha-piscando", balao: "Venda feita!", camisa: true },
      { f: em(m, 2), pose: "04-joinha-piscando", balao: "No site também!", camisa: true },
    ],
  },
  suporte: { titulo: "Suporte técnico.", pose: "08-assistencia-tecnica", momentos: () => [{ f: 0, balao: "Deixa comigo." }, { f: 0.72, pose: "04-joinha-piscando", balao: "Técnico avisado!" }] },
  equipe: { titulo: "Prometeu? Vai cumprir.", pose: "06-apontando-para-baixo", momentos: () => [{ f: 0, balao: "Olha o horário!" }, { f: 0.55, pose: "07-pensando", balao: "Carla, e o Marcos?" }] },
  pausa: {
    titulo: "Pausou? O MAX assume.", pose: "07-pensando",
    momentos: (m) => [{ f: 0, balao: "Pausa pro café?" }, { f: em(m, 0), pose: "10-de-plantao", balao: "Eu assumo!" }, { f: em(m, 1), pose: "04-joinha-piscando", balao: "Devolvido!" }, { f: em(m, 2), pose: "02-coracao", balao: "Ninguém para." }],
  },
  controle: { titulo: "Você no controle.", pose: "04-joinha-piscando", momentos: () => [{ f: 0, balao: "Tudo sob controle." }, { f: 0.6, pose: "10-de-plantao", balao: "Resumo às 18h." }] },
  marketing: { titulo: "Marketing? Só com o seu ok.", pose: "05-ajuda-com-a-meta", momentos: () => [{ f: 0, balao: "Calma!" }, { f: 0.22, balao: "Custo antes de enviar." }, { f: 0.6, pose: "04-joinha-piscando", balao: "Aprovado!" }] },
  seguro: { titulo: "Oficial e seguro.", pose: "02-coracao", momentos: () => [{ f: 0, balao: "Número protegido." }, { f: 0.6, pose: "04-joinha-piscando", balao: "Tudo no oficial." }] },
  recursos: {
    titulo: "+30 recursos.", pose: "04-joinha-piscando",
    momentos: () => [
      { f: 0, balao: "Olha só!" },
      ...RECURSOS_MONTAGEM.map((r, i) => ({ f: Math.max(0.01, MARCAS_RECURSOS[i] - 0.012), pose: r.pose, camisa: !!r.camisa })),
      { f: MARCAS_RECURSOS[RECURSOS_MONTAGEM.length] - 0.01, pose: "03-comemoracao", balao: "Do seu jeito!", camisa: false },
    ],
  },
  convite: { titulo: "5 empresas. 30 dias. Sem custo.", pose: "03-comemoracao", momentos: (m) => [{ f: 0, balao: "Vamos juntos?" }, { f: em(m, 0), pose: "06-apontando-para-baixo", balao: "No botão verde!" }] },
}

// Pose, camisa e balão em vigor no momento m da cena.
function estadoDoMax(c: Cena, m: number) {
  const ui = CENAS_UI[c.chave]
  let p = ui.pose, camisa = false
  const lista = ui.momentos(c.marcas)
  for (let k = 0; k <= m && k < lista.length; k++) {
    if (lista[k].pose) p = lista[k].pose!
    if (lista[k].camisa !== undefined) camisa = lista[k].camisa!
  }
  // De camisa, sempre a pose comemorando (braços para cima, tronco livre): nas outras os
  // braços passam na frente do tronco e a camisa por cima apagaria ou duplicaria braços.
  if (camisa) p = POSE_CAMISA
  return { pose: p, camisa, balao: lista[m]?.balao, destaque: !!lista[m]?.destaque }
}

const pose = (nome: string) => `/max/animated/${nome}.webp`
const urlVoz = (c: Cena) => `/api/site/voz?id=${encodeURIComponent(c.id)}&v=${c.versao}`
const PAUSA_ENTRE_CENAS_MS = 900

function contar(evento: string) {
  try {
    const corpo = JSON.stringify({ evento })
    if (navigator.sendBeacon) navigator.sendBeacon("/api/apresentacao", corpo)
    else void fetch("/api/apresentacao", { method: "POST", body: corpo, keepalive: true })
  } catch {
    // contador nunca atrapalha
  }
}


export default function ApresentacaoMax({ cenas }: { cenas: Cena[] }) {
  const [iniciado, setIniciado] = useState(false)
  const [indice, setIndice] = useState(0)
  const [pausado, setPausado] = useState(false)
  const [legendaLigada, setLegendaLigada] = useState(true)
  const [somLigado, setSomLigado] = useState(true)
  const [palavras, setPalavras] = useState(0)
  const [cenaAcabou, setCenaAcabou] = useState(false)
  const [momento, setMomento] = useState(0)
  const [formAberto, setFormAberto] = useState(false)
  const [interesseEnviado, setInteresseEnviado] = useState(false)
  const [semAudio, setSemAudio] = useState(false)
  const avisouSemAudio = useRef(false)

  const audio = useRef<HTMLAudioElement | null>(null)
  const barra = useRef<HTMLDivElement | null>(null)
  const modo = useRef<"voz" | "relogio" | "fim">("voz")
  const relogio = useRef({ inicio: 0, acumulado: 0, duracao: 6000 })
  const indiceRef = useRef(0)
  const pausadoRef = useRef(false)
  const avancoPendente = useRef<ReturnType<typeof setTimeout> | null>(null)
  const fimContado = useRef(false)

  const total = cenas.length
  const ultima = indice === total - 1
  const palavrasDaCena = cenas[indice].legenda.split(" ")

  useEffect(() => { contar("abriu") }, [])

  const usarRelogio = useCallback((i: number) => {
    modo.current = "relogio"
    // Sem voz (falha, rede, teto do dia): avisa uma vez para não parecer travado.
    if (!avisouSemAudio.current) {
      avisouSemAudio.current = true
      setSemAudio(true)
      setTimeout(() => setSemAudio(false), 5000)
    }
    const letras = cenas[i].letras // tamanho da FALA (a dos recursos é bem maior que a legenda)
    relogio.current = { inicio: performance.now(), acumulado: 0, duracao: Math.max(5000, letras * 62) }
  }, [cenas])

  const fimDaCena = useCallback(() => {
    const i = indiceRef.current
    setCenaAcabou(true)
    setPalavras(cenas[i].legenda.split(" ").length)
    if (i >= total - 1) {
      if (!fimContado.current) { fimContado.current = true; contar("fim") }
      return
    }
    if (avancoPendente.current) clearTimeout(avancoPendente.current)
    avancoPendente.current = setTimeout(() => {
      if (!pausadoRef.current && indiceRef.current === i) irPara(i + 1)
    }, PAUSA_ENTRE_CENAS_MS)
    // irPara é estável o bastante: definida abaixo com useCallback sem dependências mutáveis
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cenas, total])

  const irPara = useCallback((i: number) => {
    if (i < 0 || i >= total) return
    if (avancoPendente.current) clearTimeout(avancoPendente.current)
    indiceRef.current = i
    setIndice(i)
    setPalavras(0)
    setMomento(0)
    setCenaAcabou(false)
    contar(`viu-${cenas[i].id}`)
    const a = audio.current
    if (!a) return
    modo.current = "voz"
    a.src = urlVoz(cenas[i])
    a.currentTime = 0
    if (!pausadoRef.current) a.play().catch(() => usarRelogio(i))
    // Prepara a próxima cena: gera/aquece a voz no servidor e baixa a pose.
    const prox = cenas[i + 1]
    if (prox) {
      void fetch(urlVoz(prox)).catch(() => {})
      const img = new Image()
      img.src = pose(CENAS_UI[prox.chave].pose)
    }
  }, [cenas, total, usarRelogio])

  // Eventos do áudio.
  useEffect(() => {
    const a = audio.current
    if (!a) return
    const terminou = () => { if (modo.current === "voz") { modo.current = "fim"; fimDaCena() } }
    const falhou = () => { if (modo.current === "voz") usarRelogio(indiceRef.current) }
    a.addEventListener("ended", terminou)
    a.addEventListener("error", falhou)
    return () => { a.removeEventListener("ended", terminou); a.removeEventListener("error", falhou) }
  }, [fimDaCena, usarRelogio])

  // Laço: progresso da cena (barra e legenda acompanhando a fala).
  useEffect(() => {
    if (!iniciado) return
    let quadro = 0
    let ultimaContagem = -1
    let ultimoMomento = -1
    const passo = () => {
      const i = indiceRef.current
      let p = 0
      if (modo.current === "fim") {
        p = 1
      } else if (modo.current === "voz") {
        const a = audio.current
        p = a && a.duration && Number.isFinite(a.duration) ? a.currentTime / a.duration : 0
      } else {
        const r = relogio.current
        const decorrido = r.acumulado + (pausadoRef.current ? 0 : performance.now() - r.inicio)
        p = decorrido / r.duracao
        if (p >= 1 && !pausadoRef.current) {
          r.acumulado = r.duracao
          r.inicio = performance.now()
          modo.current = "fim" // a próxima cena redefine o modo
          fimDaCena()
          p = 1
        }
      }
      p = Math.min(1, Math.max(0, p))
      if (barra.current) barra.current.style.transform = `scaleX(${p})`
      const n = cenas[i].legenda.split(" ").length
      const visiveis = Math.min(n, Math.ceil(p * 1.12 * n))
      if (visiveis !== ultimaContagem) { ultimaContagem = visiveis; setPalavras((v) => Math.max(v, visiveis)) }
      const lista = CENAS_UI[cenas[i].chave].momentos(cenas[i].marcas)
      let m = 0
      for (let k = 0; k < lista.length; k++) if (lista[k].f <= p) m = k
      if (m !== ultimoMomento) { ultimoMomento = m; setMomento((v) => (indiceRef.current === i ? Math.max(v, m) : m)) }
      quadro = requestAnimationFrame(passo)
    }
    quadro = requestAnimationFrame(passo)
    return () => cancelAnimationFrame(quadro)
  }, [iniciado, cenas, fimDaCena])

  // Teclado no computador.
  useEffect(() => {
    if (!iniciado) return
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") irPara(indiceRef.current + 1)
      else if (e.key === "ArrowLeft") irPara(indiceRef.current - 1)
      else if (e.key === " ") { e.preventDefault(); alternarPausa() }
    }
    window.addEventListener("keydown", tecla)
    return () => window.removeEventListener("keydown", tecla)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [iniciado, irPara])

  function comecar() {
    contar("comecou")
    new Image().src = `/max/static/${POSE_CAMISA}.webp`
    // Baixa todas as poses de uma vez: a troca de pose no meio da fala fica instantânea.
    for (const nome of new Set(cenas.flatMap((c) => [CENAS_UI[c.chave].pose, ...CENAS_UI[c.chave].momentos(c.marcas).map((m) => m.pose ?? "")]).filter(Boolean))) {
      const img = new Image()
      img.src = pose(nome)
    }
    setIniciado(true)
    pausadoRef.current = false
    setPausado(false)
    irPara(0)
  }

  function alternarPausa() {
    const a = audio.current
    const pausar = !pausadoRef.current
    pausadoRef.current = pausar
    setPausado(pausar)
    if (modo.current === "relogio") {
      const r = relogio.current
      if (pausar) r.acumulado += performance.now() - r.inicio
      else r.inicio = performance.now()
    }
    if (!a) return
    if (pausar) { a.pause(); if (avancoPendente.current) clearTimeout(avancoPendente.current) }
    else if (cenaAcabou) irPara(Math.min(indiceRef.current + 1, total - 1))
    else if (modo.current === "voz") a.play().catch(() => usarRelogio(indiceRef.current))
  }

  function alternarSom() {
    const ligar = !somLigado
    setSomLigado(ligar)
    if (audio.current) audio.current.muted = !ligar
  }

  function abrirFormulario() {
    contar("interesse")
    pausadoRef.current = true
    setPausado(true)
    audio.current?.pause()
    setFormAberto(true)
  }

  const cena = cenas[indice]
  const ui = CENAS_UI[cena.chave]
  const max = estadoDoMax(cena, momento)

  return (
    <div className="ma-palco">
      <audio ref={audio} preload="auto" playsInline />

      {!iniciado ? (
        <div className="ma-abertura">
          <div className="ma-ab-topo">
            <p className="ma-convite-selo"><i aria-hidden="true" />Convite · 5 empresas aqui do grupo</p>
            <h1 className="ma-titulo-abertura">Nenhum cliente sem resposta. <em>Nunca mais.</em></h1>
            <p className="ma-ab-sub">A central de WhatsApp da sua empresa, com um atendente de IA trabalhando 24h junto com a equipe.</p>
          </div>
          <div className="ma-ab-palco">
            <div className="ma-ab-chat" aria-hidden="true">
              <p className="ma-ab-msg ma-ab-cli">Oi! Ainda tem em estoque?<small>23:47</small></p>
              <div className="ma-ab-resp">
                <p className="ma-ab-digitando"><i /><i /><i /></p>
                <p className="ma-ab-msg ma-ab-max">Tem sim! Já separei o seu. Te mando o link?<small>23:47 ✓✓</small></p>
              </div>
            </div>
            <img className="ma-max-abertura" src={pose("04-joinha-piscando")} alt="MAX, o atendente de IA da FRT" />
            <p className="ma-ab-prova"><b>+1.000%</b><span>no faturamento online da FRT*</span></p>
          </div>
          <button className="ma-botao-comecar" onClick={comecar}>
            <span className="ma-play" aria-hidden="true"><IconePlay /></span> Ver o MAX em ação
          </button>
          <p className="ma-sub">3 minutos · com som</p>
          <p className="ma-assinatura"><b>FRT Automação</b> · *em 7 dos últimos 8 meses, sobre o mesmo mês do ano anterior</p>
        </div>
      ) : (
        <>
          <div className="ma-topo">
            <div className="ma-progresso" aria-label={`Cena ${indice + 1} de ${total}`}>
              {cenas.map((c, i) => (
                <button key={c.id} className="ma-seg" onClick={() => irPara(i)} aria-label={`Ir para a cena ${i + 1}`}>
                  <span className="ma-seg-cheio" style={{ transform: i < indice ? "scaleX(1)" : "scaleX(0)" }} />
                  {i === indice && <span className="ma-seg-cheio" ref={barra} />}
                </button>
              ))}
            </div>
            <div className="ma-topo-linha">
              <p className="ma-marca">MAX Atendimento · FRT</p>
              {indice >= 2 && !ultima && !interesseEnviado && (
                <button className="ma-interesse-fixo" onClick={abrirFormulario}>Tenho interesse</button>
              )}
            </div>
          </div>

          <div className="ma-cena" key={indice}>
            {ui.titulo && <h2 className={`ma-titulo ${ultima ? "ma-titulo-convite" : ""}`}>{ui.titulo}</h2>}
            <div className="ma-visual">
              <Visual chave={cena.chave} momento={momento} />
            </div>
            {max.destaque && <div className="ma-foco" aria-hidden="true" />}
            <div className={`ma-max ma-max-${cena.chave} ${max.destaque ? "ma-max-destaque" : ""}`} aria-hidden="true">
              <img src={max.camisa ? `/max/static/${POSE_CAMISA}.webp` : pose(max.pose)} alt="" />
              {max.camisa && <CamisaDoTime />}
            </div>
            {max.balao && <p key={`${indice}-${momento}`} className={`ma-balao ma-balao-${cena.chave} ${max.destaque ? "ma-balao-destaque" : ""}`}>{max.balao}</p>}
          </div>

          {ultima && (
            <div className="ma-acoes">
              {interesseEnviado
                ? <p className="ma-enviado">Pedido enviado ✓ Se for escolhida, a FRT fala com você.</p>
                : <button className="ma-botao ma-botao-vaga" onClick={abrirFormulario}>Tenho interesse</button>}
            </div>
          )}

          {legendaLigada && (
            <div className="ma-legenda" aria-live="polite">
              <p>
                {palavrasDaCena.map((p, i) => (
                  <span key={i} className={i < palavras ? "ma-palavra ma-dita" : "ma-palavra"}>{p} </span>
                ))}
              </p>
            </div>
          )}

          {semAudio && <p className="ma-aviso-audio" role="status">Sem áudio agora · acompanhe pela legenda</p>}

          {formAberto && <FormInteresse onFechar={() => setFormAberto(false)} onEnviado={() => { contar("enviou"); setInteresseEnviado(true) }} />}

          <div className="ma-controles">
            <button onClick={() => irPara(indice - 1)} disabled={indice === 0} aria-label="Cena anterior"><IconeVoltar /></button>
            <button className="ma-controle-principal" onClick={alternarPausa} aria-label={pausado ? "Continuar" : "Pausar"}>
              {pausado ? <IconePlay /> : <IconePausa />}
            </button>
            <button onClick={() => irPara(indice + 1)} disabled={ultima} aria-label="Próxima cena"><IconeAvancar /></button>
            <button onClick={() => setLegendaLigada((v) => !v)} aria-pressed={legendaLigada} aria-label="Legenda" className={legendaLigada ? "ma-ligado" : ""}>
              <span className="ma-cc">CC</span>
            </button>
            <button onClick={alternarSom} aria-pressed={somLigado} aria-label={somLigado ? "Tirar o som" : "Ligar o som"}>
              {somLigado ? <IconeSom /> : <IconeMudo />}
            </button>
          </div>
        </>
      )}
    </div>
  )
}

// ─── Cena dos recursos: um por tela, entrando quando o MAX diz o nome ─────────
function VisualRecursos({ momento }: { momento: number }) {
  const n = RECURSOS_MONTAGEM.length
  if (momento === 0) {
    return (
      <div className="ma-montagem">
        <div className="ma-mont-card ma-mont-abre" key="abre"><b>30+</b><span>recursos, um em cada tela</span></div>
      </div>
    )
  }
  if (momento > n) {
    return (
      <div className="ma-montagem">
        <div className="ma-mont-card ma-mont-extra" key="extra"><b>+</b><span>o que a sua empresa precisar</span></div>
      </div>
    )
  }
  const r = RECURSOS_MONTAGEM[momento - 1]
  return (
    <div className="ma-montagem">
      <div className="ma-mont-card" key={r.titulo}>
        <span className="ma-mont-icone" aria-hidden="true">{r.icone}</span>
        <b>{r.titulo}</b>
        <span>{r.linha}</span>
      </div>
      <div className="ma-mont-pontos" aria-hidden="true">
        {RECURSOS_MONTAGEM.map((x, i) => <i key={x.titulo} className={i < momento ? "ma-feito" : ""} />)}
      </div>
    </div>
  )
}

// ─── Camisa do time vestida no MAX ───────────────────────────────────────────
// Na demonstração é a da Seleção: une todo mundo e não tem rival no grupo.
// Vai sobre a pose PARADA "comemorando" (a animada é desenhada em outra escala e se
// mexe, e a camisa desencontrava dos braços). Tronco medido nessa imagem, em %.
const POSE_CAMISA = "03-comemoracao"
const TRONCO_CAMISA = { left: "30.5%", top: "51%", width: "39%", height: "27%" }
function CamisaDoTime() {
  const a = "#ffdf00", b = "#009c3b"
  const forma = "M14 4 L36 0 Q50 9 64 0 L86 4 L95 24 Q97 52 82 66 Q50 76 18 66 Q3 52 5 24 Z"
  return (
    <svg className="ma-camisa" viewBox="0 0 100 70" preserveAspectRatio="none" style={TRONCO_CAMISA} aria-hidden="true">
      <defs><clipPath id="maCamisa"><path d={forma} /></clipPath></defs>
      <g clipPath="url(#maCamisa)"><rect width="100" height="70" fill={a} /><path d="M36 0 Q50 9 64 0" fill="none" stroke={b} strokeWidth="4" /><rect x="0" y="62" width="100" height="10" fill={b} /></g>
      <path d={forma} fill="none" stroke="#0005" strokeWidth="1" />
      <circle cx="66" cy="20" r="7" fill={b} stroke={a} strokeWidth="1.5" />
      <text x="66" y="22.6" textAnchor="middle" fontFamily="Arial Black,Arial" fontWeight="900" fontSize="6.5" fill={a}>BR</text>
      <rect x="34" y="33" width="32" height="12" rx="2" fill="#fff" opacity=".95" />
      <text x="50" y="42" textAnchor="middle" fontFamily="Arial Black,Arial" fontWeight="900" fontSize="8.5" fill="#0d3b66">FRT</text>
    </svg>
  )
}
// ─── O que somos: um número oficial, a equipe junto e o MAX ─────────────────
function VisualSomos({ momento }: { momento: number }) {
  const v = (k: number) => (momento >= k ? "ma-on" : "")
  return (
    <div className="ma-somos">
      <div className={`ma-numero-zap ${v(1)}`}>
        <span className="ma-zap-icone" aria-hidden="true"><IconeZap /></span>
        <div><b>WhatsApp da sua empresa</b><small>um número oficial · API da Meta</small></div>
      </div>
      <div className={`ma-ligacoes ${v(2)}`} aria-hidden="true"><i /><i /><i /><i /></div>
      <div className="ma-pessoas">
        {["Vendas", "Suporte", "Financeiro"].map((x) => <span key={x} className={`ma-pessoa ${v(2)}`}><i aria-hidden="true">👤</i>{x}</span>)}
        <span className={`ma-pessoa ma-pessoa-max ${v(3)}`}><img src={pose("10-de-plantao")} alt="" />MAX · 24h</span>
      </div>
      <div className={`ma-publicos ${v(3)}`}><span>Clientes</span><span>Funcionários</span><span>Fornecedores</span></div>
    </div>
  )
}

// ─── O que oferecemos: três pilares, um de cada vez ───────────────────────────
const PILARES = [
  { icone: "💬", titulo: "Atender", texto: "Todo cliente respondido, na hora, 24h" },
  { icone: "🗂️", titulo: "Organizar", texto: "Equipe, setores e retornos no lugar" },
  { icone: "🚀", titulo: "Vender", texto: "Ofertas, cupons e marketing com custo aprovado" },
]
function VisualOferecemos({ momento }: { momento: number }) {
  return (
    <div className="ma-pilares">
      {PILARES.map((p, i) => (
        <div key={p.titulo} className={`ma-pilar ${momento >= i + 1 ? "ma-on" : ""} ${momento === i + 1 ? "ma-atual" : ""}`}>
          <span className="ma-pilar-icone" aria-hidden="true">{p.icone}</span>
          <div><b>{p.titulo}</b><span>{p.texto}</span></div>
        </div>
      ))}
    </div>
  )
}

// ─── Como funciona: o caminho da mensagem, acendendo passo a passo ────────────
const PASSOS = [
  { icone: "📱", titulo: "O cliente manda mensagem", texto: "no WhatsApp da sua empresa" },
  { icone: "🤖", titulo: "O MAX responde na hora", texto: "de dia ou de madrugada" },
  { icone: "📅", titulo: "Precisa de gente? Retorno agendado", texto: "no setor certo, com o resumo da conversa" },
  { icone: "👩‍💼", titulo: "A equipe responde no painel", texto: "todo mundo no mesmo número" },
  { icone: "📊", titulo: "Você acompanha tudo", texto: "ao vivo" },
]
function VisualFunciona({ momento }: { momento: number }) {
  return (
    <ol className="ma-passos">
      {PASSOS.map((p, i) => (
        <li key={p.titulo} className={`ma-passo ${momento >= i + 1 ? "ma-on" : ""} ${momento === i + 1 ? "ma-atual" : ""}`}>
          <span className="ma-passo-icone" aria-hidden="true">{p.icone}</span>
          <div><b>{p.titulo}</b><span>{p.texto}</span></div>
        </li>
      ))}
    </ol>
  )
}

// ─── Pausa: o atendente sai, o MAX assume as conversas e devolve na volta ─────
function VisualPausa({ momento }: { momento: number }) {
  const status = momento >= 2 ? ["Voltou", "ma-st-ok"] : momento >= 1 ? ["Em pausa · ☕ café", "ma-st-pausa"] : ["Atendendo", "ma-st-ok"]
  return (
    <div className="ma-pausa">
      <div className="ma-atendente">
        <span className="ma-atendente-foto" aria-hidden="true">C</span>
        <div><b>Carla</b><small>3 conversas</small></div>
        <span className={`ma-st ${status[1]}`} key={status[0]}>{status[0]}</span>
      </div>
      <div className={`ma-botao-pausa ${momento >= 1 && momento < 2 ? "ma-apertado" : ""}`}>{momento >= 1 && momento < 2 ? "▶ Voltar" : "⏸ Pausar"}</div>
      <div className={`ma-assumiu ${momento === 1 ? "ma-on" : ""}`}>
        <img src={pose("10-de-plantao")} alt="" />
        <div><b>MAX atendendo</b><small>as 3 conversas da Carla</small></div>
      </div>
      <div className="ma-clientes-pausa">
        {["Marcos", "Ana", "João"].map((n) => <span key={n} className={momento === 1 ? "ma-com-max" : ""}>{n}</span>)}
      </div>
      <p className={`ma-pausa-fim ${momento >= 2 ? "ma-on" : ""}`}>{momento >= 3 ? "Ninguém fica sem resposta ✓" : "3 conversas devolvidas para a Carla ✓"}</p>
      <p className="ma-ilustrativo">Tela ilustrativa, nomes fictícios</p>
    </div>
  )
}

// ─── Cena da assistência técnica: o MAX atende, testa e passa ao técnico ─────
function VisualSuporte() {
  const d = (s: number) => ({ ["--d" as string]: `${s}s` })
  return (
    <div className="ma-celular ma-suporte">
      <div className="ma-canais-suporte" style={d(0)}><span>WhatsApp</span><span>Site da empresa</span></div>
      <p className="ma-bolha ma-cli" style={d(0.3)}>O inversor parou e aparece erro de sobrecorrente.</p>
      <p className="ma-bolha ma-maxfala" style={d(2.6)}>Vamos resolver! Qual o modelo? Me manda uma foto da etiqueta.</p>
      <p className="ma-bolha ma-cli ma-foto" style={d(4.6)}><span aria-hidden="true">▣</span> foto da etiqueta</p>
      <p className="ma-bolha ma-maxfala" style={d(6.2)}>Passo 1: confira o cabo do motor. Passo 2: aumente o tempo de aceleração.</p>
      <p className="ma-bolha ma-cli ma-opcional" style={d(8.6)}>Fiz os dois e continua.</p>
      <div className="ma-chamado" style={d(10.4)}>
        <b>Chamado para o técnico (N2)</b>
        <span>Inversor 2,2 kW · erro de sobrecorrente</span>
        <span>Já testado: cabo do motor e aceleração</span>
        <span className="ma-opcional">Foto da etiqueta anexada</span>
      </div>
      <p className="ma-ilustrativo ma-opcional">Conversa ilustrativa</p>
    </div>
  )
}

// ─── Visual de cada cena ─────────────────────────────────────────────────────
function Visual({ chave, momento }: { chave: ChaveCena; momento: number }) {
  switch (chave) {
    case "somos":
      return <VisualSomos momento={momento} />
    case "oferecemos":
      return <VisualOferecemos momento={momento} />
    case "funciona":
      return <VisualFunciona momento={momento} />
    case "suporte":
      return <VisualSuporte />
    case "pausa":
      return <VisualPausa momento={momento} />
    case "recursos":
      return <VisualRecursos momento={momento} />
    case "oi":
      return <div className="ma-v-abre"><div className="ma-brilho" /></div>
    case "dor":
      return (
        <div className="ma-celular">
          <p className="ma-bolha ma-cli" style={{ ["--d" as string]: "0.2s" }}>Vocês têm esse sensor a pronta entrega?<small>seg 09:12</small></p>
          <p className="ma-bolha ma-emp" style={{ ["--d" as string]: "1.2s" }}>Tenho sim! Vou ver o preço e já te retorno.<small>seg 09:40</small></p>
          <p className="ma-bolha ma-cli" style={{ ["--d" as string]: "3.2s" }}>Oi? Preciso fechar hoje.<small>ter 10:22</small></p>
          <p className="ma-bolha ma-cli ma-perdeu" style={{ ["--d" as string]: "5.2s" }}>Obrigado, já fechei com outro fornecedor.<small>ter 16:47</small></p>
        </div>
      )
    case "prova":
      return (
        <div className="ma-prova">
          <p className="ma-numero-grande">+1.000%</p>
          <p className="ma-prova-sub">faturamento online · em 7 dos últimos 8 meses</p>
          <div className="ma-meses">
            {MESES_PROVA.map((m, i) => (
              <div key={m.mes} className="ma-mes" style={{ ["--d" as string]: `${0.6 + i * 0.18}s` }}>
                <span>{m.mes}</span><b>{m.pct}</b>
              </div>
            ))}
          </div>
          <p className="ma-fonte">{FONTE_PROVA}</p>
        </div>
      )
    case "vende":
      return (
        <div className="ma-celular ma-vende">
          <div className="ma-canais-suporte"><span>WhatsApp</span></div>
          <p className="ma-bolha ma-cli" style={{ ["--d" as string]: "0.4s" }}>Tem inversor para motor de 3 cv?</p>
          <div className="ma-bolha ma-maxfala ma-zap-produto" style={{ ["--d" as string]: "1.5s" }}>
            <span className="ma-produto-foto" />
            <span><b>Inversor 2,2 kW</b><small>É o ideal para 3 cv.</small></span>
          </div>
          <p className="ma-bolha ma-cli" style={{ ["--d" as string]: "4.2s" }}>Faz um desconto?</p>
          <p className="ma-bolha ma-maxfala" style={{ ["--d" as string]: "6.2s" }}>O preço eu seguro, mas no Pix hoje o frete fica por nossa conta. 😉</p>
          <p className="ma-bolha ma-cli" style={{ ["--d" as string]: "8.8s" }}>Fechado! Vai Brasil! 😄</p>
          <span className="ma-venda-ok" style={{ ["--d" as string]: "12.5s" }}>✓ Pedido fechado</span>
        </div>
      )
    case "equipe":
      return (
        <div className="ma-equipe">
          <div className="ma-retorno">
            <div><b>Carla</b> · cliente Marcos<span>retorno combinado 14:00</span></div>
            <span className="ma-status ma-status-ok">No prazo</span>
            <span className="ma-status ma-status-atraso">Atrasado 25 min</span>
          </div>
          <p className="ma-gerente">Gerente virtual: Carla, o retorno para o Marcos venceu. Já falou com ele?</p>
          <div className="ma-pilulas">
            <span className="ma-pilula ma-p-vermelha">Aguardando atendimento</span>
            <span className="ma-pilula ma-p-amarela">Retorno atrasado</span>
          </div>
          <p className="ma-ilustrativo">Tela ilustrativa, nomes fictícios</p>
        </div>
      )
    case "controle":
      return (
        <div className="ma-dono">
          {[["Conversas hoje", "128"], ["1ª resposta", "1min40"], ["Retornos cumpridos", "96%"], ["Nota do cliente", "4,8"]].map(([r, v], i) => (
            <div key={r} className="ma-kpi" style={{ ["--d" as string]: `${0.3 + i * 0.25}s` }}><span>{r}</span><b>{v}</b></div>
          ))}
          <div className="ma-ao-vivo" style={{ ["--d" as string]: "1.4s" }}><i /> Equipe ao vivo · 4 atendendo</div>
          <p className="ma-ilustrativo">Números ilustrativos</p>
        </div>
      )
    case "marketing":
      return (
        <div className="ma-aprovacao">
          <p className="ma-aprov-topo">Transmissão aguardando sua aprovação</p>
          <div className="ma-aprov-linha"><span>Vão receber</span><b>312 clientes</b></div>
          <p className="ma-aprov-nota">só quem conversou com a empresa nos últimos 30 dias</p>
          <div className="ma-aprov-linha ma-aprov-custo"><span>Custo previsto</span><b>R$ 109,20</b></div>
          <div className="ma-aprov-botoes"><span className="ma-aprovar">Aprovar</span><span className="ma-recusar">Recusar</span></div>
          <p className="ma-ilustrativo">Valores ilustrativos</p>
        </div>
      )
    case "seguro":
      return (
        <div className="ma-selos">
          {[["API oficial do WhatsApp", "Conexão oficial da Meta"], ["Regras da Meta", "Sem disparo fora da regra"], ["LGPD", "Consentimento desde o formulário"]].map(([t, s], i) => (
            <div key={t} className="ma-selo" style={{ ["--d" as string]: `${0.3 + i * 0.35}s` }}><IconeEscudo /><div><b>{t}</b><span>{s}</span></div></div>
          ))}
        </div>
      )
    default:
      return <div className="ma-v-convite"><div className="ma-brilho" /></div>
  }
}

// ─── Ícones ──────────────────────────────────────────────────────────────────
function IconePlay() { return <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" fill="currentColor" /></svg> }
function IconePausa() { return <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z" fill="currentColor" /></svg> }
function IconeVoltar() { return <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 5h2v14H6zM20 5v14L9 12z" fill="currentColor" /></svg> }
function IconeZap() { return <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /><path d="M9 8.5c.3 2.8 3 5.6 6 6.3l1-1.4-1.8-1-1 .8c-1-.5-2-1.5-2.4-2.5l.8-1-1-1.8z" fill="currentColor" /></svg> }
function IconeAvancar() { return <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M16 5h2v14h-2zM4 5v14l11-7z" fill="currentColor" /></svg> }
function IconeSom() { return <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4zM16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg> }
function IconeMudo() { return <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4zM16 9l5 6M21 9l-5 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg> }
function IconeEscudo() { return <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /><path d="M8.5 12l2.5 2.5 4.5-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg> }
