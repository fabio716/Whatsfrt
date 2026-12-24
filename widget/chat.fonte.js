/*!
 * MAX — o vendedor da FRT no site da loja.
 * Instalação (uma linha, antes do </body>):
 *   <script src="https://frtwhats.com/widget/chat.js" async></script>
 * Tudo roda no servidor do FRTWhats; nada é instalado no servidor da loja.
 *
 * FONTE LEGÍVEL. Depois de editar, gere o arquivo publicado com:
 *   python3 scripts/gerar_widget.py
 * (public/widget/chat.js sai só com ASCII: funciona em qualquer site, seja qual for a codificação.)
 */
(function () {
  "use strict"
  if (window.__frtMaxCarregado) return
  window.__frtMaxCarregado = true

  var script = document.currentScript || document.querySelector('script[src*="/widget/chat.js"]')
  var SERVIDOR = script ? new URL(script.src).origin : "https://frtwhats.com"
  var API = SERVIDOR + "/api/site/chat"
  // Modo equipe: o mesmo MAX dentro do FRTWhats, para os funcionários (sem venda, sem WhatsApp).
  var EQUIPE = !!(script && (script.getAttribute("data-modo") === "equipe" || /[?&]modo=equipe\b/.test(script.src)))
  if (EQUIPE) API = SERVIDOR + "/api/max/equipe"
  var saudacaoEquipe = "", vozSaudacaoEquipe = null, calmoEquipe = false
  var COR = "#0b5cad"
  var VERDE = "#25D366"
  var SILENCIO_MS = 40000 // visitante parado depois da resposta do MAX → o MAX puxa a conversa
  var ENTRADA_MS = 10000 // tempo na página até o MAX entrar na tela
  var FIG = {
    saudacao: "01-aceno", agradecimento: "02-coracao", joinha: "04-joinha-piscando",
    ajudaComMeta: "05-ajuda-com-a-meta", apontarAbaixo: "06-apontando-para-baixo", pensamento: "07-pensando",
    atendimentoTecnico: "08-assistencia-tecnica", desculpas: "09-desculpas",
    natal: "11-natal", anoNovo: "12-ano-novo",
  }
  var SAUDACAO = "Opa! Eu sou o MAX, da FRT 👋\nMe conta: o que você está procurando hoje?"

  function guardar(k, v) { try { localStorage.setItem(k, v) } catch (e) {} }
  function ler(k) { try { return localStorage.getItem(k) } catch (e) { return null } }
  function hoje() { return new Date().toISOString().slice(0, 10) }
  function novaSessao() {
    var s = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : (Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2))
    return s.replace(/[^A-Za-z0-9-]/g, "").slice(0, 64)
  }
  var sessao = ler("frtMaxSessao")
  if (!sessao || !/^[A-Za-z0-9-]{16,64}$/.test(sessao)) { sessao = novaSessao(); guardar("frtMaxSessao", sessao) }

  var whats = "5543999121284"
  var ligado = false
  var resumo = ""
  var enviando = false
  var aberto = false
  var carregouHistorico = false
  var conversou = false // o visitante já mandou mensagem (vale também para conversa de outra página)
  var timerSilencio = null
  var saidaUsada = false
  var naoLidas = 0
  var vozServidor = false // o servidor tem voz configurada
  var vozLigada = ler("frtMaxSom") !== "0" // o visitante pode silenciar (🔇)
  var audio = null

  // Nome do produto da página (para o MAX puxar assunto com contexto).
  // Nome do produto SÓ em página de produto. Página inicial, categoria, busca etc. → "".
  function produtoDaPagina() {
    var nome = ""
    var scripts = document.querySelectorAll('script[type="application/ld+json"]')
    for (var i = 0; i < scripts.length && !nome; i++) {
      try {
        var j = JSON.parse(scripts[i].textContent || "null"), lista = [].concat(j && j["@graph"] ? j["@graph"] : j)
        for (var k = 0; k < lista.length; k++) if (lista[k] && /Product/.test([].concat(lista[k]["@type"]).join(" "))) { nome = lista[k].name || ""; break }
      } catch (e) { /* JSON-LD inválido: ignora */ }
    }
    if (!nome) {
      var og = document.querySelector('meta[property="og:type"]')
      var ehProduto = (og && /product/i.test(og.content || "")) || !!document.querySelector('[itemtype*="schema.org/Product"]') || /\/produtos?\//i.test(location.pathname)
      var h = document.querySelector("h1")
      if (ehProduto && h) nome = h.textContent || ""
    }
    nome = String(nome).replace(/\s+/g, " ").trim()
    if (location.pathname === "/" || /frt\s*automa|comercial e banc/i.test(nome)) return ""
    // Nome curto: o código do modelo ("S8000", "HT-880 MIX"); sem código, o começo do nome.
    var modelo = /\b([A-Z]{1,4}-?\d{2,5}[A-Z]{0,3}(?:\s+MIX)?)\b/.exec(nome)
    if (modelo) return modelo[1]
    nome = nome.split(/\s+(?:com|FRT|-|–)\s+/)[0]
    return nome.length >= 4 && nome.length <= 60 ? nome : ""
  }

  // ─── Estrutura ────────────────────────────────────────────────────────────
  var host = document.createElement("div")
  host.id = "frt-max-chat"
  host.style.cssText = "position:fixed;z-index:2147483000;right:0;bottom:0;width:0;height:0"
  var raiz = host.attachShadow ? host.attachShadow({ mode: "open" }) : host

  var css = "" +
    "*{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif}" +
    ".lancador{position:fixed;right:18px;bottom:calc(18px + var(--folga,0px));display:flex;flex-direction:column;align-items:flex-end;gap:10px}" +
    // O MAX de corpo inteiro, em pé no canto da tela (não uma bolinha).
    ".botaoMax{touch-action:none;position:relative;width:140px;height:140px;margin-right:-14px;margin-bottom:-10px;border:0;padding:0;cursor:pointer;background:none;transition:transform .2s;filter:drop-shadow(0 8px 12px rgba(0,0,0,.28))}" +
    ".botaoMax:hover{transform:scale(1.08) rotate(-3deg)}.botaoMax img{width:100%;height:100%;object-fit:contain}" +
    ".botaoMax:after{content:'';position:absolute;left:22%;right:22%;bottom:-2px;height:10px;border-radius:50%;background:rgba(0,0,0,.18);filter:blur(3px);z-index:-1}" +
    ".botaoMax.pula{animation:pula 1s ease}" +
    "@keyframes pula{0%,100%{transform:none}25%{transform:translateY(-14px) rotate(-6deg)}50%{transform:translateY(0)}70%{transform:translateY(-6px) rotate(4deg)}}" +
    ".online{position:absolute;right:14px;top:14px;width:16px;height:16px;border-radius:50%;background:#22c55e;border:3px solid #fff;animation:vivo 2s infinite}" +
    "@keyframes vivo{0%,100%{box-shadow:0 0 0 0 rgba(34,197,94,.6)}50%{box-shadow:0 0 0 7px rgba(34,197,94,0)}}" +
    ".selo{position:absolute;top:4px;left:8px;min-width:24px;height:24px;border-radius:12px;background:#e11d48;color:#fff;font-size:13px;font-weight:700;display:none;align-items:center;justify-content:center;padding:0 6px;border:2px solid #fff}" +
    ".wa{width:54px;height:54px;border-radius:50%;background:" + VERDE + ";display:flex;align-items:center;justify-content:center;box-shadow:0 4px 14px rgba(0,0,0,.2);text-decoration:none}" +
    ".wa svg{width:28px;height:28px;fill:#fff}" +
    // O MAX "entrando na tela": corpo inteiro com balão de fala.
    // Na entrada, o próprio MAX do canto cresce e fala (o do canto some enquanto isso).
    ".entrada{position:fixed;right:4px;bottom:calc(4px + var(--folga,0px));display:flex;align-items:flex-end;gap:0;animation:entra .7s cubic-bezier(.2,1.4,.4,1)}" +
    "@keyframes entra{from{opacity:0;transform:translateX(160px) rotate(8deg)}to{opacity:1;transform:none}}" +
    ".caixaCorpo{position:relative;line-height:0}" +
    ".entrada .corpo{width:230px;height:230px;object-fit:contain;filter:drop-shadow(0 10px 16px rgba(0,0,0,.3))}" +
    ".fala{max-width:270px;background:#fff;color:#1f2937;padding:13px 15px;border-radius:18px 18px 4px 18px;box-shadow:0 8px 26px rgba(0,0,0,.22);font-size:15px;line-height:1.4;margin-bottom:150px;margin-right:-30px}" +
    ".fala b{color:" + COR + "}" +
    ".fala .bts{display:flex;gap:6px;margin-top:10px}" +
    ".fala button{border:0;border-radius:16px;padding:7px 12px;font-size:13px;font-weight:600;cursor:pointer}" +
    ".sim{background:" + COR + ";color:#fff}.nao{background:#eef1f5;color:#555}" +
    ".x{position:absolute;top:-10px;right:-10px;width:26px;height:26px;border-radius:50%;border:0;background:#fff;box-shadow:0 2px 8px rgba(0,0,0,.25);cursor:pointer;font-size:16px;line-height:1;color:#555}" +
    ".janela{position:fixed;right:18px;bottom:calc(18px + var(--folga,0px));width:380px;height:580px;max-height:calc(100vh - 36px - var(--folga,0px));background:#f4f6f9;border-radius:18px;box-shadow:0 14px 44px rgba(0,0,0,.32);display:flex;flex-direction:column;overflow:hidden;animation:abre .3s cubic-bezier(.2,1.3,.4,1)}" +
    "@keyframes abre{from{opacity:0;transform:translateY(30px) scale(.92)}to{opacity:1;transform:none}}" +
    ".topo{background:linear-gradient(135deg," + COR + ",#1478d4);color:#fff;padding:10px 12px;display:flex;align-items:center;gap:10px}" +
    ".topo .av{position:relative;width:48px;height:48px}.topo .av img{width:48px;height:48px;border-radius:50%;background:#fff}" +
    ".topo .av i{position:absolute;right:0;bottom:0;width:13px;height:13px;border-radius:50%;background:#22c55e;border:2px solid #fff}" +
    ".topo>div:nth-child(2){margin-right:auto}.topo .nome{font-weight:800;font-size:16px}.topo .sub{font-size:12px;opacity:.9}" +
    ".topo .som{background:rgba(255,255,255,.18);border:0;color:#fff;border-radius:50%;width:34px;height:34px;cursor:pointer;font-size:16px;display:none}" +
    ".topo .av.falando img{animation:fala .35s infinite alternate}" +
    "@keyframes fala{from{transform:scale(1) rotate(-3deg)}to{transform:scale(1.08) rotate(3deg)}}" +
    ".topo .fechar{background:none;border:0;color:#fff;font-size:26px;cursor:pointer;line-height:1;padding:4px 8px}" +
    ".msgs{position:relative;flex:1;overflow-y:auto;padding:14px 12px;display:flex;flex-direction:column;gap:8px}" +
    ".msgs>*{flex-shrink:0}" +
    ".m{max-width:85%;padding:9px 12px;border-radius:14px;font-size:14px;line-height:1.4;white-space:pre-wrap;word-wrap:break-word;animation:surge .3s ease}" +
    "@keyframes surge{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}" +
    ".m.bot{align-self:flex-start;background:#fff;color:#222;border-bottom-left-radius:4px;box-shadow:0 1px 2px rgba(0,0,0,.08)}" +
    ".m.vis{align-self:flex-end;background:" + COR + ";color:#fff;border-bottom-right-radius:4px}" +
    ".m a{color:inherit;text-decoration:underline;font-weight:600}" +
    ".fig{align-self:flex-start;width:120px;height:120px;animation:entraFig .5s cubic-bezier(.2,1.5,.4,1)}" +
    "@keyframes entraFig{from{opacity:0;transform:scale(.4) rotate(-12deg)}to{opacity:1;transform:none}}" +
    ".digitando{align-self:flex-start;background:#fff;border-radius:14px;padding:10px 14px;display:flex;gap:4px}" +
    ".digitando span{width:7px;height:7px;border-radius:50%;background:#9aa4b2;animation:pisca 1s infinite}" +
    ".digitando span:nth-child(2){animation-delay:.15s}.digitando span:nth-child(3){animation-delay:.3s}" +
    "@keyframes pisca{0%,60%,100%{opacity:.3;transform:none}30%{opacity:1;transform:translateY(-3px)}}" +
    ".cupom{align-self:flex-start;border:2px dashed #e11d48;background:#fff1f2;border-radius:14px;padding:10px 14px;display:flex;align-items:center;gap:10px;animation:entraFig .5s ease}" +
    ".cupom .cod{font-size:18px;font-weight:800;letter-spacing:1px;color:#be123c}" +
    ".cupom button{background:#e11d48;color:#fff;border:0;border-radius:14px;padding:7px 12px;font-weight:700;font-size:13px;cursor:pointer}" +
    ".acao{align-self:flex-start;display:inline-flex;align-items:center;gap:8px;background:" + VERDE + ";color:#fff;text-decoration:none;padding:9px 14px;border-radius:20px;font-size:14px;font-weight:600;animation:surge .3s ease}" +
    ".acao svg{width:18px;height:18px;fill:#fff}" +
    ".coracao{position:absolute;bottom:20px;font-size:22px;pointer-events:none;animation:sobe 1.8s ease-out forwards}" +
    "@keyframes sobe{from{opacity:1;transform:translateY(0) scale(.6)}to{opacity:0;transform:translateY(-260px) scale(1.3)}}" +
    ".form{align-self:stretch;background:#fff;border:2px solid " + COR + ";border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:7px;animation:surge .3s ease}" +
    ".form b{font-size:14px;color:" + COR + "}" +
    ".form input[type=text],.form input[type=tel],.form input[type=email]{border:1px solid #cfd5dc;border-radius:10px;padding:8px 10px;font-size:13.5px;outline:none}" +
    ".form input:focus{border-color:" + COR + "}" +
    ".form label{display:flex;gap:7px;align-items:flex-start;font-size:11.5px;color:#4b5563;line-height:1.35}" +
    ".form label a{color:" + COR + "}" +
    ".form .bts{display:flex;gap:6px}.form .bts button{flex:1;border:0;border-radius:16px;padding:9px;font-weight:700;font-size:13px;cursor:pointer}" +
    ".form .ok{background:" + COR + ";color:#fff}.form .ok:disabled{opacity:.45;cursor:default}.form .nao{background:#eef1f5;color:#555}" +
    ".form .erro{color:#b91c1c;font-size:12px}" +
    ".respira{align-self:stretch;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:14px;padding:14px;display:flex;flex-direction:column;align-items:center;gap:10px;animation:surge .3s ease}" +
    ".respira .bola{width:70px;height:70px;border-radius:50%;background:radial-gradient(circle,#6ee7b7,#10b981);transition:transform 4s ease-in-out;transform:scale(.6)}" +
    ".respira .txt{font-size:15px;font-weight:700;color:#065f46}" +
    ".respira .sub{font-size:12px;color:#047857}" +
    ".respira button{border:0;background:#fff;color:#065f46;border-radius:14px;padding:6px 14px;font-size:12px;font-weight:600;cursor:pointer}" +
    ".entrada.suave{animation:aparece 1.6s ease}.entrada.suave .corpo{width:120px;height:120px}" +
    "@keyframes aparece{from{opacity:0}to{opacity:1}}" +
    ".rodape{background:#fff;border-top:1px solid #e3e6ea;padding:8px}" +
    ".linha{display:flex;gap:8px}" +
    ".linha textarea{flex:1;resize:none;border:1px solid #cfd5dc;border-radius:20px;padding:9px 14px;font-size:14px;height:40px;max-height:96px;outline:none}" +
    ".linha textarea:focus{border-color:" + COR + "}" +
    ".linha button{background:" + COR + ";color:#fff;border:0;border-radius:50%;width:40px;height:40px;cursor:pointer;font-size:18px}" +
    ".linha button:disabled{opacity:.5;cursor:default}" +
    ".aviso{font-size:10.5px;color:#9aa0a6;margin-top:6px;text-align:center}.aviso a{color:#9aa0a6}" +
    ".equipe{display:block;text-align:center;margin-top:6px;font-size:12px;color:#128C7E;text-decoration:none;font-weight:600}" +
    // Dois botões grandes e claros no rodapé do site: falar com a equipe / receber proposta.
    ".acoes{display:flex;gap:8px;margin-top:8px}" +
    // Avaliação do MAX (fim da conversa): opcional, uma vez por conversa, sem dado pessoal.
    ".aval{align-self:stretch;background:#fff;border:1px solid #e4e7ec;border-radius:14px;padding:12px;text-align:center;font-size:14px;color:#1f2937}" +
    ".aval p{margin:0 0 9px;font-weight:600}" +
    ".aval .bts{display:flex;gap:6px;justify-content:center;flex-wrap:wrap}" +
    ".aval button{border:1px solid #d6dbe3;background:#fff;border-radius:999px;padding:7px 11px;font-size:13.5px;cursor:pointer;color:#1f2937}" +
    ".aval button:hover{border-color:#2563eb;color:#2563eb}" +
    ".aval small{display:block;margin-top:8px;color:#6b7280;font-size:11.5px}" +
    ".bt{flex:1;display:flex;align-items:center;justify-content:center;gap:6px;border-radius:12px;padding:10px 8px;font-size:13.5px;font-weight:700;text-decoration:none;cursor:pointer;line-height:1.2;text-align:center}" +
    ".bt.zap{background:" + VERDE + ";color:#fff}.bt.zap svg{width:18px;height:18px;fill:#fff;flex-shrink:0}" +
    ".bt.prop{background:#fff;color:" + COR + ";border:2px solid " + COR + "}" +
    // Palco: com a conversa aberta, o MAX fica EM PÉ ao lado da janela (corpo inteiro),
    // respirando, pensando enquanto responde e balançando enquanto fala.
    ".palco{position:fixed;right:404px;bottom:calc(16px + var(--folga,0px));width:240px;height:240px;pointer-events:none;animation:entra .7s cubic-bezier(.2,1.4,.4,1)}" +
    ".boneco{position:relative;width:100%;height:100%;animation:respira 3s ease-in-out infinite;transform-origin:50% 100%}" +
    ".palco img{width:100%;height:100%;object-fit:contain;filter:drop-shadow(0 12px 18px rgba(0,0,0,.3))}" +
    ".vestida{position:absolute;pointer-events:none;filter:drop-shadow(0 1px 1px #0003)}" +
    ".boneco.mini{width:84px;height:84px;flex:none;animation:none}.boneco.mini img{width:100%;height:100%;object-fit:contain}" +
    "@keyframes respira{0%,100%{transform:scale(1)}50%{transform:scale(1.025) translateY(-2px)}}" +
    ".palco.falando img{animation:falaCorpo .32s ease-in-out infinite alternate}" +
    "@keyframes falaCorpo{from{transform:rotate(-2.5deg) scale(1)}to{transform:rotate(2.5deg) scale(1.05) translateY(-4px)}}" +
    ".palco .coracao{bottom:150px}" +
    // Acessórios das reações (ao lado do MAX no palco).
    ".adereco{position:absolute;pointer-events:none}" +
    ".vestiu{display:flex;align-items:center;gap:10px;align-self:flex-start;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:14px;padding:8px 12px;font:600 14px system-ui,sans-serif;color:#14532d;animation:entra .6s cubic-bezier(.2,1.4,.4,1)}" +
    ".calc{left:-6px;bottom:44px;width:78px;background:#1f2937;border-radius:10px;padding:6px;box-shadow:0 6px 14px rgba(0,0,0,.35);transform:rotate(-8deg);animation:entraFig .4s ease}" +
    ".calc .visor{background:#bbf7d0;color:#14532d;font:700 13px monospace;text-align:right;padding:4px 5px;border-radius:4px;margin-bottom:5px;overflow:hidden;white-space:nowrap}" +
    ".calc .teclas{display:grid;grid-template-columns:repeat(4,1fr);gap:3px}" +
    ".calc .teclas i{height:9px;border-radius:2px;background:#6b7280}" +
    ".calc .teclas i.aperta{background:#22c55e;transform:scale(.85)}" +
    ".caminhao{bottom:6px;font-size:46px;animation:anda 2.2s linear infinite}" +
    "@keyframes anda{from{left:240px}to{left:-80px}}" +
    ".ferramenta{left:6px;bottom:120px;font-size:40px;animation:aperta .5s ease-in-out infinite alternate}" +
    "@keyframes aperta{from{transform:rotate(-25deg)}to{transform:rotate(25deg)}}" +
    ".engrenagem{font-size:28px;animation:gira 1.4s linear infinite}" +
    "@keyframes gira{to{transform:rotate(360deg)}}" +
    ".lupa{font-size:38px;animation:procura 1.6s ease-in-out infinite}" +
    "@keyframes procura{0%{left:10px;bottom:150px}50%{left:150px;bottom:180px}100%{left:10px;bottom:150px}}" +
    ".festa{font-size:30px;animation:sobe 1.6s ease-out infinite}" +
    "@media (max-width:900px){.palco{display:none!important}}" +
    "@media (max-width:480px){.janela{right:0;bottom:0;width:100vw;height:100%;max-height:100%;border-radius:0}.botaoMax{width:110px;height:110px}.entrada .corpo{width:160px;height:160px}.fala{max-width:220px;margin-bottom:110px;font-size:14px}}"

  var ICONE_WA = '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 3C9 3 3.3 8.6 3.3 15.6c0 2.5.7 4.9 2 6.9L3 29l6.7-2.2c2 1.1 4.1 1.6 6.3 1.6 7 0 12.7-5.6 12.7-12.6S23 3 16 3zm0 23c-2 0-3.9-.5-5.6-1.5l-.4-.2-4 1.3 1.3-3.9-.3-.4c-1.1-1.7-1.7-3.6-1.7-5.6C5.3 9.8 10.1 5.1 16 5.1S26.7 9.8 26.7 15.7 21.9 26 16 26zm5.9-7.7c-.3-.2-1.9-.9-2.2-1-.3-.1-.5-.2-.7.2-.2.3-.8 1-1 1.2-.2.2-.4.2-.7.1-.3-.2-1.4-.5-2.6-1.6-1-.9-1.6-1.9-1.8-2.2-.2-.3 0-.5.1-.7l.5-.6c.2-.2.2-.4.3-.6.1-.2 0-.4 0-.6l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4-.3.3-1.2 1.1-1.2 2.8s1.2 3.2 1.4 3.5c.2.2 2.4 3.6 5.7 5 .8.3 1.4.5 1.9.7.8.2 1.5.2 2.1.1.6-.1 1.9-.8 2.2-1.5.3-.7.3-1.4.2-1.5-.1-.2-.3-.3-.6-.4z"/></svg>'

  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e }

  // Texto com links clicáveis (só http/https), sem innerHTML com conteúdo de fora.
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
    var txt = "Olá! Vim do site da FRT (conversei com o MAX)." + (extra ? " " + extra : "")
    return "https://wa.me/" + whats + "?text=" + encodeURIComponent(txt)
  }

  var estilo = el("style"); estilo.textContent = css; raiz.appendChild(estilo)

  // Lançador: MAX + botão do WhatsApp.
  var lancador = el("div", "lancador")
  var botaoWa = el("a", "wa"); botaoWa.innerHTML = ICONE_WA; botaoWa.target = "_blank"; botaoWa.rel = "noopener"
  botaoWa.title = "Falar com a equipe FRT no WhatsApp"; botaoWa.setAttribute("aria-label", botaoWa.title)
  botaoWa.href = linkWhats("")
  var botaoMax = el("button", "botaoMax"); botaoMax.title = "Conversar com o MAX"; botaoMax.setAttribute("aria-label", "Conversar com o MAX, da FRT")
  var imgMax = el("img"); imgMax.alt = "MAX"; imgMax.src = SERVIDOR + "/max/animated/01-aceno.webp"
  var selo = el("span", "selo", "1")
  botaoMax.appendChild(imgMax); botaoMax.appendChild(el("span", "online")); botaoMax.appendChild(selo)
  botaoMax.style.display = "none"
  // Poses do MAX parado no canto: ele acena, pisca, pensa... nunca fica "congelado".
  var POSES = ["01-aceno", "04-joinha-piscando", "07-pensando", "01-aceno", "06-apontando-para-baixo"]
  var pose = 0
  var poseLancador = "01-aceno", camisaLancador = null
  function trocarPose(nome) { poseLancador = nome; imgMax.src = SERVIDOR + "/max/animated/" + nome + ".webp"; if (camisaLancador) encaixar(camisaLancador, nome) }
  botaoMax.addEventListener("mouseenter", function () { trocarPose("01-aceno") })
  lancador.appendChild(botaoWa); lancador.appendChild(botaoMax)

  // O MAX entrando na tela (corpo + balão). Criado sob demanda.
  var entrada = null
  function tirarEntrada() { if (entrada) { entrada.remove(); entrada = null; if (!aberto) lancador.style.display = "flex" } }
  var falaAoAbrir = "", acaoAoAbrir = null, equipeOnline = true
  function mostrarEntrada(texto, figura, botoes, aoAbrirDiz, aoAbrirFaz) {
    if (aberto) return
    tirarEntrada()
    entrada = el("div", calmoEquipe ? "entrada suave" : "entrada")
    var fala = el("div", "fala"); fala.style.position = "relative"
    comLinks(fala, texto)
    var x = el("button", "x", "×"); x.setAttribute("aria-label", "Fechar"); x.addEventListener("click", tirarEntrada)
    fala.appendChild(x)
    if (botoes) {
      var bts = el("div", "bts")
      var sim = el("button", "sim", botoes[0]); sim.addEventListener("click", function () { falaAoAbrir = aoAbrirDiz || ""; acaoAoAbrir = aoAbrirFaz || null; tirarEntrada(); abrir() })
      var nao = el("button", "nao", botoes[1]); nao.addEventListener("click", tirarEntrada)
      bts.appendChild(sim); bts.appendChild(nao); fala.appendChild(bts)
    } else fala.addEventListener("click", function () { tirarEntrada(); abrir() })
    var corpo = el("img", "corpo"); corpo.alt = ""; corpo.src = SERVIDOR + "/max/animated/" + (FIG[figura] || "01-aceno") + ".webp"
    corpo.style.cursor = "pointer"; corpo.addEventListener("click", function () { tirarEntrada(); abrir() })
    var caixaCorpo = el("div", "caixaCorpo"); caixaCorpo.appendChild(corpo)
    var tEnt = timeDaConversa(); if (tEnt) { var vEnt = camisaVestida(tEnt); encaixar(vEnt, FIG[figura] || "01-aceno"); caixaCorpo.appendChild(vEnt) }
    entrada.appendChild(fala); entrada.appendChild(caixaCorpo)
    lancador.style.display = "none"
    raiz.appendChild(entrada)
  }

  // Janela.
  var janela = el("div", "janela"); janela.style.display = "none"; janela.setAttribute("role", "dialog"); janela.setAttribute("aria-label", "Conversa com o MAX")
  var topo = el("div", "topo")
  var av = el("div", "av"); var avImg = el("img"); avImg.alt = ""; avImg.src = SERVIDOR + "/max/static/01-aceno.webp"; av.appendChild(avImg); av.appendChild(el("i"))
  var tit = el("div"); tit.appendChild(el("div", "nome", "MAX")); tit.appendChild(el("div", "sub", "Atendimento FRT · online agora"))
  var fechar = el("button", "fechar", "×"); fechar.setAttribute("aria-label", "Fechar")
  var som = el("button", "som"); som.setAttribute("aria-label", "Ligar ou desligar a voz do MAX")
  function pintarSom() { som.textContent = vozLigada ? "🔊" : "🔇"; som.title = vozLigada ? "Silenciar o MAX" : "Ouvir o MAX" }
  pintarSom()
  som.addEventListener("click", function () { vozLigada = !vozLigada; guardar("frtMaxSom", vozLigada ? "1" : "0"); pintarSom(); if (!vozLigada) pararFala() })
  topo.appendChild(av); topo.appendChild(tit); topo.appendChild(som); topo.appendChild(fechar)
  var msgs = el("div", "msgs")
  var rodape = el("div", "rodape")
  var linha = el("div", "linha")
  var campo = el("textarea"); campo.placeholder = "Digite sua mensagem..."; campo.maxLength = 500; campo.rows = 1
  var enviar = el("button", null, "➤"); enviar.setAttribute("aria-label", "Enviar")
  linha.appendChild(campo); linha.appendChild(enviar)
  var equipe = el("a", "bt zap"); equipe.innerHTML = ICONE_WA; equipe.appendChild(document.createTextNode("Falar com a equipe"))
  equipe.target = "_blank"; equipe.rel = "noopener"; equipe.href = linkWhats("")
  var linkProposta = el("a", "bt prop", "📝 Quero uma proposta")
  linkProposta.href = "#"
  linkProposta.addEventListener("click", function (e) { e.preventDefault(); addFormProposta() })
  var aviso = el("div", "aviso")
  aviso.appendChild(document.createTextNode("O MAX usa inteligência artificial. Não envie cartão, senha ou CPF. "))
  var priv = el("a", null, "Privacidade"); priv.href = SERVIDOR + "/privacidade"; priv.target = "_blank"; priv.rel = "noopener"
  aviso.appendChild(priv)
  var acoes = el("div", "acoes"); acoes.appendChild(equipe); acoes.appendChild(linkProposta)
  rodape.appendChild(linha); rodape.appendChild(acoes); rodape.appendChild(aviso)
  janela.appendChild(topo); janela.appendChild(msgs); janela.appendChild(rodape)

  var palco = el("div", "palco"); palco.style.display = "none"
  var boneco = el("div", "boneco"), palcoImg = el("img"); palcoImg.alt = ""; boneco.appendChild(palcoImg); palco.appendChild(boneco)
  raiz.appendChild(lancador); raiz.appendChild(palco); raiz.appendChild(janela)
  // Com tela larga o MAX fica no palco; no celular (janela em tela cheia) as expressões vão na conversa.
  function temPalco() { return window.innerWidth > 900 }
  function poseNoPalco(nome) { poseAtual = nome; if (camisaPalco) encaixar(camisaPalco, nome); palcoImg.src = SERVIDOR + "/max/animated/" + nome + ".webp"; avImg.src = SERVIDOR + "/max/animated/" + nome + ".webp" }

  // Voz: só com a janela aberta (o visitante já clicou, então o navegador deixa tocar).
  function pararFala() { if (audio) { audio.pause(); audio = null } av.classList.remove("falando"); palco.classList.remove("falando") }
  function falar(id) {
    if (!vozServidor || !vozLigada || !aberto || !id) return
    pararFala()
    audio = new Audio(SERVIDOR + "/api/site/voz?id=" + encodeURIComponent(id))
    var este = audio
    audio.addEventListener("playing", function () { if (audio === este) { av.classList.add("falando"); palco.classList.add("falando") } })
    audio.addEventListener("ended", function () { if (audio === este) pararFala() })
    audio.addEventListener("error", function () { if (audio === este) pararFala() })
    var p = audio.play(); if (p && p.catch) p.catch(function () { pararFala() })
  }

  function rolar() { msgs.scrollTop = msgs.scrollHeight }
  function addMsg(de, texto) { var m = el("div", "m " + (de === "max" ? "bot" : "vis")); comLinks(m, texto); msgs.appendChild(m); rolar() }
  // ── Torcida: o cliente conta o time e o MAX "veste a camisa" (só cores, sem escudo).
  // Time que não está na lista → camiseta "I ❤️ <time>".
  var TIMES = [
    [/flamengo|mengo/, "#c8102e", "#111", "h"], [/corinthians|timao/, "#fff", "#111"], [/palmeiras|verdao/, "#006437", "#fff"],
    [/sao paulo|spfc/, "#fff", "#d71920", "f"], [/santos|peixe/, "#fff", "#111"], [/vasco/, "#111", "#fff", "f"],
    [/fluminense|flu\b/, "#7a1f2b", "#00613c", "v"], [/botafogo|fogao/, "#111", "#fff", "v"], [/gremio/, "#0d80bf", "#111", "v"],
    [/internacional|colorado|\binter\b/, "#e30613", "#fff"], [/atletico mineiro|atletico-mg|atletico mg|\bgalo\b/, "#111", "#fff", "v"],
    [/cruzeiro/, "#0033a0", "#fff"], [/bahia/, "#fff", "#0055a4"], [/vitoria/, "#e30613", "#111", "h"], [/sport/, "#e30613", "#111", "h"],
    [/fortaleza/, "#1b4fa0", "#e30613", "h"], [/ceara/, "#111", "#fff", "v"], [/athletico|furacao/, "#e30613", "#111", "v"],
    [/coritiba|coxa/, "#fff", "#00613c"], [/goias/, "#00613c", "#fff"], [/bragantino/, "#fff", "#e30613"], [/juventude/, "#00613c", "#fff"],
    [/ponte preta/, "#fff", "#111"], [/guarani/, "#00613c", "#fff"], [/nautico/, "#e30613", "#fff", "v"], [/santa cruz/, "#e30613", "#111", "h"],
    [/paysandu/, "#4fa3e0", "#fff", "v"], [/\bremo\b/, "#0b2a5b", "#fff"], [/america/, "#00613c", "#111"], [/selecao|brasil/, "#ffdf00", "#009c3b"],
  ]
  function corDoTime(nome) {
    var n = String(nome || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    for (var i = 0; i < TIMES.length; i++) if (TIMES[i][0].test(n)) return TIMES[i]
    return null
  }
  // Sigla do emblema (genérico — escudo oficial é marca do clube): "COR", "FLA", "SP", "AM".
  function siglaDoTime(nome) {
    var ps = String(nome).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().split(/\s+/).filter(function (w) { return w && !/^(DE|DA|DO|DOS|E|FC|EC|SC|CR|CLUBE|ESPORTE)$/.test(w) })
    if (!ps.length) return "?"
    return ps.length > 1 ? (ps[0][0] + ps[1][0]) : ps[0].slice(0, 3)
  }
  // Camisa VESTIDA no MAX: desenho 100×70 que cobre o tronco (as mangas pegam os ombros).
  // O nome do time só entra como texto (textContent), nunca como HTML.
  function camisaVestida(time) {
    var c = corDoTime(time), a = c ? c[1] : "#ffffff", b = c ? c[2] : "#111111", padrao = c ? (c[3] || "") : "", faixas = ""
    if (padrao === "h") for (var y = 22; y < 70; y += 12) faixas += '<rect x="0" y="' + y + '" width="100" height="6" fill="' + b + '"/>'
    if (padrao === "v") for (var x = 24; x < 80; x += 12) faixas += '<rect x="' + x + '" y="0" width="6" height="70" fill="' + b + '"/>'
    if (padrao === "f") faixas = '<polygon points="22,6 34,6 80,62 68,70" fill="' + b + '"/>'
    var forma = "M24 2 L38 2 Q50 12 62 2 L76 2 L99 16 L91 32 L79 26 L79 69 L21 69 L21 26 L9 32 L1 16 Z"
    var marca = c
      ? '<circle cx="64" cy="22" r="8" fill="' + b + '" stroke="' + a + '" stroke-width="1.5"/><text class="sigla" x="64" y="25" text-anchor="middle" font-family="Arial Black,Arial" font-weight="900" font-size="7" fill="' + a + '"></text>' +
        '<rect x="34" y="38" width="32" height="11" rx="2" fill="#fff" opacity=".92"/><text x="50" y="46.5" text-anchor="middle" font-family="Arial Black,Arial" font-weight="900" font-size="8" fill="#0d3b66">FRT</text>'
      : '<text x="50" y="30" text-anchor="middle" font-family="Arial Black,Arial" font-weight="900" font-size="12" fill="#111">I <tspan fill="#e11d48">\u2764</tspan></text><text class="nome" x="50" y="46" text-anchor="middle" font-family="Arial Black,Arial" font-weight="900" fill="#111"></text>'
    var w = el("div", "vestida")
    w.innerHTML = '<svg viewBox="0 0 100 70" preserveAspectRatio="none" width="100%" height="100%" aria-hidden="true"><defs><clipPath id="frtVest"><path d="' + forma + '"/></clipPath></defs>' +
      '<g clip-path="url(#frtVest)"><rect width="100" height="70" fill="' + a + '"/>' + faixas + '<path d="M38 2 Q50 12 62 2" fill="none" stroke="' + b + '" stroke-width="3"/></g>' +
      '<path d="' + forma + '" fill="none" stroke="#0004" stroke-width="1.2"/>' + marca + "</svg>"
    var sg = w.querySelector(".sigla"); if (sg) sg.textContent = siglaDoTime(time)
    var nm = w.querySelector(".nome")
    if (nm) { var t = String(time).slice(0, 14).toUpperCase(); nm.textContent = t; nm.setAttribute("font-size", t.length > 9 ? "7" : t.length > 6 ? "9" : "11") }
    return w
  }
  // Posição do tronco em cada pose (medida nas imagens 512×512): [esquerda, topo, largura, altura] em %.
  var TRONCO = { "03-comemoracao": [35, 46.5, 30, 20], "12-ano-novo": [35, 46.5, 30, 20], "04-joinha-piscando": [32, 47.5, 36, 24.5], "05-ajuda-com-a-meta": [32, 47.5, 36, 24.5] }
  function encaixar(w, pose) { var t = TRONCO[pose] || [33, 47.5, 34, 23]; w.style.left = t[0] + "%"; w.style.top = t[1] + "%"; w.style.width = t[2] + "%"; w.style.height = t[3] + "%" }
  // A camisa é SÓ desta conversa: fica no sessionStorage (some ao fechar a aba), presa ao id da
  // sessão e vale no máximo 2 h. Outro cliente no mesmo computador nunca vê o time do anterior.
  try { localStorage.removeItem("frtMaxTime") } catch (e) {} // limpa a versão antiga (guardava para sempre)
  function guardarTime(time) { try { sessionStorage.setItem("frtMaxTime", JSON.stringify({ s: sessao, t: time, em: Date.now() })) } catch (e) {} }
  function timeDaConversa() {
    try {
      var d = JSON.parse(sessionStorage.getItem("frtMaxTime") || "null")
      if (d && d.s === sessao && Date.now() - d.em < 2 * 3600 * 1000) return d.t
      sessionStorage.removeItem("frtMaxTime")
    } catch (e) {}
    return null
  }
  var camisaPalco = null, poseAtual = "01-aceno"
  function vestirNoPalco() {
    if (camisaPalco) { camisaPalco.remove(); camisaPalco = null }
    if (camisaLancador) { camisaLancador.remove(); camisaLancador = null }
    var t = timeDaConversa(); if (!t) return
    camisaPalco = camisaVestida(t); encaixar(camisaPalco, poseAtual); boneco.appendChild(camisaPalco)
    camisaLancador = camisaVestida(t); encaixar(camisaLancador, poseLancador); botaoMax.insertBefore(camisaLancador, botaoMax.children[1] || null)
  }
  function vestirCamisa(time) {
    guardarTime(time)
    var c = el("div", "vestiu"), mini = el("div", "boneco mini"), img = el("img"); img.alt = ""
    img.src = SERVIDOR + "/max/animated/01-aceno.webp"; mini.appendChild(img)
    var v = camisaVestida(time); encaixar(v, "01-aceno"); mini.appendChild(v)
    c.appendChild(mini)
    c.appendChild(el("span", null, corDoTime(time) ? "Vesti a camisa do " + time + "! ⚽❤️" : "Olha eu de camiseta nova! 😄"))
    msgs.appendChild(c); rolar(); coracoes(); vestirNoPalco()
  }
  vestirNoPalco() // trocou de página na mesma aba: o MAX do canto já aparece com a camisa

  function addFig(id) {
    if (!FIG[id]) return
    if (aberto && temPalco()) { poseNoPalco(FIG[id]); return } // no computador a expressão aparece no MAX em pé
    var i = el("img", "fig"); i.alt = ""; i.src = SERVIDOR + "/max/animated/" + FIG[id] + ".webp"; msgs.appendChild(i); rolar()
  }
  function coracoes() {
    for (var i = 0; i < 9; i++) {
      (function (n) {
        setTimeout(function () {
          var c = el("span", "coracao", ["❤️", "💙", "💚", "✨"][n % 4])
          c.style.left = (10 + Math.random() * 75) + "%"
          ;(aberto && temPalco() ? palco : msgs).appendChild(c); setTimeout(function () { c.remove() }, 1900)
        }, n * 120)
      })(i)
    }
  }
  function addCupom(codigo) {
    var c = el("div", "cupom")
    c.appendChild(el("span", null, "🎟️"))
    c.appendChild(el("span", "cod", codigo))
    var b = el("button", null, "Copiar cupom")
    b.addEventListener("click", function () {
      var feito = function () { b.textContent = "Copiado! ✓" }
      if (navigator.clipboard) navigator.clipboard.writeText(codigo).then(feito, feito); else feito()
    })
    c.appendChild(b); msgs.appendChild(c); rolar(); coracoes()
  }
  function addAcao() {
    var a = el("a", "acao"); a.innerHTML = ICONE_WA; a.appendChild(document.createTextNode(" Falar com a equipe no WhatsApp"))
    a.href = linkWhats(resumo); a.target = "_blank"; a.rel = "noopener"; msgs.appendChild(a); rolar()
  }
  // ─── Proposta especial: formulário OPCIONAL, com consentimento (LGPD) ─────
  // Nada é pedido na conversa: só aqui, se o visitante quiser. "Não, obrigado" sempre disponível.
  function addFormProposta(saida) {
    if (EQUIPE || ler("frtMaxProposta") === "enviada" || msgs.querySelector(".form")) return
    var f = el("div", "form")
    f.appendChild(el("b", null, saida ? "💌 Preço super especial pra você" : "📝 Proposta especial pra você"))
    f.appendChild(el("span", null, saida ? "Deixa seu e-mail ou WhatsApp que eu peço pros meus amigos vendedores te mandarem. É opcional!" : "Deixe seu contato e a equipe da FRT prepara uma proposta caprichada. É opcional!"))
    function campoForm(tipo, ph, max) { var i = el("input"); i.type = tipo; i.placeholder = ph; i.maxLength = max; f.appendChild(i); return i }
    var nome = campoForm("text", "Seu nome *", 80)
    var email = saida ? campoForm("email", "Seu e-mail", 120) : null
    if (!saida) email = campoForm("email", "Seu e-mail", 120)
    var fone = campoForm("tel", "ou WhatsApp com DDD", 20)
    var empresa = campoForm("text", "Empresa (opcional)", 120)
    var rot = el("label"); var ck = el("input"); ck.type = "checkbox"
    rot.appendChild(ck)
    var t = el("span"); t.appendChild(document.createTextNode("Autorizo a FRT a me contatar por WhatsApp e/ou e-mail para enviar esta proposta. Posso pedir para apagar meus dados quando quiser. "))
    var pl = el("a", null, "Privacidade"); pl.href = SERVIDOR + "/privacidade"; pl.target = "_blank"; pl.rel = "noopener"; t.appendChild(pl)
    rot.appendChild(t); f.appendChild(rot)
    var erro = el("div", "erro"); f.appendChild(erro)
    var bts = el("div", "bts"); var ok = el("button", "ok", saida ? "Quero o preço especial 💌" : "Quero a proposta"); var nao = el("button", "nao", "Não, obrigado")
    ok.disabled = true
    ck.addEventListener("change", function () { ok.disabled = !ck.checked })
    bts.appendChild(nao); bts.appendChild(ok); f.appendChild(bts)
    nao.addEventListener("click", function () { f.remove(); addMsg("max", "Tranquilo! 😊 Sigo por aqui com você. No que mais posso ajudar?") })
    ok.addEventListener("click", function () {
      erro.textContent = ""
      if (nome.value.trim().length < 2) { erro.textContent = "Informe seu nome."; return }
      var temFone = fone.value.replace(/\D/g, "").length >= 10, temEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.value.trim())
      if (!(temFone || temEmail)) { erro.textContent = "Informe um e-mail ou um WhatsApp com DDD."; return }
      ok.disabled = true; ok.textContent = "Enviando…"
      fetch(SERVIDOR + "/api/site/lead", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome: nome.value, telefone: temFone ? fone.value : "", email: email.value, empresa: empresa.value, resumo: resumo, consentimento: ck.checked, soEmail: !temFone }),
      }).then(function (r) { return r.json() }).then(function (d) {
        if (!d || !d.ok) { erro.textContent = (d && d.erro) || "Não consegui enviar agora."; ok.disabled = false; ok.textContent = saida ? "Quero o preço especial 💌" : "Quero a proposta"; return }
        guardar("frtMaxProposta", "enviada")
        f.remove()
        addFig("agradecimento")
        addMsg("max", "Prontinho, " + nome.value.trim().split(/\s+/)[0] + "! 🎉 " + (saida ? (equipeOnline ? "Já passei pros meus amigos vendedores: eles te mandam o preço especial ainda hoje." : "Assim que meus amigos vendedores voltarem, eles te mandam o preço especial.") : "Já passei tudo pra equipe: eles vão preparar sua proposta especial e te chamar em breve.") + " Obrigado pela confiança!")
        coracoes()
      }).catch(function () { erro.textContent = "Sem conexão. Tente de novo."; ok.disabled = false; ok.textContent = saida ? "Quero o preço especial 💌" : "Quero a proposta" })
    })
    msgs.appendChild(f); rolar()
  }

  // ─── Respirar com o MAX (equipe): 4 ciclos de inspira 4 s, segura 4 s, solta 4 s ──
  var respirando = null
  function respirar() {
    if (respirando) return
    if (!aberto) abrir()
    var card = el("div", "respira"), bola = el("div", "bola"), txt = el("div", "txt", "Vamos juntos 🌿"), sub = el("div", "sub", "Ombros soltos, olhos podem fechar.")
    var parar = el("button", null, "Parar")
    card.appendChild(bola); card.appendChild(txt); card.appendChild(sub); card.appendChild(parar)
    msgs.appendChild(card); rolar()
    var passos = [["Inspira pelo nariz…", 1], ["Segura…", 1], ["Solta devagar pela boca…", .6]], i = 0, ciclos = 0
    function fim(texto) { clearInterval(respirando); respirando = null; card.remove(); addFig("agradecimento"); addMsg("max", texto) }
    parar.addEventListener("click", function () { fim("Tudo bem 💙 Quando quiser, a gente respira de novo.") })
    function passo() {
      if (ciclos >= 4) { fim("Muito bem 💚 Fica um pouquinho nessa calma. Tô aqui se precisar."); return }
      txt.textContent = passos[i][0]; bola.style.transform = "scale(" + passos[i][1] + ")"
      i = (i + 1) % 3; if (i === 0) ciclos++
      sub.textContent = "Ciclo " + Math.min(ciclos + 1, 4) + " de 4"
    }
    passo(); respirando = setInterval(passo, 4000)
  }

  function atualizarLinks() { botaoWa.href = linkWhats(resumo); equipe.href = linkWhats(resumo) }
  // ─── Reação ao que o visitante acabou de pedir (sem IA: instantânea) ──────
  var REACOES = [
    { tipo: "calculadora", re: /desconto|cupom|caro|barat|pre[çc]o|valor|quanto (custa|sai|fica)|parcel|pix|[àa] vista|promo|negoci|condi[çc][ãa]o/i, rotulo: "MAX está fazendo as contas 🧮", pose: "07-pensando" },
    { tipo: "caminhao", re: /frete|entrega|envio|enviar|prazo|chega|correio|transportadora|rastre/i, rotulo: "MAX está conferindo o frete 🚚", pose: "07-pensando" },
    { tipo: "ferramenta", re: /defeito|travand|trava|n[ãa]o liga|erro|quebr|assist[êe]ncia|conserto|consert|manuten|problema|parou|n[ãa]o conta|rejeit|barulho/i, rotulo: "MAX está vendo o manual 🔧", pose: "08-assistencia-tecnica" },
    { tipo: "festa", re: /vou (comprar|levar|fechar)|quero (comprar|levar|fechar)|fechad|comprei|pode mandar|bora fechar/i, rotulo: "MAX ficou animado! 🎉", pose: "04-joinha-piscando" },
  ]
  var adereco = null, timerAdereco = null
  function tirarAdereco() { clearInterval(timerAdereco); if (adereco) { adereco.forEach(function (a) { a.remove() }); adereco = null } }
  function reacaoPara(texto) {
    for (var i = 0; i < REACOES.length; i++) if (REACOES[i].re.test(texto || "")) return REACOES[i]
    return { tipo: "lupa", rotulo: "MAX está pensando 🔎", pose: "07-pensando" }
  }
  function mostrarAdereco(tipo) {
    tirarAdereco()
    if (!temPalco() || !aberto) return
    var itens = []
    if (tipo === "calculadora") {
      var c = el("div", "adereco calc"); var visor = el("div", "visor", "0"); var teclas = el("div", "teclas")
      for (var k = 0; k < 16; k++) teclas.appendChild(el("i"))
      c.appendChild(visor); c.appendChild(teclas); itens.push(c)
      timerAdereco = setInterval(function () {
        visor.textContent = (Math.random() * 9000 + 100).toFixed(2).replace(".", ",")
        var ts = teclas.children; for (var t = 0; t < ts.length; t++) ts[t].className = Math.random() < .18 ? "aperta" : ""
      }, 160)
    } else if (tipo === "caminhao") {
      itens.push(el("div", "adereco caminhao", "🚚"))
    } else if (tipo === "ferramenta") {
      itens.push(el("div", "adereco ferramenta", "🔧"))
      var g1 = el("div", "adereco engrenagem", "⚙️"); g1.style.left = "170px"; g1.style.bottom = "170px"; itens.push(g1)
      var g2 = el("div", "adereco engrenagem", "⚙️"); g2.style.left = "196px"; g2.style.bottom = "150px"; g2.style.animationDirection = "reverse"; itens.push(g2)
    } else if (tipo === "festa") {
      ;["🎉", "🎊", "❤️", "✨", "🎉"].forEach(function (e, n) { var f = el("div", "adereco festa", e); f.style.left = (20 + n * 40) + "px"; f.style.bottom = "120px"; f.style.animationDelay = (n * .25) + "s"; itens.push(f) })
    } else {
      itens.push(el("div", "adereco lupa", "🔎"))
    }
    itens.forEach(function (a) { palco.appendChild(a) })
    adereco = itens
  }

  function digitando(texto) {
    var r = reacaoPara(texto)
    if (temPalco() && aberto) { poseNoPalco(r.pose); mostrarAdereco(r.tipo) }
    var d = el("div", "digitando"); d.appendChild(el("span")); d.appendChild(el("span")); d.appendChild(el("span"))
    var rot = el("em", null, r.rotulo); rot.style.cssText = "font-size:12px;color:#6b7280;margin-left:6px;font-style:normal"; d.appendChild(rot)
    msgs.appendChild(d); rolar(); return d
  }
  function pular() {
    if (calmoEquipe) return // modo calmo: nada de pulos
    botaoMax.classList.remove("pula"); void botaoMax.offsetWidth; botaoMax.classList.add("pula") }
  function selar(n) { naoLidas = n; selo.textContent = String(n); selo.style.display = n ? "flex" : "none" }

  // Mostra a resposta do MAX (com figurinha, cupom, corações e WhatsApp).
  function mostrarResposta(d) {
    tirarAdereco()
    resumo = d.resumo || ""; atualizarLinks() // sempre o resumo da última resposta (nunca um antigo)
    if (d.figurinha) addFig(d.figurinha); else if (aberto && temPalco()) poseNoPalco("04-joinha-piscando")
    addMsg("max", d.resposta)
    if (d.cupom) addCupom(d.cupom)
    if (d.figurinha === "agradecimento" || d.figurinha === "ajudaComMeta") coracoes()
    if (d.time) vestirCamisa(d.time)
    if (d.whatsapp) addAcao()
    if (d.proposta) addFormProposta()
    falar(d.voz)
    if (!aberto) {
      selar(naoLidas + 1); pular()
      mostrarEntrada(d.resposta.length > 140 ? d.resposta.slice(0, 137) + "..." : d.resposta, d.figurinha || "joinha", null)
    }
  }

  function carregarHistorico(depois) {
    if (carregouHistorico) { if (depois) depois(); return }
    carregouHistorico = true
    fetch(API + "?sessao=" + encodeURIComponent(sessao)).then(function (r) { return r.json() }).then(function (d) {
      var conv = (d && d.conversa) || []
      if (!conv.length) {
        addFig("saudacao")
        if (EQUIPE) { addMsg("max", (d && d.saudacao) || saudacaoEquipe || SAUDACAO); falar((d && d.vozSaudacao) || vozSaudacaoEquipe) }
        else { addMsg("max", SAUDACAO); falar("saudacao") }
      }
      for (var i = 0; i < conv.length; i++) { addMsg(conv[i].de, conv[i].texto); if (conv[i].de === "visitante") conversou = true }
      if (conv.length) { addFig("saudacao"); addMsg("max", "Voltei! 😄 Quer continuar de onde paramos?"); falar("voltei") }
    }).catch(function () { addMsg("max", SAUDACAO) }).then(function () { if (depois) depois() })
  }

  function abrir() {
    aberto = true; tirarEntrada(); selar(0); lancador.style.display = "none"; janela.style.display = "flex"
    if (temPalco()) { poseNoPalco("01-aceno"); palco.style.display = "block"; vestirNoPalco() }
    guardar("frtMaxEntrada", hoje())
    carregarHistorico(function () {
      if (falaAoAbrir) { addFig("agradecimento"); addMsg("max", falaAoAbrir); coracoes(); falaAoAbrir = "" }
      if (acaoAoAbrir) { var a = acaoAoAbrir; acaoAoAbrir = null; a() }
    })
    setTimeout(function () { campo.focus() }, 50)
  }
  window.frtMaxAbrir = function () { if (ligado && !aberto) abrir() }
  function fecharJanela() { pararFala(); tirarAdereco(); aberto = false; janela.style.display = "none"; palco.style.display = "none"; lancador.style.display = "flex" }

  // ─── Avaliação do MAX ───────────────────────────────────────────────────
  // Aparece UMA vez por conversa, no fim: quando o visitante se despede/agradece,
  // ou fica 60 s parado depois de pelo menos 2 perguntas (com a janela aberta).
  var perguntasVis = 0, timerAval = null
  var DESPEDIDA = /\b(obrigad[oa]|obg|valeu|vlw|era s[oó] isso|s[oó] isso|tchau|at[eé] mais|beleza|blz|perfeito|resolvido|entendi|show)\b/i
  function jaAvaliou() { return ler("frtMaxAval") === sessao }
  function enviarAval(dados) {
    fetch(SERVIDOR + "/api/site/avaliacao", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sessao: sessao, resolveu: dados.resolveu, nota: dados.nota || "" }) }).catch(function () {})
  }
  function pedirAvaliacao() {
    clearTimeout(timerAval)
    if (EQUIPE || !aberto || !conversou || jaAvaliou() || perguntasVis < 1) return
    guardar("frtMaxAval", sessao)
    var card = el("div", "aval"), p = el("p", "", "O MAX resolveu o que você precisava?"), bts = el("div", "bts")
    var escolhido = null
    ;[["sim", "✅ Resolveu"], ["parte", "🤏 Em parte"], ["nao", "❌ Não"]].forEach(function (o) {
      var b = el("button", "", o[1]); b.type = "button"
      b.addEventListener("click", function () {
        escolhido = o[0]; enviarAval({ resolveu: escolhido })
        if (escolhido === "nao") { card.remove(); addMsg("max", "Poxa, desculpa! 😕 Vou melhorar. Se quiser, a nossa equipe te ajuda pelo WhatsApp:"); addAcao(); return }
        p.textContent = "Que nota você dá pro MAX?"; bts.innerHTML = ""
        ;[["super", "🦸 SUPERMAX"], ["bem", "😊 Mandou bem"], ["melhorar", "😐 Dá pra melhorar"]].forEach(function (n) {
          var bn = el("button", "", n[1]); bn.type = "button"
          bn.addEventListener("click", function () { enviarAval({ resolveu: escolhido, nota: n[0] }); card.remove(); addMsg("max", n[0] === "melhorar" ? "Valeu pela sinceridade! Vou caprichar mais. 💪" : "Valeu demais! 💙"); if (n[0] === "super") coracoes() })
          bts.appendChild(bn)
        })
      })
      bts.appendChild(b)
    })
    card.appendChild(p); card.appendChild(bts); card.appendChild(el("small", "", "Opcional · não pedimos nenhum dado seu"))
    msgs.appendChild(card); rolar()
  }
  function armarAvaliacao(textoVisitante) {
    clearTimeout(timerAval)
    if (EQUIPE || jaAvaliou()) return
    if (textoVisitante && DESPEDIDA.test(textoVisitante) && perguntasVis >= 2) { timerAval = setTimeout(pedirAvaliacao, 1800); return }
    if (perguntasVis >= 2) timerAval = setTimeout(pedirAvaliacao, 60000)
  }

  function armarSilencio() {
    clearTimeout(timerSilencio)
    if (EQUIPE) return
    if (!conversou) return
    timerSilencio = setTimeout(function () { cutucar("silencio") }, SILENCIO_MS)
  }

  // O MAX puxa a conversa sozinho (o servidor limita a 2 vezes por conversa).
  function cutucar(evento) {
    if (enviando || !conversou) return
    enviando = true
    var dig = aberto ? digitando() : null
    fetch(API, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessao: sessao, evento: evento, pagina: location.href.slice(0, 300), time: timeDaConversa() || "", propostaEnviada: ler("frtMaxProposta") === "enviada" }),
    }).then(function (r) { return r.json() }).then(function (d) {
      if (dig) dig.remove()
      if (d && d.ok && !d.nada && d.resposta) mostrarResposta(d)
    }).catch(function () { if (dig) dig.remove(); tirarAdereco() }).then(function () { enviando = false })
  }

  function mandar() {
    var texto = campo.value.trim()
    if (!texto || enviando) return
    clearTimeout(timerSilencio)
    enviando = true; enviar.disabled = true; campo.value = ""; conversou = true; perguntasVis++; clearTimeout(timerAval)
    addMsg("vis", texto)
    var dig = digitando(texto)
    var inicio = Date.now()
    fetch(API, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessao: sessao, texto: texto, pagina: location.href.slice(0, 300), time: timeDaConversa() || "", propostaEnviada: ler("frtMaxProposta") === "enviada" }),
    }).then(function (r) { return r.json() }).then(function (d) {
      // A reação fica pelo menos 1,5 s na tela (resposta rápida demais "atropela" a cena).
      var falta = 1500 - (Date.now() - inicio)
      return falta > 0 ? new Promise(function (ok) { setTimeout(function () { ok(d) }, falta) }) : d
    }).then(function (d) {
      dig.remove(); tirarAdereco()
      if (!d || !d.ok) { addMsg("max", "Não consegui responder agora. Chama a equipe no WhatsApp que eles te atendem! 😊"); addAcao(); return }
      mostrarResposta(d)
      armarSilencio()
      armarAvaliacao(texto)
    }).catch(function () {
      dig.remove(); tirarAdereco(); addMsg("max", "Sem conexão agora. Tenta de novo ou chama a equipe no WhatsApp."); addAcao()
    }).then(function () { enviando = false; enviar.disabled = false; if (aberto) campo.focus() })
  }

  // Arrastar o MAX para outro canto (não cobre botões da página). Lembra o lugar.
  var arrasto = null, arrastou = false
  function aplicarPosicao(p) {
    if (!p) return
    lancador.style.right = Math.max(0, Math.min(window.innerWidth - 80, p.r)) + "px"
    lancador.style.bottom = Math.max(folga ? folga + 8 : 0, Math.min(window.innerHeight - 80, p.b)) + "px"
  }
  var posSalva = null
  try { posSalva = JSON.parse(ler(EQUIPE ? "frtMaxPosEquipe" : "frtMaxPos") || "null") } catch (e) {}

  // Barras fixas da loja coladas no rodapé (barra "Comprar" no celular, aviso de cookies,
  // botões do carrinho/fechamento): o MAX, o balão e a janela sobem acima delas e nunca
  // cobrem um botão da loja. Recalcula a cada meio segundo e ao rolar/redimensionar.
  function medirFolga() {
    var maior = 0, alt = window.innerHeight, larg = window.innerWidth
    var els = document.body ? document.body.getElementsByTagName("*") : []
    for (var i = 0; i < els.length; i++) {
      var e = els[i]
      if (e === host || host.contains(e)) continue
      var cs = getComputedStyle(e)
      if (cs.position !== "fixed" && cs.position !== "sticky") continue
      if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) === 0) continue
      var r = e.getBoundingClientRect()
      if (r.height < 20 || r.width < 60) continue
      if (alt - r.bottom > 4 || r.top >= alt) continue // só o que está colado no rodapé
      if (r.right < larg - 420) continue // longe do canto direito, onde o MAX fica
      if (r.height > alt * 0.6) continue // tela cheia (janela/modal) já esconde o MAX
      if (alt - r.top > maior) maior = alt - r.top
    }
    return Math.round(maior)
  }
  var folga = 0, folgaAgendada = false
  function atualizarFolga() {
    folgaAgendada = false
    var f = 0
    try { f = medirFolga() } catch (e) {}
    if (f === folga) return
    folga = f
    host.style.setProperty("--folga", f + "px")
    if (posSalva) aplicarPosicao(posSalva)
  }
  function agendarFolga() { if (!folgaAgendada) { folgaAgendada = true; setTimeout(atualizarFolga, 150) } }
  setInterval(atualizarFolga, 500)
  window.addEventListener("scroll", agendarFolga, { passive: true })
  window.addEventListener("resize", agendarFolga)
  aplicarPosicao(posSalva)
  imgMax.draggable = false
  botaoMax.addEventListener("dragstart", function (e) { e.preventDefault() })
  botaoMax.addEventListener("pointerdown", function (e) {
    arrasto = { x: e.clientX, y: e.clientY, r: parseFloat(getComputedStyle(lancador).right) || 0, b: parseFloat(getComputedStyle(lancador).bottom) || 0 }
    arrastou = false
    try { botaoMax.setPointerCapture(e.pointerId) } catch (err) {}
  })
  botaoMax.addEventListener("pointermove", function (e) {
    if (!arrasto) return
    var dx = e.clientX - arrasto.x, dy = e.clientY - arrasto.y
    if (!arrastou && Math.abs(dx) + Math.abs(dy) < 6) return
    arrastou = true
    aplicarPosicao({ r: arrasto.r - dx, b: arrasto.b - dy })
  })
  botaoMax.addEventListener("pointerup", function () {
    if (arrasto && arrastou) { posSalva = { r: parseFloat(lancador.style.right) || 0, b: parseFloat(lancador.style.bottom) || 0 }; guardar(EQUIPE ? "frtMaxPosEquipe" : "frtMaxPos", JSON.stringify(posSalva)) }
    arrasto = null
  })
  botaoMax.addEventListener("click", function (e) { if (arrastou) { e.preventDefault(); arrastou = false; return } abrir() })
  fechar.addEventListener("click", fecharJanela)
  enviar.addEventListener("click", mandar)
  campo.addEventListener("keydown", function (e) {
    clearTimeout(timerSilencio)
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); mandar() }
  })
  campo.addEventListener("blur", armarSilencio)
  campo.addEventListener("input", armarSilencio) // digitando: o "sumiu?" conta a partir da última tecla

  // ─── O MAX reage ao que o visitante faz (sem IA, sem custo) ───────────────
  // No máximo 3 aparições espontâneas por página, com 25 s entre elas, nunca com a conversa aberta.
  var reacoes = 0, ultimaReacao = 0, jaReagiu = {}
  function reagir(chave, texto, figura) {
    if (EQUIPE) return // na equipe, quem aparece sozinho é o MAX das cobranças/brincadeiras
    if (!ligado || aberto || entrada || jaReagiu[chave] || reacoes >= 3 || Date.now() - ultimaReacao < 25000) return
    jaReagiu[chave] = true; reacoes++; ultimaReacao = Date.now()
    pular(); mostrarEntrada(texto, figura, null)
    var esta = entrada
    setTimeout(function () { if (entrada === esta) tirarEntrada() }, 12000) // sai sozinho se ninguém interagir
  }
  // Clicou em comprar / carrinho.
  document.addEventListener("click", function (e) {
    var alvo = e.target && e.target.closest ? e.target.closest("button, a, input[type=submit]") : null
    if (!alvo || host.contains(alvo)) return
    var t = (alvo.textContent || alvo.value || "").toLowerCase()
    if (/comprar|adicionar|carrinho|finalizar/.test(t)) {
      ultimaReacao = 0
      reagir("compra", "Boa escolha! 👏 Se aparecer qualquer dúvida no frete ou no pagamento, me chama que eu te ajudo.", "joinha")
    }
  }, true)
  // Rolou a página até embaixo: está procurando algo.
  window.addEventListener("scroll", function () {
    var fim = (window.scrollY + window.innerHeight) / Math.max(document.body.scrollHeight, 1)
    if (fim > 0.85 && !conversou) reagir("rolou", "Procurando algo específico? 🔎 Me fala que eu acho pra você rapidinho!", "pensamento")
  }, { passive: true })
  // Parado na página sem mexer: o MAX dá um sinal de vida.
  var timerParado = null
  function armarParado() {
    clearTimeout(timerParado)
    timerParado = setTimeout(function () {
      var p = produtoDaPagina()
      reagir("parado", p ? "Tô aqui, viu? 😉 Quer que eu compare o modelo " + p + " com outros pra você?" : "Tô aqui, viu? 😉 Se quiser, te ajudo a comparar os modelos.", "apontarAbaixo")
    }, 60000)
  }
  ;["mousemove", "keydown", "touchstart"].forEach(function (ev) { document.addEventListener(ev, armarParado, { passive: true }) })

  // Saindo do site (mouse indo para fechar a aba, no computador).
  document.addEventListener("mouseout", function (e) {
    if (EQUIPE || !ligado || saidaUsada || e.relatedTarget || e.clientY > 8) return
    saidaUsada = true
    // Saindo de vez: o MAX pede o contato para os "amigos vendedores" mandarem um preço especial.
    // Uma vez por visitante, e nunca para quem já deixou o contato.
    if (ler("frtMaxProposta") !== "enviada" && ler("frtMaxSaidaPedido") !== "1") {
      guardar("frtMaxSaidaPedido", "1"); clearTimeout(timerSilencio)
      var convite = equipeOnline
        ? "Já vai? 😢 Deixa seu e-mail ou WhatsApp comigo que eu peço pros meus amigos vendedores te mandarem um preço super especial ainda hoje! 💌"
        : "Já vai? 😢 Deixa seu e-mail ou WhatsApp comigo: quando meus amigos vendedores voltarem, eu peço pra eles te mandarem um preço super especial! 💌"
      if (aberto) { addFig("desculpas"); addMsg("max", convite); addFormProposta(true) }
      else mostrarEntrada(convite, "desculpas", ["Deixar meu contato 💌", "Agora não"], "", function () { addFormProposta(true) })
      return
    }
    if (conversou) { clearTimeout(timerSilencio); cutucar("saida"); return }
    if (!aberto) {
      var p = produtoDaPagina()
      mostrarEntrada(p ? "Ei, já vai? 😢 Antes me deixa te dar umas dicas sobre o " + p + " que fazem diferença!" : "Ei, já vai? 😢 Antes me conta o que você procura, que eu te ajudo a escolher rapidinho!", "desculpas", ["Bora!", "Agora não"])
    }
  })

  // ─── MAX puxando a equipe pelo nome (incentivo, papo, "acorda!") ─────────
  // Só brincadeira de colega: nada é registrado nem enviado a ninguém. No máximo
  // uma aparição a cada ~20-25 min (vale entre páginas), nunca digitando, com
  // janela aberta ou com o mascote silenciado/desligado.
  var nomeEquipe = "", ultimoMovimento = Date.now(), timerCena = null
  var grupoEquipe = "vendas"
  // Incentivo conforme o trabalho de cada um (setor do cadastro). Meta de vendas só para quem vende.
  var INCENTIVO = {
    vendas: [
      "Ô {nome}! Bora bater essa meta hoje? Eu tô contigo! 💪",
      "{nome}, você tá mandando bem demais hoje! Continua assim 😄",
      "{nome}, me ajuda a bater a minha meta também? A gente forma uma dupla imbatível 🙏",
      "Psiu, {nome}! Um cliente que sumiu pode estar só esperando um 'oi'. Que tal retomar um hoje? 😉",
      "{nome}, cliente bem atendido volta e indica. Bora caprichar no próximo? ✨",
    ],
    assistencia: [
      "{nome}, cada máquina que volta a funcionar é um cliente aliviado. Você é a heroína do caixa parado! 🦸",
      "Ô {nome}! Paciência de ouro com o cliente aflito — é isso que faz a FRT ser lembrada 💙",
      "{nome}, travou em algum passo da assistência? Me chama que eu procuro no manual com você 🔧",
      "{nome}, obrigado por cuidar tão bem dos equipamentos dos clientes. Sem você, nada conta! 😄",
      "Psiu, {nome}! Alguma ordem de serviço esperando retorno? Um 'oi, já estamos vendo' acalma o cliente 😉",
    ],
    financeiro: [
      "{nome}, organização impecável! Com você as contas fecham certinho 📊",
      "Ô {nome}! Um 'por favor' e um 'obrigado' na cobrança fazem milagre. Você manda bem nisso 💙",
      "{nome}, precisa de uma mensagem cordial pra um cliente? Me chama que eu escrevo com você ✍️",
    ],
    expedicao: [
      "{nome}, pedido bem embalado é cliente feliz abrindo a caixa! 📦✨",
      "Ô {nome}! Cada pacote que sai certinho é uma venda que vira elogio. Bora! 🚚",
      "{nome}, você é quem faz a FRT chegar no Brasil inteiro. Respeito! 😄",
    ],
    gestao: [
      "{nome}, o time tá rodando bonito hoje! Obrigado por segurar o leme ⚓",
      "Ô {nome}! Precisa de um resumo, uma mensagem ou uma ideia? Tô aqui 😉",
    ],
  }
  // Ânimo e autoestima (frases neutras: não presumimos o gênero de ninguém pelo nome).
  var ANIMO = {
    vendas: [
      "Oi {nome}, tá difícil as vendas hoje? Não desanima, eu tô aqui com você ❤️ Desabafa comigo que eu te ajudo agora!",
      "Sabia, {nome}? Você é fera em vendas. Dia ruim não apaga o seu talento 💪❤️",
      "{nome}, acredita mais em você! Cada 'não' te deixa mais perto do próximo 'sim' ✨",
      "Ô {nome}, venda é maratona, não corrida. Respira, que a próxima é sua! ❤️",
    ],
    todos: [
      "{nome}, você é uma das peças mais importantes deste time. Nunca esquece disso ❤️",
      "Oi {nome}! Dia puxado? Desabafa comigo, que eu tô aqui pra te ouvir 💙",
      "{nome}, passei só pra dizer: você faz a FRT ser melhor todo dia ✨❤️",
      "{nome}, se ninguém te disse hoje: obrigado pelo seu esforço. Eu reparo! 😊❤️",
    ],
  }
  var FALAS_EQUIPE = {
    papo: [
      "{nome}, já tomou água hoje? Robô não bebe, mas eu cuido de você 💧",
      "{nome}, alonga esse pescoço aí rapidinho! Eu espero 🙆",
      "Ô {nome}, conta pra mim: qual foi a melhor parte do seu dia até agora? 🏆",
      "{nome}, se travar em alguma dúvida de produto, é só me chamar. Sei tudinho dos equipamentos 😎",
    ],
    acordar: [
      "Ei {nome}, acorda! 😴➡️😃 Tô aqui, bora pra próxima?",
      "{nome}?? Alôôô! Tudo bem por aí? Tô sentindo falta de você 😄",
      "Toc toc, {nome}! Café? ☕ Eu seguro as pontas enquanto você pega.",
    ],
  }
  // Há uma janela/modal VISÍVEL na página? (escondidas no DOM não contam)
  function janelaNaTela(sel) {
    var els = document.querySelectorAll(sel)
    for (var i = 0; i < els.length; i++) if (els[i].getClientRects().length && getComputedStyle(els[i]).visibility !== "hidden") return true
    return false
  }
  function coracoesNaEntrada() {
    var alvo = entrada; if (!alvo) return
    for (var i = 0; i < 7; i++) {
      (function (n) {
        setTimeout(function () {
          if (!alvo.isConnected) return
          var c = el("span", "coracao", ["❤️", "💙", "💚", "💖"][n % 4])
          c.style.right = (40 + Math.random() * 140) + "px"; c.style.bottom = "180px"
          alvo.appendChild(c); setTimeout(function () { c.remove() }, 1900)
        }, n * 160)
      })(i)
    }
  }
  function sortear(lista) { return lista[Math.floor(Math.random() * lista.length)] }
  function podeCenaEquipe() {
    var prefs = {}
    try { prefs = JSON.parse(localStorage.getItem("mascote_prefs") || "{}") } catch (e) {}
    if (prefs.desligado === true || Number(prefs.silenciarAte || 0) > Date.now()) return false
    if (document.hidden || aberto || entrada || janelaNaTela("[data-mascote], [role=dialog], [role=alertdialog], [aria-modal=true]")) return false
    var ativo = document.activeElement
    if (ativo && (ativo.tagName === "TEXTAREA" || ativo.tagName === "INPUT" || ativo.isContentEditable)) return false
    // Modo calmo: companhia frequente (a cada ~15 min), sempre suave — surge devagar, pequeno, sem som nem pulo.
    return Date.now() - Number(ler("frtMaxEquipeUltima") || 0) > (calmoEquipe ? 15 : 20) * 60000
  }
  function agendarCenaEquipe(ms) {
    clearTimeout(timerCena)
    timerCena = setTimeout(function () {
      if (podeCenaEquipe() && nomeEquipe) {
        var parado = Date.now() - ultimoMovimento > 8 * 60000
        var sorte = Math.random()
        // Modo calmo: só carinho e reconhecimento (sem convite de respirar: ninguém se sente "escolhido").
        // O convite de respirar é para TODOS, de vez em quando, junto das pausas (água, alongar).
        var tipo = calmoEquipe ? "calmo"
          : parado ? "acordar" : sorte < 0.33 ? "animo" : sorte < 0.70 ? "incentivo" : sorte < 0.85 ? "papo" : "respirar"
        var lista = tipo === "incentivo" ? (INCENTIVO[grupoEquipe] || INCENTIVO.vendas)
          : tipo === "animo" ? ANIMO.todos.concat(grupoEquipe === "vendas" ? ANIMO.vendas : [])
          : FALAS_EQUIPE[tipo]
        var fig = tipo === "acordar" ? "saudacao" : tipo === "papo" || tipo === "animo" ? "agradecimento"
          : grupoEquipe === "vendas" ? (Math.random() < 0.5 ? "ajudaComMeta" : "joinha")
          : grupoEquipe === "assistencia" ? (Math.random() < 0.5 ? "atendimentoTecnico" : "agradecimento") : "joinha"
        guardar("frtMaxEquipeUltima", String(Date.now()))
        pular()
        if (tipo === "respirar" || tipo === "calmo") {
          var calma = tipo === "respirar"
            ? ["Pausa de 1 minutinho, {nome}? Respira comigo que o resto do dia rende mais 🌿", "{nome}, bora dar uma respirada rápida? Eu guio, é rapidinho 🌿", "Time inteiro tá na correria, {nome}! Que tal 1 minuto pra respirar comigo? 🌿"]
            : ["{nome}, tô aqui do seu lado, viu? Qualquer coisa é só me chamar 💙", "Oi {nome}! Só passei pra dizer que nessa correria você não tá só: o time tá junto 💙", "{nome}, cada tarefa que você termina conta. Bom trabalho 🌿", "{nome}, que tal um golinho de água? Eu espero aqui 💧", "{nome}, passando só pra te desejar um dia leve 💙", "Você tá indo bem, {nome}. Um passo de cada vez 🌿", "{nome}, obrigado pelo seu cuidado com o trabalho. Faz diferença 💙", "{nome}, você é uma das peças mais importantes deste time 💙", "{nome}, se ninguém te disse hoje: obrigado pelo seu esforço. Eu reparo 😊"]
          mostrarEntrada(sortear(calma).replace(/\{nome\}/g, nomeEquipe), "agradecimento", [tipo === "respirar" ? "Respirar com o MAX 🌿" : "Conversar 💙", "Agora não"])
          if (tipo === "respirar") {
            var simResp = entrada && entrada.querySelector(".sim")
            if (simResp) simResp.addEventListener("click", function () { setTimeout(respirar, 400) })
          }
        } else if (tipo === "animo") {
          mostrarEntrada(sortear(lista).replace(/\{nome\}/g, nomeEquipe), fig, ["Desabafar com o MAX ❤️", "Agora não"],
            "Tô aqui pra te ouvir, " + nomeEquipe + " 💙 Como tá sendo o seu dia? Pode falar à vontade, fica só entre a gente.")
          coracoesNaEntrada()
        } else {
          mostrarEntrada(sortear(lista).replace(/\{nome\}/g, nomeEquipe), fig, [tipo === "acordar" ? "Tô aqui! 😄" : "Bora!", "Agora não"])
        }
        var esta = entrada
        setTimeout(function () { if (entrada === esta) tirarEntrada() }, calmoEquipe ? 30000 : 20000)
      }
      agendarCenaEquipe(calmoEquipe ? (15 + Math.random() * 5) * 60000 : (20 + Math.random() * 5) * 60000)
    }, ms)
  }

  // Modo equipe: sem botão de WhatsApp, sem convite de venda; some quando o MAX das
  // cobranças/brincadeiras está em cena ou quando a pessoa desligou o mascote.
  function prepararEquipe(d) {
    saudacaoEquipe = (d && d.saudacao) || ""
    vozSaudacaoEquipe = (d && d.vozSaudacao) || null
    botaoWa.style.display = "none"; acoes.style.display = "none"
    calmoEquipe = !!(d && d.calmo)
    // Modo calmo: nada de som de repente (voz começa desligada; ela liga no 🔊 se quiser) e
    // os outros avisos do sistema (cobrança do MAX antigo, aviso de retorno) ficam suaves.
    guardar("frtMaxCalmo", calmoEquipe ? "1" : "0")
    if (calmoEquipe && ler("frtMaxSom") === null) { vozLigada = false; pintarSom() }
    var btResp = el("a", "equipe", "🌿 Respirar com o MAX (1 minutinho)"); btResp.href = "#"; btResp.style.color = "#047857"
    btResp.addEventListener("click", function (e) { e.preventDefault(); respirar() })
    rodape.insertBefore(btResp, aviso)
    aviso.textContent = "Só você vê esta conversa. O MAX usa inteligência artificial: confira antes de passar ao cliente."
    tit.lastChild.textContent = "Seu parceiro na FRT · online"
    if (!ler("frtMaxPosEquipe")) { lancador.style.bottom = "84px"; lancador.style.right = "6px" }
    botaoMax.style.width = "96px"; botaoMax.style.height = "96px"
    nomeEquipe = (d && d.nome) || ""
    grupoEquipe = (d && d.grupo) || "vendas"
    agendarCenaEquipe((d && d.calmo ? 2 : 3) * 60000)
    ;["mousemove", "keydown", "touchstart"].forEach(function (ev) { document.addEventListener(ev, function () { ultimoMovimento = Date.now() }, { passive: true }) })
    setInterval(function () {
      var prefs = {}
      try { prefs = JSON.parse(localStorage.getItem("mascote_prefs") || "{}") } catch (e) {}
      var esconder = prefs.desligado === true || janelaNaTela("[data-mascote], [role=dialog], [role=alertdialog], [aria-modal=true]")
      if (!aberto && !entrada) lancador.style.display = esconder ? "none" : "flex"
    }, 1000)
  }

  function montar() {
    document.body.appendChild(host)
    // Pergunta ao servidor se o MAX está ligado. Desligado: fica só o botão do WhatsApp.
    var info = null
    fetch(API + "?sessao=" + encodeURIComponent(sessao)).then(function (r) { return r.json() }).then(function (d) {
      info = d
      if (d && d.whatsapp) { whats = d.whatsapp; atualizarLinks() }
      ligado = !!(d && d.ligado)
      vozServidor = !!(d && d.voz)
      if (d && typeof d.equipeOnline === "boolean") equipeOnline = d.equipeOnline
      if (vozServidor) som.style.display = "block"
      if (d && d.conversa && d.conversa.some(function (t) { return t.de === "visitante" })) conversou = true
    }).catch(function () { ligado = false }).then(function () {
      if (!ligado) return
      botaoMax.style.display = "block"
      if (EQUIPE) { prepararEquipe(info); return }
      // Página da apresentação (/max-atendimento): o MAX só é carregado quando o visitante
      // pede para conversar, e já abre com a janela aberta.
      if (script && script.getAttribute("data-abrir") === "1") { guardar("frtMaxEntrada", hoje()); abrir() }
      armarParado()
      setInterval(function () { if (!aberto) { pose = (pose + 1) % POSES.length; trocarPose(POSES[pose]); pular() } }, 15000)
      // O MAX entra na tela: uma vez por dia, depois de alguns segundos na página.
      if (ler("frtMaxEntrada") !== hoje()) {
        setTimeout(function () {
          if (aberto || entrada) return
          guardar("frtMaxEntrada", hoje())
          var p = produtoDaPagina()
          mostrarEntrada(conversou
            ? "Voltei! 😄 Quer continuar de onde paramos?"
            : p ? "Opa! Vi que você tá de olho no modelo " + p + ". Quer que eu te mostre por que ele vale a pena? 😉" : "Opa! Eu sou o MAX, da FRT 👋 Posso te ajudar a escolher o equipamento certo?",
            "saudacao", ["Quero ajuda!", "Agora não"])
        }, ENTRADA_MS)
      }
    })
  }
  if (document.body) montar(); else document.addEventListener("DOMContentLoaded", montar)
})()
