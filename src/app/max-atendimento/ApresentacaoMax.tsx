"use client"

import { useCallback, useEffect, useRef, useState } from "react"

// ═══════════════════════════════════════════════════════════════════════════
// O MAX apresenta o MAX Atendimento: cenas curtas, o MAX animado, a voz dele
// (ElevenLabs, já em cache no servidor) e a legenda acompanhando a fala.
// Sem voz (servidor sem ElevenLabs, teto do dia, falha): a cena segue num
// relógio pelo tamanho da legenda, e a apresentação continua igual.
// Telas e números das cenas 6 a 8 são ILUSTRATIVOS (nomes e valores fictícios).
// ═══════════════════════════════════════════════════════════════════════════

type Cena = { id: string; legenda: string }

// Números reais da prova (painel de vendas da FRT). Atualizar antes do lançamento.
const MESES_PROVA = [
  { mes: "Mai", pct: "+1.178%" }, { mes: "Jun", pct: "+25.712%" }, { mes: "Jul", pct: "+5.538%" }, { mes: "Ago", pct: "+1.849%" },
  { mes: "Set", pct: "+3.315%" }, { mes: "Out", pct: "+2.032%" }, { mes: "Nov", pct: "+668%", abaixo: true }, { mes: "Dez*", pct: "+1.078%" },
]
const FONTE_PROVA = "Faturamento online da FRT (site e marketplaces), cada mês de 2026 contra o mesmo mês de 2025. *Dezembro até o dia 20."

const POSES = ["01-aceno", "07-pensando", "03-comemoracao", "10-de-plantao", "04-joinha-piscando", "08-assistencia-tecnica", "06-apontando-para-baixo", "04-joinha-piscando", "05-ajuda-com-a-meta", "02-coracao", "04-joinha-piscando", "03-comemoracao"]
const TITULOS = [
  "Oi, eu sou o MAX.",
  "Quantos ficaram sem resposta ontem?",
  "",
  "24 horas. Todo dia.",
  "No site, ele ajuda a vender.",
  "Deu defeito? Ele atende.",
  "Prometeu? Vai cumprir.",
  "Você no controle.",
  "Promoção com aprovação.",
  "Oficial e seguro.",
  "+30 recursos.",
  "5 empresas. 30 dias. Sem custo.",
]
const RECURSOS = [
  "Retorno com alarme", "Gerente virtual", "Faixa do que está parado", "Fila por setor", "Equipe ao vivo", "Tarefas com feedback",
  "Avisos com ciência", "MAX no site", "MAX no WhatsApp 24h", "Suporte técnico N1 e N2", "Copiloto do atendente", "Ofertas e cupons",
  "Transmissão aprovada", "Custo previsto", "Relatório do dia", "Métricas", "Avaliações", "URA por setor", "Conferência de spam", "Treinamento",
]

const pose = (nome: string) => `/max/animated/${nome}.webp`
const urlVoz = (id: string) => `/api/site/voz?id=${encodeURIComponent(id)}`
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

// "Quero minha vaga" abre um e-mail pronto para a caixa do MAX Atendimento.
const EMAIL_VAGA = "frtwhats@frtautomacao.com.br"
const ASSUNTO_VAGA = "Quero uma vaga no teste do MAX Atendimento"
const CORPO_VAGA = "Oi, Fabio!\n\nVi a apresentação do MAX Atendimento e quero concorrer a uma das 5 vagas do teste de 30 dias.\n\nEmpresa:\nMeu nome:\nWhatsApp para contato:\n"

