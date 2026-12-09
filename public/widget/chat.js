/*! (arquivo so com ASCII: os acentos estao como \uXXXX para funcionar em qualquer site, seja qual for a codificacao da pagina)
 * MAX \u2014 assistente virtual da FRT no site da loja.
 * Instala\u00e7\u00e3o (uma linha, antes do </body>):
 *   <script src="https://frtwhats.com/widget/chat.js" async></script>
 * Tudo roda no servidor do FRTWhats; nada \u00e9 instalado no servidor da loja.
 * A janela fica num Shadow DOM: o CSS da loja n\u00e3o afeta o chat e vice-versa.
 */
(function () {
  "use strict"
  if (window.__frtMaxCarregado) return
  window.__frtMaxCarregado = true

  var script = document.currentScript || document.querySelector('script[src*="/widget/chat.js"]')
  var SERVIDOR = script ? new URL(script.src).origin : "https://frtwhats.com"
  var API = SERVIDOR + "/api/site/chat"
  var WHATS_PADRAO = "5543999121284"
  var COR = "#0b5cad"
  var VERDE = "#25D366"
  var FIG = {
    saudacao: "01-aceno", agradecimento: "02-coracao", joinha: "04-joinha-piscando",
    apontarAbaixo: "06-apontando-para-baixo", pensamento: "07-pensando",
    atendimentoTecnico: "08-assistencia-tecnica", desculpas: "09-desculpas",
    natal: "11-natal", anoNovo: "12-ano-novo",
  }
  var SAUDACAO = "Oi! Eu sou o MAX, assistente virtual da FRT \ud83d\udc4b\nMe conta: o que voc\u00ea est\u00e1 procurando hoje?"

  function guardar(k, v) { try { localStorage.setItem(k, v) } catch (e) {} }
  function ler(k) { try { return localStorage.getItem(k) } catch (e) { return null } }
  function novaSessao() {
    var s = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : (Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2))
    return s.replace(/[^A-Za-z0-9-]/g, "").slice(0, 64)
  }
  var sessao = ler("frtMaxSessao")
  if (!sessao || !/^[A-Za-z0-9-]{16,64}$/.test(sessao)) { sessao = novaSessao(); guardar("frtMaxSessao", sessao) }

  var whats = WHATS_PADRAO
  var ligado = false
  var resumo = ""
  var enviando = false
  var aberto = false
  var carregouHistorico = false

  // \u2500\u2500\u2500 Estrutura \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
  var host = document.createElement("div")
  host.id = "frt-max-chat"
  host.style.cssText = "position:fixed;z-index:2147483000;right:0;bottom:0;width:0;height:0"
  var raiz = host.attachShadow ? host.attachShadow({ mode: "open" }) : host

  var css = "" +
    "*{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif}" +
    ".lancador{position:fixed;right:18px;bottom:18px;display:flex;flex-direction:column;align-items:flex-end;gap:10px}" +
    ".max{width:84px;height:84px;border-radius:50%;border:0;padding:0;cursor:pointer;background:#fff;box-shadow:0 6px 22px rgba(0,0,0,.25);overflow:hidden;transition:transform .2s}" +
    ".max:hover{transform:scale(1.06)}.max img{width:100%;height:100%;object-fit:cover}" +
    ".wa{width:52px;height:52px;border-radius:50%;background:" + VERDE + ";display:flex;align-items:center;justify-content:center;box-shadow:0 4px 14px rgba(0,0,0,.2);text-decoration:none}" +
    ".wa svg{width:28px;height:28px;fill:#fff}" +
    ".balao{max-width:220px;background:#fff;color:#222;padding:10px 14px;border-radius:14px 14px 4px 14px;box-shadow:0 4px 16px rgba(0,0,0,.18);font-size:14px;line-height:1.35;cursor:pointer;animation:surge .35s ease}" +
    "@keyframes surge{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}" +
    ".janela{position:fixed;right:18px;bottom:18px;width:370px;height:560px;max-height:calc(100vh - 36px);background:#f4f6f9;border-radius:16px;box-shadow:0 12px 40px rgba(0,0,0,.3);display:flex;flex-direction:column;overflow:hidden;animation:surge .25s ease}" +
    ".topo{background:" + COR + ";color:#fff;padding:10px 12px;display:flex;align-items:center;gap:10px}" +
    ".topo img{width:44px;height:44px;border-radius:50%;background:#fff}" +
    ".topo .nome{font-weight:700;font-size:15px}.topo .sub{font-size:12px;opacity:.85}" +
    ".topo .fechar{margin-left:auto;background:none;border:0;color:#fff;font-size:24px;cursor:pointer;line-height:1;padding:4px 8px}" +
    ".msgs{flex:1;overflow-y:auto;padding:14px 12px;display:flex;flex-direction:column;gap:8px}" +
    ".msgs>*{flex-shrink:0}" +
    ".m{max-width:85%;padding:9px 12px;border-radius:14px;font-size:14px;line-height:1.4;white-space:pre-wrap;word-wrap:break-word}" +
    ".m.bot{align-self:flex-start;background:#fff;color:#222;border-bottom-left-radius:4px;box-shadow:0 1px 2px rgba(0,0,0,.08)}" +
    ".m.vis{align-self:flex-end;background:" + COR + ";color:#fff;border-bottom-right-radius:4px}" +
    ".m a{color:inherit;text-decoration:underline;font-weight:600}" +
    ".fig{align-self:flex-start;width:110px;height:110px}" +
    ".digitando{align-self:flex-start;color:#777;font-size:13px;font-style:italic}" +
    ".acao{align-self:flex-start;display:inline-flex;align-items:center;gap:8px;background:" + VERDE + ";color:#fff;text-decoration:none;padding:9px 14px;border-radius:20px;font-size:14px;font-weight:600}" +
    ".acao svg{width:18px;height:18px;fill:#fff}" +
    ".rodape{background:#fff;border-top:1px solid #e3e6ea;padding:8px}" +
    ".linha{display:flex;gap:8px}" +
    ".linha textarea{flex:1;resize:none;border:1px solid #cfd5dc;border-radius:20px;padding:9px 14px;font-size:14px;height:40px;max-height:96px;outline:none}" +
    ".linha textarea:focus{border-color:" + COR + "}" +
    ".linha button{background:" + COR + ";color:#fff;border:0;border-radius:50%;width:40px;height:40px;cursor:pointer;font-size:18px}" +
    ".linha button:disabled{opacity:.5;cursor:default}" +
    ".aviso{font-size:11px;color:#888;margin-top:6px;text-align:center}.aviso a{color:#888}" +
    ".equipe{display:block;text-align:center;margin-top:6px;font-size:12px;color:#128C7E;text-decoration:none;font-weight:600}" +
    "@media (max-width:480px){.janela{right:0;bottom:0;width:100vw;height:100%;max-height:100%;border-radius:0}}"

  var ICONE_WA = '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 3C9 3 3.3 8.6 3.3 15.6c0 2.5.7 4.9 2 6.9L3 29l6.7-2.2c2 1.1 4.1 1.6 6.3 1.6 7 0 12.7-5.6 12.7-12.6S23 3 16 3zm0 23c-2 0-3.9-.5-5.6-1.5l-.4-.2-4 1.3 1.3-3.9-.3-.4c-1.1-1.7-1.7-3.6-1.7-5.6C5.3 9.8 10.1 5.1 16 5.1S26.7 9.8 26.7 15.7 21.9 26 16 26zm5.9-7.7c-.3-.2-1.9-.9-2.2-1-.3-.1-.5-.2-.7.2-.2.3-.8 1-1 1.2-.2.2-.4.2-.7.1-.3-.2-1.4-.5-2.6-1.6-1-.9-1.6-1.9-1.8-2.2-.2-.3 0-.5.1-.7l.5-.6c.2-.2.2-.4.3-.6.1-.2 0-.4 0-.6l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4-.3.3-1.2 1.1-1.2 2.8s1.2 3.2 1.4 3.5c.2.2 2.4 3.6 5.7 5 .8.3 1.4.5 1.9.7.8.2 1.5.2 2.1.1.6-.1 1.9-.8 2.2-1.5.3-.7.3-1.4.2-1.5-.1-.2-.3-.3-.6-.4z"/></svg>'

  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e }

  // Texto com links clic\u00e1veis (s\u00f3 http/https), sem innerHTML com conte\u00fado de fora.
  function comLinks(destino, texto) {
    var partes = String(texto).split(/(https?:\/\/[^\s<>"')\]]+)/g)
    for (var i = 0; i < partes.length; i++) {
      if (i % 2 === 1) {
        var a = el("a", null, partes[i]); a.href = partes[i]; a.target = "_blank"; a.rel = "noopener"
        destino.appendChild(a)
      } else if (partes[i]) destino.appendChild(document.createTextNode(partes[i]))
    }
  }

  function linkWhats(extra) {
    var txt = "Ol\u00e1! Vim do site da FRT (conversei com o MAX)." + (extra ? " " + extra : "")
    return "https://wa.me/" + whats + "?text=" + encodeURIComponent(txt)
  }

  var estilo = el("style"); estilo.textContent = css; raiz.appendChild(estilo)

  // Lan\u00e7ador: MAX animado + bot\u00e3o do WhatsApp.
  var lancador = el("div", "lancador")
  var balao = el("div", "balao", "Oi! Sou o MAX \ud83d\udc4b Posso te ajudar a escolher?")
  balao.style.display = "none"
  var botaoWa = el("a", "wa"); botaoWa.innerHTML = ICONE_WA; botaoWa.target = "_blank"; botaoWa.rel = "noopener"
  botaoWa.title = "Falar com a equipe FRT no WhatsApp"; botaoWa.setAttribute("aria-label", botaoWa.title)
  botaoWa.href = linkWhats("")
  var botaoMax = el("button", "max"); botaoMax.title = "Conversar com o MAX"; botaoMax.setAttribute("aria-label", "Conversar com o MAX, assistente virtual da FRT")
  var imgMax = el("img"); imgMax.alt = "MAX"; imgMax.src = SERVIDOR + "/max/animated/01-aceno.webp"
  botaoMax.appendChild(imgMax); botaoMax.style.display = "none"
  lancador.appendChild(balao); lancador.appendChild(botaoWa); lancador.appendChild(botaoMax)

  // Janela.
  var janela = el("div", "janela"); janela.style.display = "none"; janela.setAttribute("role", "dialog"); janela.setAttribute("aria-label", "Chat com o MAX")
  var topo = el("div", "topo")
  var av = el("img"); av.alt = ""; av.src = SERVIDOR + "/max/static/01-aceno.webp"
  var tit = el("div"); tit.appendChild(el("div", "nome", "MAX")); tit.appendChild(el("div", "sub", "Assistente virtual da FRT"))
  var fechar = el("button", "fechar", "\u00d7"); fechar.setAttribute("aria-label", "Fechar")
  topo.appendChild(av); topo.appendChild(tit); topo.appendChild(fechar)
  var msgs = el("div", "msgs")
  var rodape = el("div", "rodape")
  var linha = el("div", "linha")
  var campo = el("textarea"); campo.placeholder = "Digite sua mensagem..."; campo.maxLength = 500; campo.rows = 1
  var enviar = el("button", null, "\u27a4"); enviar.setAttribute("aria-label", "Enviar")
  linha.appendChild(campo); linha.appendChild(enviar)
  var equipe = el("a", "equipe", "Prefere falar com a equipe? Chamar no WhatsApp")
  equipe.target = "_blank"; equipe.rel = "noopener"; equipe.href = linkWhats("")
  var aviso = el("div", "aviso")
  aviso.appendChild(document.createTextNode("Atendimento com intelig\u00eancia artificial. N\u00e3o envie cart\u00e3o, senha ou CPF. "))
  var priv = el("a", null, "Privacidade"); priv.href = SERVIDOR + "/privacidade"; priv.target = "_blank"; priv.rel = "noopener"
  aviso.appendChild(priv)
  rodape.appendChild(linha); rodape.appendChild(equipe); rodape.appendChild(aviso)
  janela.appendChild(topo); janela.appendChild(msgs); janela.appendChild(rodape)

  raiz.appendChild(lancador); raiz.appendChild(janela)

  function rolar() { msgs.scrollTop = msgs.scrollHeight }
  function addMsg(de, texto) { var m = el("div", "m " + (de === "max" ? "bot" : "vis")); comLinks(m, texto); msgs.appendChild(m); rolar() }
  function addFig(id) {
    if (!FIG[id]) return
    var i = el("img", "fig"); i.alt = ""; i.src = SERVIDOR + "/max/animated/" + FIG[id] + ".webp"; msgs.appendChild(i); rolar()
  }
  function addAcao() {
    var a = el("a", "acao"); a.innerHTML = ICONE_WA; a.appendChild(document.createTextNode(" Falar com a equipe no WhatsApp"))
    a.href = linkWhats(resumo); a.target = "_blank"; a.rel = "noopener"; msgs.appendChild(a); rolar()
  }
  function atualizarLinks() { botaoWa.href = linkWhats(resumo); equipe.href = linkWhats(resumo) }

  function abrir() {
    aberto = true; balao.style.display = "none"; lancador.style.display = "none"; janela.style.display = "flex"
    guardar("frtMaxBalao", new Date().toISOString().slice(0, 10))
    if (!carregouHistorico) {
      carregouHistorico = true
      fetch(API + "?sessao=" + encodeURIComponent(sessao)).then(function (r) { return r.json() }).then(function (d) {
        var conv = (d && d.conversa) || []
        if (!conv.length) { addFig("saudacao"); addMsg("max", SAUDACAO) }
        for (var i = 0; i < conv.length; i++) addMsg(conv[i].de, conv[i].texto)
      }).catch(function () { addMsg("max", SAUDACAO) })
    }
    setTimeout(function () { campo.focus() }, 50)
  }
  function fecharJanela() { aberto = false; janela.style.display = "none"; lancador.style.display = "flex" }

  function mandar() {
    var texto = campo.value.trim()
    if (!texto || enviando) return
    enviando = true; enviar.disabled = true; campo.value = ""
    addMsg("vis", texto)
    var dig = el("div", "digitando", "MAX est\u00e1 digitando..."); msgs.appendChild(dig); rolar()
    fetch(API, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessao: sessao, texto: texto, pagina: location.href.slice(0, 300) }),
    }).then(function (r) { return r.json() }).then(function (d) {
      dig.remove()
      if (!d || !d.ok) { addMsg("max", "N\u00e3o consegui responder agora. Fale com a nossa equipe pelo WhatsApp! \ud83d\ude0a"); addAcao(); return }
      if (d.resumo) { resumo = d.resumo; atualizarLinks() }
      if (d.figurinha) addFig(d.figurinha)
      addMsg("max", d.resposta)
      if (d.whatsapp) addAcao()
    }).catch(function () {
      dig.remove(); addMsg("max", "Sem conex\u00e3o agora. Tente de novo ou fale com a equipe pelo WhatsApp."); addAcao()
    }).then(function () { enviando = false; enviar.disabled = false; if (aberto) campo.focus() })
  }

  botaoMax.addEventListener("click", abrir)
  balao.addEventListener("click", abrir)
  fechar.addEventListener("click", fecharJanela)
  enviar.addEventListener("click", mandar)
  campo.addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); mandar() } })

  function montar() {
    document.body.appendChild(host)
    // Pergunta ao servidor se o MAX est\u00e1 ligado. Desligado: fica s\u00f3 o bot\u00e3o do WhatsApp.
    fetch(API).then(function (r) { return r.json() }).then(function (d) {
      if (d && d.whatsapp) { whats = d.whatsapp; atualizarLinks() }
      ligado = !!(d && d.ligado)
    }).catch(function () { ligado = false }).then(function () {
      if (!ligado) return
      botaoMax.style.display = "block"
      // Bal\u00e3o de convite: uma vez por dia, depois de alguns segundos na p\u00e1gina.
      if (ler("frtMaxBalao") !== new Date().toISOString().slice(0, 10)) {
        setTimeout(function () { if (!aberto) balao.style.display = "block" }, 8000)
      }
    })
  }
  if (document.body) montar(); else document.addEventListener("DOMContentLoaded", montar)
})()
