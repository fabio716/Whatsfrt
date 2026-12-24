/* GERADO por scripts/gerar_widget.py a partir de widget/chat.fonte.js (edite a fonte, nao este arquivo). */
/*!
 * MAX \u2014 o vendedor da FRT no site da loja.
 * Instala\u00e7\u00e3o (uma linha, antes do </body>):
 *   <script src="https://frtwhats.com/widget/chat.js" async></script>
 * Tudo roda no servidor do FRTWhats; nada \u00e9 instalado no servidor da loja.
 *
 * FONTE LEG\u00cdVEL. Depois de editar, gere o arquivo publicado com:
 *   python3 scripts/gerar_widget.py
 * (public/widget/chat.js sai s\u00f3 com ASCII: funciona em qualquer site, seja qual for a codifica\u00e7\u00e3o.)
 */
(function () {
  "use strict"
  if (window.__frtMaxCarregado) return
  window.__frtMaxCarregado = true

  var script = document.currentScript || document.querySelector('script[src*="/widget/chat.js"]')
  var SERVIDOR = script ? new URL(script.src).origin : "https://frtwhats.com"
  var API = SERVIDOR + "/api/site/chat"
  // Modo equipe: o mesmo MAX dentro do FRTWhats, para os funcion\u00e1rios (sem venda, sem WhatsApp).
  var EQUIPE = !!(script && (script.getAttribute("data-modo") === "equipe" || /[?&]modo=equipe\b/.test(script.src)))
  if (EQUIPE) API = SERVIDOR + "/api/max/equipe"
  var saudacaoEquipe = "", vozSaudacaoEquipe = null, calmoEquipe = false
  var COR = "#0b5cad"
  var VERDE = "#25D366"
  var SILENCIO_MS = 40000 // visitante parado depois da resposta do MAX \u2192 o MAX puxa a conversa
  var ENTRADA_MS = 10000 // tempo na p\u00e1gina at\u00e9 o MAX entrar na tela
  var FIG = {
    saudacao: "01-aceno", agradecimento: "02-coracao", joinha: "04-joinha-piscando",
    ajudaComMeta: "05-ajuda-com-a-meta", apontarAbaixo: "06-apontando-para-baixo", pensamento: "07-pensando",
    atendimentoTecnico: "08-assistencia-tecnica", desculpas: "09-desculpas",
    natal: "11-natal", anoNovo: "12-ano-novo",
  }
  var SAUDACAO = "Opa! Eu sou o MAX, da FRT \ud83d\udc4b\nMe conta: o que voc\u00ea est\u00e1 procurando hoje?"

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
  var conversou = false // o visitante j\u00e1 mandou mensagem (vale tamb\u00e9m para conversa de outra p\u00e1gina)
  var timerSilencio = null
  var saidaUsada = false
  var naoLidas = 0
  var vozServidor = false // o servidor tem voz configurada
  var vozLigada = ler("frtMaxSom") !== "0" // o visitante pode silenciar (\ud83d\udd07)
  var audio = null

  // Nome do produto da p\u00e1gina (para o MAX puxar assunto com contexto).
  // Nome do produto S\u00d3 em p\u00e1gina de produto. P\u00e1gina inicial, categoria, busca etc. \u2192 "".
  function produtoDaPagina() {
    var nome = ""
    var scripts = document.querySelectorAll('script[type="application/ld+json"]')
    for (var i = 0; i < scripts.length && !nome; i++) {
      try {
        var j = JSON.parse(scripts[i].textContent || "null"), lista = [].concat(j && j["@graph"] ? j["@graph"] : j)
        for (var k = 0; k < lista.length; k++) if (lista[k] && /Product/.test([].concat(lista[k]["@type"]).join(" "))) { nome = lista[k].name || ""; break }
      } catch (e) { /* JSON-LD inv\u00e1lido: ignora */ }
    }
    if (!nome) {
      var og = document.querySelector('meta[property="og:type"]')
      var ehProduto = (og && /product/i.test(og.content || "")) || !!document.querySelector('[itemtype*="schema.org/Product"]') || /\/produtos?\//i.test(location.pathname)
      var h = document.querySelector("h1")
      if (ehProduto && h) nome = h.textContent || ""
    }
    nome = String(nome).replace(/\s+/g, " ").trim()
    if (location.pathname === "/" || /frt\s*automa|comercial e banc/i.test(nome)) return ""
    // Nome curto: o c\u00f3digo do modelo ("S8000", "HT-880 MIX"); sem c\u00f3digo, o come\u00e7o do nome.
    var modelo = /\b([A-Z]{1,4}-?\d{2,5}[A-Z]{0,3}(?:\s+MIX)?)\b/.exec(nome)
    if (modelo) return modelo[1]
    nome = nome.split(/\s+(?:com|FRT|-|\u2013)\s+/)[0]
    return nome.length >= 4 && nome.length <= 60 ? nome : ""
  }

  // \u2500\u2500\u2500 Estrutura \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
  var host = document.createElement("div")
  host.id = "frt-max-chat"
  host.style.cssText = "position:fixed;z-index:2147483000;right:0;bottom:0;width:0;height:0"
  var raiz = host.attachShadow ? host.attachShadow({ mode: "open" }) : host

  var css = "" +
    "*{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif}" +
    ".lancador{position:fixed;right:18px;bottom:calc(18px + var(--folga,0px));display:flex;flex-direction:column;align-items:flex-end;gap:10px}" +
    // O MAX de corpo inteiro, em p\u00e9 no canto da tela (n\u00e3o uma bolinha).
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
    // O MAX "entrando na tela": corpo inteiro com bal\u00e3o de fala.
    // Na entrada, o pr\u00f3prio MAX do canto cresce e fala (o do canto some enquanto isso).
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
    // Dois bot\u00f5es grandes e claros no rodap\u00e9 do site: falar com a equipe / receber proposta.
    ".acoes{display:flex;gap:8px;margin-top:8px}" +
    // Avalia\u00e7\u00e3o do MAX (fim da conversa): opcional, uma vez por conversa, sem dado pessoal.
    ".aval{align-self:stretch;background:#fff;border:1px solid #e4e7ec;border-radius:14px;padding:12px;text-align:center;font-size:14px;color:#1f2937}" +
    ".aval p{margin:0 0 9px;font-weight:600}" +
    ".aval .bts{display:flex;gap:6px;justify-content:center;flex-wrap:wrap}" +
    ".aval button{border:1px solid #d6dbe3;background:#fff;border-radius:999px;padding:7px 11px;font-size:13.5px;cursor:pointer;color:#1f2937}" +
    ".aval button:hover{border-color:#2563eb;color:#2563eb}" +
    ".aval small{display:block;margin-top:8px;color:#6b7280;font-size:11.5px}" +
    ".bt{flex:1;display:flex;align-items:center;justify-content:center;gap:6px;border-radius:12px;padding:10px 8px;font-size:13.5px;font-weight:700;text-decoration:none;cursor:pointer;line-height:1.2;text-align:center}" +
    ".bt.zap{background:" + VERDE + ";color:#fff}.bt.zap svg{width:18px;height:18px;fill:#fff;flex-shrink:0}" +
    ".bt.prop{background:#fff;color:" + COR + ";border:2px solid " + COR + "}" +
    // Palco: com a conversa aberta, o MAX fica EM P\u00c9 ao lado da janela (corpo inteiro),
    // respirando, pensando enquanto responde e balan\u00e7ando enquanto fala.
    ".palco{position:fixed;right:404px;bottom:calc(16px + var(--folga,0px));width:240px;height:240px;pointer-events:none;animation:entra .7s cubic-bezier(.2,1.4,.4,1)}" +
    ".boneco{position:relative;width:100%;height:100%;animation:respira 3s ease-in-out infinite;transform-origin:50% 100%}" +
    ".palco img{width:100%;height:100%;object-fit:contain;filter:drop-shadow(0 12px 18px rgba(0,0,0,.3))}" +
    ".vestida{position:absolute;pointer-events:none;filter:drop-shadow(0 1px 1px #0003)}" +
    ".boneco.mini{width:84px;height:84px;flex:none;animation:none}.boneco.mini img{width:100%;height:100%;object-fit:contain}" +
    "@keyframes respira{0%,100%{transform:scale(1)}50%{transform:scale(1.025) translateY(-2px)}}" +
    ".palco.falando img{animation:falaCorpo .32s ease-in-out infinite alternate}" +
    "@keyframes falaCorpo{from{transform:rotate(-2.5deg) scale(1)}to{transform:rotate(2.5deg) scale(1.05) translateY(-4px)}}" +
    ".palco .coracao{bottom:150px}" +
    // Acess\u00f3rios das rea\u00e7\u00f5es (ao lado do MAX no palco).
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

  // Lan\u00e7ador: MAX + bot\u00e3o do WhatsApp.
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

  // O MAX entrando na tela (corpo + bal\u00e3o). Criado sob demanda.
  var entrada = null
  function tirarEntrada() { if (entrada) { entrada.remove(); entrada = null; if (!aberto) lancador.style.display = "flex" } }
  var falaAoAbrir = "", acaoAoAbrir = null, equipeOnline = true
  function mostrarEntrada(texto, figura, botoes, aoAbrirDiz, aoAbrirFaz) {
    if (aberto) return
    tirarEntrada()
    entrada = el("div", calmoEquipe ? "entrada suave" : "entrada")
    var fala = el("div", "fala"); fala.style.position = "relative"
    comLinks(fala, texto)
    var x = el("button", "x", "\u00d7"); x.setAttribute("aria-label", "Fechar"); x.addEventListener("click", tirarEntrada)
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
  var tit = el("div"); tit.appendChild(el("div", "nome", "MAX")); tit.appendChild(el("div", "sub", "Atendimento FRT \u00b7 online agora"))
  var fechar = el("button", "fechar", "\u00d7"); fechar.setAttribute("aria-label", "Fechar")
  var som = el("button", "som"); som.setAttribute("aria-label", "Ligar ou desligar a voz do MAX")
  function pintarSom() { som.textContent = vozLigada ? "\ud83d\udd0a" : "\ud83d\udd07"; som.title = vozLigada ? "Silenciar o MAX" : "Ouvir o MAX" }
  pintarSom()
  som.addEventListener("click", function () { vozLigada = !vozLigada; guardar("frtMaxSom", vozLigada ? "1" : "0"); pintarSom(); if (!vozLigada) pararFala() })
  topo.appendChild(av); topo.appendChild(tit); topo.appendChild(som); topo.appendChild(fechar)
  var msgs = el("div", "msgs")
  var rodape = el("div", "rodape")
  var linha = el("div", "linha")
  var campo = el("textarea"); campo.placeholder = "Digite sua mensagem..."; campo.maxLength = 500; campo.rows = 1
  var enviar = el("button", null, "\u27a4"); enviar.setAttribute("aria-label", "Enviar")
  linha.appendChild(campo); linha.appendChild(enviar)
  var equipe = el("a", "bt zap"); equipe.innerHTML = ICONE_WA; equipe.appendChild(document.createTextNode("Falar com a equipe"))
  equipe.target = "_blank"; equipe.rel = "noopener"; equipe.href = linkWhats("")
  var linkProposta = el("a", "bt prop", "\ud83d\udcdd Quero uma proposta")
  linkProposta.href = "#"
  linkProposta.addEventListener("click", function (e) { e.preventDefault(); addFormProposta() })
  var aviso = el("div", "aviso")
  aviso.appendChild(document.createTextNode("O MAX usa intelig\u00eancia artificial. N\u00e3o envie cart\u00e3o, senha ou CPF. "))
  var priv = el("a", null, "Privacidade"); priv.href = SERVIDOR + "/privacidade"; priv.target = "_blank"; priv.rel = "noopener"
  aviso.appendChild(priv)
  var acoes = el("div", "acoes"); acoes.appendChild(equipe); acoes.appendChild(linkProposta)
  rodape.appendChild(linha); rodape.appendChild(acoes); rodape.appendChild(aviso)
  janela.appendChild(topo); janela.appendChild(msgs); janela.appendChild(rodape)

  var palco = el("div", "palco"); palco.style.display = "none"
  var boneco = el("div", "boneco"), palcoImg = el("img"); palcoImg.alt = ""; boneco.appendChild(palcoImg); palco.appendChild(boneco)
  raiz.appendChild(lancador); raiz.appendChild(palco); raiz.appendChild(janela)
  // Com tela larga o MAX fica no palco; no celular (janela em tela cheia) as express\u00f5es v\u00e3o na conversa.
  function temPalco() { return window.innerWidth > 900 }
  function poseNoPalco(nome) { poseAtual = nome; if (camisaPalco) encaixar(camisaPalco, nome); palcoImg.src = SERVIDOR + "/max/animated/" + nome + ".webp"; avImg.src = SERVIDOR + "/max/animated/" + nome + ".webp" }

  // Voz: s\u00f3 com a janela aberta (o visitante j\u00e1 clicou, ent\u00e3o o navegador deixa tocar).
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
  // \u2500\u2500 Torcida: o cliente conta o time e o MAX "veste a camisa" (s\u00f3 cores, sem escudo).
  // Time que n\u00e3o est\u00e1 na lista \u2192 camiseta "I \u2764\ufe0f <time>".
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
  // Sigla do emblema (gen\u00e9rico \u2014 escudo oficial \u00e9 marca do clube): "COR", "FLA", "SP", "AM".
  function siglaDoTime(nome) {
    var ps = String(nome).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().split(/\s+/).filter(function (w) { return w && !/^(DE|DA|DO|DOS|E|FC|EC|SC|CR|CLUBE|ESPORTE)$/.test(w) })
    if (!ps.length) return "?"
    return ps.length > 1 ? (ps[0][0] + ps[1][0]) : ps[0].slice(0, 3)
  }
  // Camisa VESTIDA no MAX: desenho 100\u00d770 que cobre o tronco (as mangas pegam os ombros).
  // O nome do time s\u00f3 entra como texto (textContent), nunca como HTML.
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
  // Posi\u00e7\u00e3o do tronco em cada pose (medida nas imagens 512\u00d7512): [esquerda, topo, largura, altura] em %.
  var TRONCO = { "03-comemoracao": [35, 46.5, 30, 20], "12-ano-novo": [35, 46.5, 30, 20], "04-joinha-piscando": [32, 47.5, 36, 24.5], "05-ajuda-com-a-meta": [32, 47.5, 36, 24.5] }
  function encaixar(w, pose) { var t = TRONCO[pose] || [33, 47.5, 34, 23]; w.style.left = t[0] + "%"; w.style.top = t[1] + "%"; w.style.width = t[2] + "%"; w.style.height = t[3] + "%" }
  // A camisa \u00e9 S\u00d3 desta conversa: fica no sessionStorage (some ao fechar a aba), presa ao id da
  // sess\u00e3o e vale no m\u00e1ximo 2 h. Outro cliente no mesmo computador nunca v\u00ea o time do anterior.
  try { localStorage.removeItem("frtMaxTime") } catch (e) {} // limpa a vers\u00e3o antiga (guardava para sempre)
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
    c.appendChild(el("span", null, corDoTime(time) ? "Vesti a camisa do " + time + "! \u26bd\u2764\ufe0f" : "Olha eu de camiseta nova! \ud83d\ude04"))
    msgs.appendChild(c); rolar(); coracoes(); vestirNoPalco()
  }
  vestirNoPalco() // trocou de p\u00e1gina na mesma aba: o MAX do canto j\u00e1 aparece com a camisa

  function addFig(id) {
    if (!FIG[id]) return
    if (aberto && temPalco()) { poseNoPalco(FIG[id]); return } // no computador a express\u00e3o aparece no MAX em p\u00e9
    var i = el("img", "fig"); i.alt = ""; i.src = SERVIDOR + "/max/animated/" + FIG[id] + ".webp"; msgs.appendChild(i); rolar()
  }
  function coracoes() {
    for (var i = 0; i < 9; i++) {
      (function (n) {
        setTimeout(function () {
          var c = el("span", "coracao", ["\u2764\ufe0f", "\ud83d\udc99", "\ud83d\udc9a", "\u2728"][n % 4])
          c.style.left = (10 + Math.random() * 75) + "%"
          ;(aberto && temPalco() ? palco : msgs).appendChild(c); setTimeout(function () { c.remove() }, 1900)
        }, n * 120)
      })(i)
    }
  }
  function addCupom(codigo) {
    var c = el("div", "cupom")
    c.appendChild(el("span", null, "\ud83c\udf9f\ufe0f"))
    c.appendChild(el("span", "cod", codigo))
    var b = el("button", null, "Copiar cupom")
    b.addEventListener("click", function () {
      var feito = function () { b.textContent = "Copiado! \u2713" }
      if (navigator.clipboard) navigator.clipboard.writeText(codigo).then(feito, feito); else feito()
    })
    c.appendChild(b); msgs.appendChild(c); rolar(); coracoes()
  }
  function addAcao() {
    var a = el("a", "acao"); a.innerHTML = ICONE_WA; a.appendChild(document.createTextNode(" Falar com a equipe no WhatsApp"))
    a.href = linkWhats(resumo); a.target = "_blank"; a.rel = "noopener"; msgs.appendChild(a); rolar()
  }
  // \u2500\u2500\u2500 Proposta especial: formul\u00e1rio OPCIONAL, com consentimento (LGPD) \u2500\u2500\u2500\u2500\u2500
  // Nada \u00e9 pedido na conversa: s\u00f3 aqui, se o visitante quiser. "N\u00e3o, obrigado" sempre dispon\u00edvel.
  function addFormProposta(saida) {
    if (EQUIPE || ler("frtMaxProposta") === "enviada" || msgs.querySelector(".form")) return
    var f = el("div", "form")
    f.appendChild(el("b", null, saida ? "\ud83d\udc8c Pre\u00e7o super especial pra voc\u00ea" : "\ud83d\udcdd Proposta especial pra voc\u00ea"))
    f.appendChild(el("span", null, saida ? "Deixa seu e-mail ou WhatsApp que eu pe\u00e7o pros meus amigos vendedores te mandarem. \u00c9 opcional!" : "Deixe seu contato e a equipe da FRT prepara uma proposta caprichada. \u00c9 opcional!"))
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
    var bts = el("div", "bts"); var ok = el("button", "ok", saida ? "Quero o pre\u00e7o especial \ud83d\udc8c" : "Quero a proposta"); var nao = el("button", "nao", "N\u00e3o, obrigado")
    ok.disabled = true
    ck.addEventListener("change", function () { ok.disabled = !ck.checked })
    bts.appendChild(nao); bts.appendChild(ok); f.appendChild(bts)
    nao.addEventListener("click", function () { f.remove(); addMsg("max", "Tranquilo! \ud83d\ude0a Sigo por aqui com voc\u00ea. No que mais posso ajudar?") })
    ok.addEventListener("click", function () {
      erro.textContent = ""
      if (nome.value.trim().length < 2) { erro.textContent = "Informe seu nome."; return }
      var temFone = fone.value.replace(/\D/g, "").length >= 10, temEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.value.trim())
      if (!(temFone || temEmail)) { erro.textContent = "Informe um e-mail ou um WhatsApp com DDD."; return }
      ok.disabled = true; ok.textContent = "Enviando\u2026"
      fetch(SERVIDOR + "/api/site/lead", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome: nome.value, telefone: temFone ? fone.value : "", email: email.value, empresa: empresa.value, resumo: resumo, consentimento: ck.checked, soEmail: !temFone }),
      }).then(function (r) { return r.json() }).then(function (d) {
        if (!d || !d.ok) { erro.textContent = (d && d.erro) || "N\u00e3o consegui enviar agora."; ok.disabled = false; ok.textContent = saida ? "Quero o pre\u00e7o especial \ud83d\udc8c" : "Quero a proposta"; return }
        guardar("frtMaxProposta", "enviada")
        f.remove()
        addFig("agradecimento")
        addMsg("max", "Prontinho, " + nome.value.trim().split(/\s+/)[0] + "! \ud83c\udf89 " + (saida ? (equipeOnline ? "J\u00e1 passei pros meus amigos vendedores: eles te mandam o pre\u00e7o especial ainda hoje." : "Assim que meus amigos vendedores voltarem, eles te mandam o pre\u00e7o especial.") : "J\u00e1 passei tudo pra equipe: eles v\u00e3o preparar sua proposta especial e te chamar em breve.") + " Obrigado pela confian\u00e7a!")
        coracoes()
      }).catch(function () { erro.textContent = "Sem conex\u00e3o. Tente de novo."; ok.disabled = false; ok.textContent = saida ? "Quero o pre\u00e7o especial \ud83d\udc8c" : "Quero a proposta" })
    })
    msgs.appendChild(f); rolar()
  }

  // \u2500\u2500\u2500 Respirar com o MAX (equipe): 4 ciclos de inspira 4 s, segura 4 s, solta 4 s \u2500\u2500
  var respirando = null
  function respirar() {
    if (respirando) return
    if (!aberto) abrir()
    var card = el("div", "respira"), bola = el("div", "bola"), txt = el("div", "txt", "Vamos juntos \ud83c\udf3f"), sub = el("div", "sub", "Ombros soltos, olhos podem fechar.")
    var parar = el("button", null, "Parar")
    card.appendChild(bola); card.appendChild(txt); card.appendChild(sub); card.appendChild(parar)
    msgs.appendChild(card); rolar()
    var passos = [["Inspira pelo nariz\u2026", 1], ["Segura\u2026", 1], ["Solta devagar pela boca\u2026", .6]], i = 0, ciclos = 0
    function fim(texto) { clearInterval(respirando); respirando = null; card.remove(); addFig("agradecimento"); addMsg("max", texto) }
    parar.addEventListener("click", function () { fim("Tudo bem \ud83d\udc99 Quando quiser, a gente respira de novo.") })
    function passo() {
      if (ciclos >= 4) { fim("Muito bem \ud83d\udc9a Fica um pouquinho nessa calma. T\u00f4 aqui se precisar."); return }
      txt.textContent = passos[i][0]; bola.style.transform = "scale(" + passos[i][1] + ")"
      i = (i + 1) % 3; if (i === 0) ciclos++
      sub.textContent = "Ciclo " + Math.min(ciclos + 1, 4) + " de 4"
    }
    passo(); respirando = setInterval(passo, 4000)
  }

  function atualizarLinks() { botaoWa.href = linkWhats(resumo); equipe.href = linkWhats(resumo) }
  // \u2500\u2500\u2500 Rea\u00e7\u00e3o ao que o visitante acabou de pedir (sem IA: instant\u00e2nea) \u2500\u2500\u2500\u2500\u2500\u2500
  var REACOES = [
    { tipo: "calculadora", re: /desconto|cupom|caro|barat|pre[\u00e7c]o|valor|quanto (custa|sai|fica)|parcel|pix|[\u00e0a] vista|promo|negoci|condi[\u00e7c][\u00e3a]o/i, rotulo: "MAX est\u00e1 fazendo as contas \ud83e\uddee", pose: "07-pensando" },
    { tipo: "caminhao", re: /frete|entrega|envio|enviar|prazo|chega|correio|transportadora|rastre/i, rotulo: "MAX est\u00e1 conferindo o frete \ud83d\ude9a", pose: "07-pensando" },
    { tipo: "ferramenta", re: /defeito|travand|trava|n[\u00e3a]o liga|erro|quebr|assist[\u00eae]ncia|conserto|consert|manuten|problema|parou|n[\u00e3a]o conta|rejeit|barulho/i, rotulo: "MAX est\u00e1 vendo o manual \ud83d\udd27", pose: "08-assistencia-tecnica" },
    { tipo: "festa", re: /vou (comprar|levar|fechar)|quero (comprar|levar|fechar)|fechad|comprei|pode mandar|bora fechar/i, rotulo: "MAX ficou animado! \ud83c\udf89", pose: "04-joinha-piscando" },
  ]
  var adereco = null, timerAdereco = null
  function tirarAdereco() { clearInterval(timerAdereco); if (adereco) { adereco.forEach(function (a) { a.remove() }); adereco = null } }
  function reacaoPara(texto) {
    for (var i = 0; i < REACOES.length; i++) if (REACOES[i].re.test(texto || "")) return REACOES[i]
    return { tipo: "lupa", rotulo: "MAX est\u00e1 pensando \ud83d\udd0e", pose: "07-pensando" }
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
      itens.push(el("div", "adereco caminhao", "\ud83d\ude9a"))
    } else if (tipo === "ferramenta") {
      itens.push(el("div", "adereco ferramenta", "\ud83d\udd27"))
      var g1 = el("div", "adereco engrenagem", "\u2699\ufe0f"); g1.style.left = "170px"; g1.style.bottom = "170px"; itens.push(g1)
      var g2 = el("div", "adereco engrenagem", "\u2699\ufe0f"); g2.style.left = "196px"; g2.style.bottom = "150px"; g2.style.animationDirection = "reverse"; itens.push(g2)
    } else if (tipo === "festa") {
      ;["\ud83c\udf89", "\ud83c\udf8a", "\u2764\ufe0f", "\u2728", "\ud83c\udf89"].forEach(function (e, n) { var f = el("div", "adereco festa", e); f.style.left = (20 + n * 40) + "px"; f.style.bottom = "120px"; f.style.animationDelay = (n * .25) + "s"; itens.push(f) })
    } else {
      itens.push(el("div", "adereco lupa", "\ud83d\udd0e"))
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

  // Mostra a resposta do MAX (com figurinha, cupom, cora\u00e7\u00f5es e WhatsApp).
  function mostrarResposta(d) {
    tirarAdereco()
    resumo = d.resumo || ""; atualizarLinks() // sempre o resumo da \u00faltima resposta (nunca um antigo)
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
      if (conv.length) { addFig("saudacao"); addMsg("max", "Voltei! \ud83d\ude04 Quer continuar de onde paramos?"); falar("voltei") }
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

  // \u2500\u2500\u2500 Avalia\u00e7\u00e3o do MAX \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
  // Aparece UMA vez por conversa, no fim: quando o visitante se despede/agradece,
  // ou fica 60 s parado depois de pelo menos 2 perguntas (com a janela aberta).
  var perguntasVis = 0, timerAval = null
  var DESPEDIDA = /\b(obrigad[oa]|obg|valeu|vlw|era s[o\u00f3] isso|s[o\u00f3] isso|tchau|at[e\u00e9] mais|beleza|blz|perfeito|resolvido|entendi|show)\b/i
  function jaAvaliou() { return ler("frtMaxAval") === sessao }
  function enviarAval(dados) {
    fetch(SERVIDOR + "/api/site/avaliacao", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sessao: sessao, resolveu: dados.resolveu, nota: dados.nota || "" }) }).catch(function () {})
  }
  function pedirAvaliacao() {
    clearTimeout(timerAval)
    if (EQUIPE || !aberto || !conversou || jaAvaliou() || perguntasVis < 1) return
    guardar("frtMaxAval", sessao)
    var card = el("div", "aval"), p = el("p", "", "O MAX resolveu o que voc\u00ea precisava?"), bts = el("div", "bts")
    var escolhido = null
    ;[["sim", "\u2705 Resolveu"], ["parte", "\ud83e\udd0f Em parte"], ["nao", "\u274c N\u00e3o"]].forEach(function (o) {
      var b = el("button", "", o[1]); b.type = "button"
      b.addEventListener("click", function () {
        escolhido = o[0]; enviarAval({ resolveu: escolhido })
        if (escolhido === "nao") { card.remove(); addMsg("max", "Poxa, desculpa! \ud83d\ude15 Vou melhorar. Se quiser, a nossa equipe te ajuda pelo WhatsApp:"); addAcao(); return }
        p.textContent = "Que nota voc\u00ea d\u00e1 pro MAX?"; bts.innerHTML = ""
        ;[["super", "\ud83e\uddb8 SUPERMAX"], ["bem", "\ud83d\ude0a Mandou bem"], ["melhorar", "\ud83d\ude10 D\u00e1 pra melhorar"]].forEach(function (n) {
          var bn = el("button", "", n[1]); bn.type = "button"
          bn.addEventListener("click", function () { enviarAval({ resolveu: escolhido, nota: n[0] }); card.remove(); addMsg("max", n[0] === "melhorar" ? "Valeu pela sinceridade! Vou caprichar mais. \ud83d\udcaa" : "Valeu demais! \ud83d\udc99"); if (n[0] === "super") coracoes() })
          bts.appendChild(bn)
        })
      })
      bts.appendChild(b)
    })
    card.appendChild(p); card.appendChild(bts); card.appendChild(el("small", "", "Opcional \u00b7 n\u00e3o pedimos nenhum dado seu"))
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
      // A rea\u00e7\u00e3o fica pelo menos 1,5 s na tela (resposta r\u00e1pida demais "atropela" a cena).
      var falta = 1500 - (Date.now() - inicio)
      return falta > 0 ? new Promise(function (ok) { setTimeout(function () { ok(d) }, falta) }) : d
    }).then(function (d) {
      dig.remove(); tirarAdereco()
      if (!d || !d.ok) { addMsg("max", "N\u00e3o consegui responder agora. Chama a equipe no WhatsApp que eles te atendem! \ud83d\ude0a"); addAcao(); return }
      mostrarResposta(d)
      armarSilencio()
      armarAvaliacao(texto)
    }).catch(function () {
      dig.remove(); tirarAdereco(); addMsg("max", "Sem conex\u00e3o agora. Tenta de novo ou chama a equipe no WhatsApp."); addAcao()
    }).then(function () { enviando = false; enviar.disabled = false; if (aberto) campo.focus() })
  }

  // Arrastar o MAX para outro canto (n\u00e3o cobre bot\u00f5es da p\u00e1gina). Lembra o lugar.
  var arrasto = null, arrastou = false
  function aplicarPosicao(p) {
    if (!p) return
    lancador.style.right = Math.max(0, Math.min(window.innerWidth - 80, p.r)) + "px"
    lancador.style.bottom = Math.max(folga ? folga + 8 : 0, Math.min(window.innerHeight - 80, p.b)) + "px"
  }
  var posSalva = null
  try { posSalva = JSON.parse(ler(EQUIPE ? "frtMaxPosEquipe" : "frtMaxPos") || "null") } catch (e) {}

  // Barras fixas da loja coladas no rodap\u00e9 (barra "Comprar" no celular, aviso de cookies,
  // bot\u00f5es do carrinho/fechamento): o MAX, o bal\u00e3o e a janela sobem acima delas e nunca
  // cobrem um bot\u00e3o da loja. Recalcula a cada meio segundo e ao rolar/redimensionar.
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
      if (alt - r.bottom > 4 || r.top >= alt) continue // s\u00f3 o que est\u00e1 colado no rodap\u00e9
      if (r.right < larg - 420) continue // longe do canto direito, onde o MAX fica
      if (r.height > alt * 0.6) continue // tela cheia (janela/modal) j\u00e1 esconde o MAX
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
  campo.addEventListener("input", armarSilencio) // digitando: o "sumiu?" conta a partir da \u00faltima tecla

  // \u2500\u2500\u2500 O MAX reage ao que o visitante faz (sem IA, sem custo) \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
  // No m\u00e1ximo 3 apari\u00e7\u00f5es espont\u00e2neas por p\u00e1gina, com 25 s entre elas, nunca com a conversa aberta.
  var reacoes = 0, ultimaReacao = 0, jaReagiu = {}
  function reagir(chave, texto, figura) {
    if (EQUIPE) return // na equipe, quem aparece sozinho \u00e9 o MAX das cobran\u00e7as/brincadeiras
    if (!ligado || aberto || entrada || jaReagiu[chave] || reacoes >= 3 || Date.now() - ultimaReacao < 25000) return
    jaReagiu[chave] = true; reacoes++; ultimaReacao = Date.now()
    pular(); mostrarEntrada(texto, figura, null)
    var esta = entrada
    setTimeout(function () { if (entrada === esta) tirarEntrada() }, 12000) // sai sozinho se ningu\u00e9m interagir
  }
  // Clicou em comprar / carrinho.
  document.addEventListener("click", function (e) {
    var alvo = e.target && e.target.closest ? e.target.closest("button, a, input[type=submit]") : null
    if (!alvo || host.contains(alvo)) return
    var t = (alvo.textContent || alvo.value || "").toLowerCase()
    if (/comprar|adicionar|carrinho|finalizar/.test(t)) {
      ultimaReacao = 0
      reagir("compra", "Boa escolha! \ud83d\udc4f Se aparecer qualquer d\u00favida no frete ou no pagamento, me chama que eu te ajudo.", "joinha")
    }
  }, true)
  // Rolou a p\u00e1gina at\u00e9 embaixo: est\u00e1 procurando algo.
  window.addEventListener("scroll", function () {
    var fim = (window.scrollY + window.innerHeight) / Math.max(document.body.scrollHeight, 1)
    if (fim > 0.85 && !conversou) reagir("rolou", "Procurando algo espec\u00edfico? \ud83d\udd0e Me fala que eu acho pra voc\u00ea rapidinho!", "pensamento")
  }, { passive: true })
  // Parado na p\u00e1gina sem mexer: o MAX d\u00e1 um sinal de vida.
  var timerParado = null
  function armarParado() {
    clearTimeout(timerParado)
    timerParado = setTimeout(function () {
      var p = produtoDaPagina()
      reagir("parado", p ? "T\u00f4 aqui, viu? \ud83d\ude09 Quer que eu compare o modelo " + p + " com outros pra voc\u00ea?" : "T\u00f4 aqui, viu? \ud83d\ude09 Se quiser, te ajudo a comparar os modelos.", "apontarAbaixo")
    }, 60000)
  }
  ;["mousemove", "keydown", "touchstart"].forEach(function (ev) { document.addEventListener(ev, armarParado, { passive: true }) })

  // Saindo do site (mouse indo para fechar a aba, no computador).
  document.addEventListener("mouseout", function (e) {
    if (EQUIPE || !ligado || saidaUsada || e.relatedTarget || e.clientY > 8) return
    saidaUsada = true
    // Saindo de vez: o MAX pede o contato para os "amigos vendedores" mandarem um pre\u00e7o especial.
    // Uma vez por visitante, e nunca para quem j\u00e1 deixou o contato.
    if (ler("frtMaxProposta") !== "enviada" && ler("frtMaxSaidaPedido") !== "1") {
      guardar("frtMaxSaidaPedido", "1"); clearTimeout(timerSilencio)
      var convite = equipeOnline
        ? "J\u00e1 vai? \ud83d\ude22 Deixa seu e-mail ou WhatsApp comigo que eu pe\u00e7o pros meus amigos vendedores te mandarem um pre\u00e7o super especial ainda hoje! \ud83d\udc8c"
        : "J\u00e1 vai? \ud83d\ude22 Deixa seu e-mail ou WhatsApp comigo: quando meus amigos vendedores voltarem, eu pe\u00e7o pra eles te mandarem um pre\u00e7o super especial! \ud83d\udc8c"
      if (aberto) { addFig("desculpas"); addMsg("max", convite); addFormProposta(true) }
      else mostrarEntrada(convite, "desculpas", ["Deixar meu contato \ud83d\udc8c", "Agora n\u00e3o"], "", function () { addFormProposta(true) })
      return
    }
    if (conversou) { clearTimeout(timerSilencio); cutucar("saida"); return }
    if (!aberto) {
      var p = produtoDaPagina()
      mostrarEntrada(p ? "Ei, j\u00e1 vai? \ud83d\ude22 Antes me deixa te dar umas dicas sobre o " + p + " que fazem diferen\u00e7a!" : "Ei, j\u00e1 vai? \ud83d\ude22 Antes me conta o que voc\u00ea procura, que eu te ajudo a escolher rapidinho!", "desculpas", ["Bora!", "Agora n\u00e3o"])
    }
  })

  // \u2500\u2500\u2500 MAX puxando a equipe pelo nome (incentivo, papo, "acorda!") \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
  // S\u00f3 brincadeira de colega: nada \u00e9 registrado nem enviado a ningu\u00e9m. No m\u00e1ximo
  // uma apari\u00e7\u00e3o a cada ~20-25 min (vale entre p\u00e1ginas), nunca digitando, com
  // janela aberta ou com o mascote silenciado/desligado.
  var nomeEquipe = "", ultimoMovimento = Date.now(), timerCena = null
  var grupoEquipe = "vendas"
  // Incentivo conforme o trabalho de cada um (setor do cadastro). Meta de vendas s\u00f3 para quem vende.
  var INCENTIVO = {
    vendas: [
      "\u00d4 {nome}! Bora bater essa meta hoje? Eu t\u00f4 contigo! \ud83d\udcaa",
      "{nome}, voc\u00ea t\u00e1 mandando bem demais hoje! Continua assim \ud83d\ude04",
      "{nome}, me ajuda a bater a minha meta tamb\u00e9m? A gente forma uma dupla imbat\u00edvel \ud83d\ude4f",
      "Psiu, {nome}! Um cliente que sumiu pode estar s\u00f3 esperando um 'oi'. Que tal retomar um hoje? \ud83d\ude09",
      "{nome}, cliente bem atendido volta e indica. Bora caprichar no pr\u00f3ximo? \u2728",
    ],
    assistencia: [
      "{nome}, cada m\u00e1quina que volta a funcionar \u00e9 um cliente aliviado. Voc\u00ea \u00e9 a hero\u00edna do caixa parado! \ud83e\uddb8",
      "\u00d4 {nome}! Paci\u00eancia de ouro com o cliente aflito \u2014 \u00e9 isso que faz a FRT ser lembrada \ud83d\udc99",
      "{nome}, travou em algum passo da assist\u00eancia? Me chama que eu procuro no manual com voc\u00ea \ud83d\udd27",
      "{nome}, obrigado por cuidar t\u00e3o bem dos equipamentos dos clientes. Sem voc\u00ea, nada conta! \ud83d\ude04",
      "Psiu, {nome}! Alguma ordem de servi\u00e7o esperando retorno? Um 'oi, j\u00e1 estamos vendo' acalma o cliente \ud83d\ude09",
    ],
    financeiro: [
      "{nome}, organiza\u00e7\u00e3o impec\u00e1vel! Com voc\u00ea as contas fecham certinho \ud83d\udcca",
      "\u00d4 {nome}! Um 'por favor' e um 'obrigado' na cobran\u00e7a fazem milagre. Voc\u00ea manda bem nisso \ud83d\udc99",
      "{nome}, precisa de uma mensagem cordial pra um cliente? Me chama que eu escrevo com voc\u00ea \u270d\ufe0f",
    ],
    expedicao: [
      "{nome}, pedido bem embalado \u00e9 cliente feliz abrindo a caixa! \ud83d\udce6\u2728",
      "\u00d4 {nome}! Cada pacote que sai certinho \u00e9 uma venda que vira elogio. Bora! \ud83d\ude9a",
      "{nome}, voc\u00ea \u00e9 quem faz a FRT chegar no Brasil inteiro. Respeito! \ud83d\ude04",
    ],
    gestao: [
      "{nome}, o time t\u00e1 rodando bonito hoje! Obrigado por segurar o leme \u2693",
      "\u00d4 {nome}! Precisa de um resumo, uma mensagem ou uma ideia? T\u00f4 aqui \ud83d\ude09",
    ],
  }
  // \u00c2nimo e autoestima (frases neutras: n\u00e3o presumimos o g\u00eanero de ningu\u00e9m pelo nome).
  var ANIMO = {
    vendas: [
      "Oi {nome}, t\u00e1 dif\u00edcil as vendas hoje? N\u00e3o desanima, eu t\u00f4 aqui com voc\u00ea \u2764\ufe0f Desabafa comigo que eu te ajudo agora!",
      "Sabia, {nome}? Voc\u00ea \u00e9 fera em vendas. Dia ruim n\u00e3o apaga o seu talento \ud83d\udcaa\u2764\ufe0f",
      "{nome}, acredita mais em voc\u00ea! Cada 'n\u00e3o' te deixa mais perto do pr\u00f3ximo 'sim' \u2728",
      "\u00d4 {nome}, venda \u00e9 maratona, n\u00e3o corrida. Respira, que a pr\u00f3xima \u00e9 sua! \u2764\ufe0f",
    ],
    todos: [
      "{nome}, voc\u00ea \u00e9 uma das pe\u00e7as mais importantes deste time. Nunca esquece disso \u2764\ufe0f",
      "Oi {nome}! Dia puxado? Desabafa comigo, que eu t\u00f4 aqui pra te ouvir \ud83d\udc99",
      "{nome}, passei s\u00f3 pra dizer: voc\u00ea faz a FRT ser melhor todo dia \u2728\u2764\ufe0f",
      "{nome}, se ningu\u00e9m te disse hoje: obrigado pelo seu esfor\u00e7o. Eu reparo! \ud83d\ude0a\u2764\ufe0f",
    ],
  }
  var FALAS_EQUIPE = {
    papo: [
      "{nome}, j\u00e1 tomou \u00e1gua hoje? Rob\u00f4 n\u00e3o bebe, mas eu cuido de voc\u00ea \ud83d\udca7",
      "{nome}, alonga esse pesco\u00e7o a\u00ed rapidinho! Eu espero \ud83d\ude46",
      "\u00d4 {nome}, conta pra mim: qual foi a melhor parte do seu dia at\u00e9 agora? \ud83c\udfc6",
      "{nome}, se travar em alguma d\u00favida de produto, \u00e9 s\u00f3 me chamar. Sei tudinho dos equipamentos \ud83d\ude0e",
    ],
    acordar: [
      "Ei {nome}, acorda! \ud83d\ude34\u27a1\ufe0f\ud83d\ude03 T\u00f4 aqui, bora pra pr\u00f3xima?",
      "{nome}?? Al\u00f4\u00f4\u00f4! Tudo bem por a\u00ed? T\u00f4 sentindo falta de voc\u00ea \ud83d\ude04",
      "Toc toc, {nome}! Caf\u00e9? \u2615 Eu seguro as pontas enquanto voc\u00ea pega.",
    ],
  }
  // H\u00e1 uma janela/modal VIS\u00cdVEL na p\u00e1gina? (escondidas no DOM n\u00e3o contam)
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
          var c = el("span", "coracao", ["\u2764\ufe0f", "\ud83d\udc99", "\ud83d\udc9a", "\ud83d\udc96"][n % 4])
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
    // Modo calmo: companhia frequente (a cada ~15 min), sempre suave \u2014 surge devagar, pequeno, sem som nem pulo.
    return Date.now() - Number(ler("frtMaxEquipeUltima") || 0) > (calmoEquipe ? 15 : 20) * 60000
  }
  function agendarCenaEquipe(ms) {
    clearTimeout(timerCena)
    timerCena = setTimeout(function () {
      if (podeCenaEquipe() && nomeEquipe) {
        var parado = Date.now() - ultimoMovimento > 8 * 60000
        var sorte = Math.random()
        // Modo calmo: s\u00f3 carinho e reconhecimento (sem convite de respirar: ningu\u00e9m se sente "escolhido").
        // O convite de respirar \u00e9 para TODOS, de vez em quando, junto das pausas (\u00e1gua, alongar).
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
            ? ["Pausa de 1 minutinho, {nome}? Respira comigo que o resto do dia rende mais \ud83c\udf3f", "{nome}, bora dar uma respirada r\u00e1pida? Eu guio, \u00e9 rapidinho \ud83c\udf3f", "Time inteiro t\u00e1 na correria, {nome}! Que tal 1 minuto pra respirar comigo? \ud83c\udf3f"]
            : ["{nome}, t\u00f4 aqui do seu lado, viu? Qualquer coisa \u00e9 s\u00f3 me chamar \ud83d\udc99", "Oi {nome}! S\u00f3 passei pra dizer que nessa correria voc\u00ea n\u00e3o t\u00e1 s\u00f3: o time t\u00e1 junto \ud83d\udc99", "{nome}, cada tarefa que voc\u00ea termina conta. Bom trabalho \ud83c\udf3f", "{nome}, que tal um golinho de \u00e1gua? Eu espero aqui \ud83d\udca7", "{nome}, passando s\u00f3 pra te desejar um dia leve \ud83d\udc99", "Voc\u00ea t\u00e1 indo bem, {nome}. Um passo de cada vez \ud83c\udf3f", "{nome}, obrigado pelo seu cuidado com o trabalho. Faz diferen\u00e7a \ud83d\udc99", "{nome}, voc\u00ea \u00e9 uma das pe\u00e7as mais importantes deste time \ud83d\udc99", "{nome}, se ningu\u00e9m te disse hoje: obrigado pelo seu esfor\u00e7o. Eu reparo \ud83d\ude0a"]
          mostrarEntrada(sortear(calma).replace(/\{nome\}/g, nomeEquipe), "agradecimento", [tipo === "respirar" ? "Respirar com o MAX \ud83c\udf3f" : "Conversar \ud83d\udc99", "Agora n\u00e3o"])
          if (tipo === "respirar") {
            var simResp = entrada && entrada.querySelector(".sim")
            if (simResp) simResp.addEventListener("click", function () { setTimeout(respirar, 400) })
          }
        } else if (tipo === "animo") {
          mostrarEntrada(sortear(lista).replace(/\{nome\}/g, nomeEquipe), fig, ["Desabafar com o MAX \u2764\ufe0f", "Agora n\u00e3o"],
            "T\u00f4 aqui pra te ouvir, " + nomeEquipe + " \ud83d\udc99 Como t\u00e1 sendo o seu dia? Pode falar \u00e0 vontade, fica s\u00f3 entre a gente.")
          coracoesNaEntrada()
        } else {
          mostrarEntrada(sortear(lista).replace(/\{nome\}/g, nomeEquipe), fig, [tipo === "acordar" ? "T\u00f4 aqui! \ud83d\ude04" : "Bora!", "Agora n\u00e3o"])
        }
        var esta = entrada
        setTimeout(function () { if (entrada === esta) tirarEntrada() }, calmoEquipe ? 30000 : 20000)
      }
      agendarCenaEquipe(calmoEquipe ? (15 + Math.random() * 5) * 60000 : (20 + Math.random() * 5) * 60000)
    }, ms)
  }

  // Modo equipe: sem bot\u00e3o de WhatsApp, sem convite de venda; some quando o MAX das
  // cobran\u00e7as/brincadeiras est\u00e1 em cena ou quando a pessoa desligou o mascote.
  function prepararEquipe(d) {
    saudacaoEquipe = (d && d.saudacao) || ""
    vozSaudacaoEquipe = (d && d.vozSaudacao) || null
    botaoWa.style.display = "none"; acoes.style.display = "none"
    calmoEquipe = !!(d && d.calmo)
    // Modo calmo: nada de som de repente (voz come\u00e7a desligada; ela liga no \ud83d\udd0a se quiser) e
    // os outros avisos do sistema (cobran\u00e7a do MAX antigo, aviso de retorno) ficam suaves.
    guardar("frtMaxCalmo", calmoEquipe ? "1" : "0")
    if (calmoEquipe && ler("frtMaxSom") === null) { vozLigada = false; pintarSom() }
    var btResp = el("a", "equipe", "\ud83c\udf3f Respirar com o MAX (1 minutinho)"); btResp.href = "#"; btResp.style.color = "#047857"
    btResp.addEventListener("click", function (e) { e.preventDefault(); respirar() })
    rodape.insertBefore(btResp, aviso)
    aviso.textContent = "S\u00f3 voc\u00ea v\u00ea esta conversa. O MAX usa intelig\u00eancia artificial: confira antes de passar ao cliente."
    tit.lastChild.textContent = "Seu parceiro na FRT \u00b7 online"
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
    // Pergunta ao servidor se o MAX est\u00e1 ligado. Desligado: fica s\u00f3 o bot\u00e3o do WhatsApp.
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
      // P\u00e1gina da apresenta\u00e7\u00e3o (/max-atendimento): o MAX s\u00f3 \u00e9 carregado quando o visitante
      // pede para conversar, e j\u00e1 abre com a janela aberta.
      if (script && script.getAttribute("data-abrir") === "1") { guardar("frtMaxEntrada", hoje()); abrir() }
      armarParado()
      setInterval(function () { if (!aberto) { pose = (pose + 1) % POSES.length; trocarPose(POSES[pose]); pular() } }, 15000)
      // O MAX entra na tela: uma vez por dia, depois de alguns segundos na p\u00e1gina.
      if (ler("frtMaxEntrada") !== hoje()) {
        setTimeout(function () {
          if (aberto || entrada) return
          guardar("frtMaxEntrada", hoje())
          var p = produtoDaPagina()
          mostrarEntrada(conversou
            ? "Voltei! \ud83d\ude04 Quer continuar de onde paramos?"
            : p ? "Opa! Vi que voc\u00ea t\u00e1 de olho no modelo " + p + ". Quer que eu te mostre por que ele vale a pena? \ud83d\ude09" : "Opa! Eu sou o MAX, da FRT \ud83d\udc4b Posso te ajudar a escolher o equipamento certo?",
            "saudacao", ["Quero ajuda!", "Agora n\u00e3o"])
        }, ENTRADA_MS)
      }
    })
  }
  if (document.body) montar(); else document.addEventListener("DOMContentLoaded", montar)
})()