export default function ApresentacaoMax({ cenas }: { cenas: Cena[] }) {
  const [iniciado, setIniciado] = useState(false)
  const [indice, setIndice] = useState(0)
  const [pausado, setPausado] = useState(false)
  const [legendaLigada, setLegendaLigada] = useState(true)
  const [somLigado, setSomLigado] = useState(true)
  const [palavras, setPalavras] = useState(0)
  const [cenaAcabou, setCenaAcabou] = useState(false)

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
    const letras = cenas[i].legenda.length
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
    setCenaAcabou(false)
    contar(`viu-${cenas[i].id}`)
    const a = audio.current
    if (!a) return
    modo.current = "voz"
    a.src = urlVoz(cenas[i].id)
    a.currentTime = 0
    if (!pausadoRef.current) a.play().catch(() => usarRelogio(i))
    // Prepara a próxima cena: gera/aquece a voz no servidor e baixa a pose.
    const prox = cenas[i + 1]
    if (prox) {
      void fetch(urlVoz(prox.id)).catch(() => {})
      const img = new Image()
      img.src = pose(POSES[i + 1] ?? POSES[0])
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

  function repetir() {
    contar("repetiu")
    fimContado.current = false
    pausadoRef.current = false
    setPausado(false)
    irPara(0)
  }

  function conversarComMax() {
    contar("conversa")
    if (audio.current) audio.current.pause()
    const w = window as unknown as { frtMaxAbrir?: () => void }
    if (w.frtMaxAbrir) { w.frtMaxAbrir(); return }
    if (document.querySelector('script[src*="/widget/chat.js"]')) return
    const s = document.createElement("script")
    s.src = "/widget/chat.js"
    s.async = true
    s.setAttribute("data-abrir", "1")
    document.body.appendChild(s)
  }

  const linkVaga = `mailto:${EMAIL_VAGA}?subject=${encodeURIComponent(ASSUNTO_VAGA)}&body=${encodeURIComponent(CORPO_VAGA)}`

  return (
    <div className="ma-palco">
      <audio ref={audio} preload="auto" playsInline />

      {!iniciado ? (
        <div className="ma-abertura">
          <div className="ma-brilho" />
          <img className="ma-max ma-max-abertura" src={pose("01-aceno")} alt="MAX, o mascote da FRT, acenando" />
          <p className="ma-olho">MAX Atendimento</p>
          <h1 className="ma-titulo-abertura">O MAX vai te apresentar.</h1>
          <p className="ma-sub">3 minutos · com som</p>
          <button className="ma-botao-comecar" onClick={comecar}>
            <IconePlay /> Começar
          </button>
          <p className="ma-assinatura">Uma criação FRT Automação</p>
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
            <p className="ma-marca">MAX Atendimento · FRT</p>
          </div>

          <div className="ma-cena" key={indice}>
            {TITULOS[indice] && <h2 className={`ma-titulo ${ultima ? "ma-titulo-convite" : ""}`}>{TITULOS[indice]}</h2>}
            <div className="ma-visual">
              <Visual indice={indice} />
            </div>
            <img className={`ma-max ma-max-${indice + 1}`} src={pose(POSES[indice])} alt="" aria-hidden="true" />
          </div>

          {ultima && (
            <div className="ma-acoes">
              <a className="ma-botao ma-botao-vaga" href={linkVaga} onClick={() => contar("vaga")}>
                <IconeEmail /> Quero minha vaga
              </a>
              <p className="ma-email-vaga">ou escreva para <b>{EMAIL_VAGA}</b></p>
              <button className="ma-botao ma-botao-conversar" onClick={conversarComMax}>Conversar com o MAX agora</button>
              <button className="ma-botao-texto" onClick={repetir}>Assistir de novo</button>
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
function Visual({ indice }: { indice: number }) {
  // Cena 6 (assistência técnica) entrou depois; as seguintes mantêm o visual de antes.
  if (indice === 5) return <VisualSuporte />
  switch (indice > 5 ? indice - 1 : indice) {
    case 0:
      return <div className="ma-v-abre"><div className="ma-brilho" /></div>
    case 1:
      return (
        <div className="ma-celular">
          <p className="ma-bolha ma-cli" style={{ ["--d" as string]: "0.2s" }}>Vocês têm esse sensor a pronta entrega?<small>seg 09:12</small></p>
          <p className="ma-bolha ma-emp" style={{ ["--d" as string]: "1.2s" }}>Tenho sim! Vou ver o preço e já te retorno.<small>seg 09:40</small></p>
          <p className="ma-bolha ma-cli" style={{ ["--d" as string]: "3.2s" }}>Oi? Preciso fechar hoje.<small>ter 10:22</small></p>
          <p className="ma-bolha ma-cli ma-perdeu" style={{ ["--d" as string]: "5.2s" }}>Obrigado, já fechei com outro fornecedor.<small>ter 16:47</small></p>
        </div>
      )
    case 2:
      return (
        <div className="ma-prova">
          <p className="ma-numero-grande">+1.000%</p>
          <p className="ma-prova-sub">faturamento online · em 7 dos últimos 8 meses</p>
          <div className="ma-meses">
            {MESES_PROVA.map((m, i) => (
              <div key={m.mes} className={`ma-mes ${m.abaixo ? "ma-mes-abaixo" : ""}`} style={{ ["--d" as string]: `${0.6 + i * 0.18}s` }}>
                <span>{m.mes}</span><b>{m.pct}</b>
              </div>
            ))}
          </div>
          <p className="ma-fonte">{FONTE_PROVA}</p>
        </div>
      )
    case 3:
      return (
        <div className="ma-24h">
          <div className="ma-relogio"><span className="ma-lua" />23:14</div>
          <div className="ma-canais">
            <span className="ma-canal" style={{ ["--d" as string]: "0.8s" }}>WhatsApp</span>
            <span className="ma-canal" style={{ ["--d" as string]: "1.2s" }}>Site</span>
            <span className="ma-canal" style={{ ["--d" as string]: "1.6s" }}>Domingo e feriado</span>
          </div>
        </div>
      )
    case 4:
      return (
        <div className="ma-navegador">
          <div className="ma-nav-barra"><i /><i /><i /><span>sua-loja.com.br</span></div>
          <div className="ma-produto">
            <div className="ma-produto-foto" />
            <div><b>Inversor de frequência 2,2 kW</b><span>220 V · trifásico</span></div>
          </div>
          <p className="ma-bolha ma-cli" style={{ ["--d" as string]: "0.6s" }}>Serve para motor de 3 cv?</p>
          <p className="ma-bolha ma-maxfala" style={{ ["--d" as string]: "1.8s" }}>Serve sim! Te mando o passo a passo da ligação.</p>
          <span className="ma-botao-produto" style={{ ["--d" as string]: "3s" }}>Ver produto</span>
        </div>
      )
    case 5:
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
    case 6:
      return (
        <div className="ma-dono">
          {[["Conversas hoje", "128"], ["1ª resposta", "1min40"], ["Retornos cumpridos", "96%"], ["Nota do cliente", "4,8"]].map(([r, v], i) => (
            <div key={r} className="ma-kpi" style={{ ["--d" as string]: `${0.3 + i * 0.25}s` }}><span>{r}</span><b>{v}</b></div>
          ))}
          <div className="ma-ao-vivo" style={{ ["--d" as string]: "1.4s" }}><i /> Equipe ao vivo · 4 atendendo</div>
          <p className="ma-ilustrativo">Números ilustrativos</p>
        </div>
      )
    case 7:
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
    case 8:
      return (
        <div className="ma-selos">
          {[["API oficial do WhatsApp", "Conexão oficial da Meta"], ["Regras da Meta", "Sem disparo fora da regra"], ["LGPD", "Consentimento desde o formulário"]].map(([t, s], i) => (
            <div key={t} className="ma-selo" style={{ ["--d" as string]: `${0.3 + i * 0.35}s` }}><IconeEscudo /><div><b>{t}</b><span>{s}</span></div></div>
          ))}
        </div>
      )
    case 9:
      return (
        <div className="ma-recursos">
          {RECURSOS.map((r, i) => <span key={r} className="ma-recurso" style={{ ["--d" as string]: `${0.15 + i * 0.12}s` }}>{r}</span>)}
          <span className="ma-recurso ma-recurso-extra" style={{ ["--d" as string]: `${0.15 + RECURSOS.length * 0.12}s` }}>+ o que a sua empresa precisar</span>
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
function IconeAvancar() { return <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M16 5h2v14h-2zM4 5v14l11-7z" fill="currentColor" /></svg> }
function IconeSom() { return <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4zM16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg> }
function IconeMudo() { return <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4zM16 9l5 6M21 9l-5 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg> }
function IconeEscudo() { return <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /><path d="M8.5 12l2.5 2.5 4.5-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg> }
function IconeEmail() { return <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M4 7l8 6 8-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /></svg> }
