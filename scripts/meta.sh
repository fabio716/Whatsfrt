#!/bin/bash
# ═══════════════════════════════════════════════════════════════════════════
# API oficial do WhatsApp (Meta) — passos no servidor, um de cada vez.
#
#   bash scripts/meta.sh configurar   grava as chaves da Meta no .env (sem mostrar na tela)
#   bash scripts/meta.sh contas       mostra as contas do WhatsApp e permissões que o token enxerga
#   bash scripts/meta.sh conta        troca só o ID da conta do WhatsApp (WABA)
#   bash scripts/meta.sh conferir     confere token, conta do WhatsApp e números
#   bash scripts/meta.sh assinar      liga o app à conta (para os avisos chegarem)
#   bash scripts/meta.sh numero       grava o ID do número no .env
#   bash scripts/meta.sh pedircodigo  pede o código de verificação por SMS (ou ligação) para o número
#   bash scripts/meta.sh codigo       confirma o código recebido
#   bash scripts/meta.sh registrar    registra o número na API (pede um PIN de 6 dígitos)
#   bash scripts/meta.sh ativar       passa o WhatsFRT a usar a Meta
#   bash scripts/meta.sh voltar       volta para a conexão de antes (a que estava antes do ativar; hoje a Z-API)
#
# Nenhuma chave aparece na tela nem vai para o histórico do terminal.
# ═══════════════════════════════════════════════════════════════════════════
set -euo pipefail
cd /opt/Whatsfrt
ENV=.env
COMPOSE="docker compose -f docker-compose.prod.yml"

limpa() { # tira códigos de colagem do terminal (^[[200~ … ^[[201~), espaços e quebras de linha
  local v="$1"
  v="${v//$'\e[200~'/}"; v="${v//$'\e[201~'/}"; v="${v//'[200~'/}"; v="${v//'[201~'/}"
  printf '%s' "$v" | tr -d '[:space:][:cntrl:]'
}
grava() { # grava (ou troca) NOME=valor no .env
  local nome="$1" valor="$2"
  sed -i "/^${nome}=/d" "$ENV"
  sed -i -e '$a\' "$ENV"
  printf '%s=%s\n' "$nome" "$valor" >> "$ENV"
}
reinicia() { $COMPOSE up -d --force-recreate --no-deps app >/dev/null && echo "  sistema reiniciado (uns 30 segundos para voltar)"; }
graph() { # graph MÉTODO caminho [json] — chamada à Graph API com o token do container
  docker exec -e M="$1" -e P="$2" -e B="${3:-}" whatsfrt_app node -e '
    const v=process.env.META_API_VERSION||"v23.0", base=(process.env.META_API_BASE||"https://graph.facebook.com/"+v).replace(/\/+$/,"");
    fetch(base+"/"+process.env.P,{method:process.env.M,headers:{Authorization:"Bearer "+process.env.META_TOKEN,"Content-Type":"application/json"},body:process.env.B||undefined})
      .then(async r=>{const t=await r.text();console.log(r.status, t.slice(0,1500))}).catch(e=>console.log("erro de rede:",e.message))'
}

case "${1:-}" in
  configurar)
    cp "$ENV" "$ENV.antes-meta-$(date +%F-%H%M)"
    printf '\e[?2004l' # desliga a colagem "entre colchetes" do terminal
    read -rsp "Token permanente (usuário do sistema): " T; echo
    read -rsp "Chave secreta do app (App Secret): " S; echo
    read -rp  "ID da conta do WhatsApp Business (WABA): " W
    T=$(limpa "$T"); S=$(limpa "$S"); W=$(limpa "$W")
    # Conferência sem mostrar os valores: token da Meta começa com EAA e só tem letras e números.
    [[ "$T" =~ ^EAA[A-Za-z0-9]{50,}$ ]] || { echo "  O token não parece válido (${#T} caracteres; deve começar com EAA). Nada foi gravado. Copie de novo e repita."; exit 1; }
    [[ "$S" =~ ^[a-f0-9]{32}$ ]] || { echo "  A chave secreta não parece válida (${#S} caracteres; deve ter 32 letras/números). Nada foi gravado."; exit 1; }
    [[ "$W" =~ ^[0-9]{6,}$ ]] || { echo "  ID da conta inválido. Nada foi gravado."; exit 1; }
    echo "  token: ${#T} caracteres · chave secreta: ok · conta: $W"
    V=$(head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 32)
    grava META_TOKEN "$T"; grava META_APP_SECRET "$S"; grava META_WABA_ID "$W"
    grep -q '^META_VERIFY_TOKEN=' "$ENV" || grava META_VERIFY_TOKEN "$V"
    unset T S
    reinicia
    echo
    echo "  Use no painel da Meta (WhatsApp → Configuração → Webhook):"
    echo "    URL de retorno de chamada: https://frtwhats.com/api/webhooks/meta"
    echo "    Verificar token: $(grep '^META_VERIFY_TOKEN=' "$ENV" | cut -d= -f2-)"
    ;;
  contas)
    # Pergunta à Meta quais contas do WhatsApp e quais permissões este token tem (não mostra o token).
    docker exec whatsfrt_app node -e '
      const v=process.env.META_API_VERSION||"v23.0", t=process.env.META_TOKEN||"";
      fetch("https://graph.facebook.com/"+v+"/debug_token?input_token="+t,{headers:{Authorization:"Bearer "+t}})
        .then(r=>r.json()).then(j=>{const d=j.data||{};
          if(j.error){console.log("erro:",j.error.message);return}
          console.log("  token válido:",d.is_valid?"sim":"NÃO","· app:",d.application||d.app_id,"· expira:",d.expires_at?new Date(d.expires_at*1000).toLocaleString("pt-BR"):"nunca");
          console.log("  permissões:",(d.scopes||[]).join(", ")||"(nenhuma)");
          for(const g of d.granular_scopes||[]) if(/whatsapp/.test(g.scope)) console.log("  "+g.scope+" → contas:",(g.target_ids||["(todas)"]).join(", "));
        }).catch(e=>console.log("erro de rede:",e.message))'
    ;;
  conta)
    read -rp "ID da conta do WhatsApp Business (WABA): " W; W=$(limpa "$W")
    [[ "$W" =~ ^[0-9]{6,}$ ]] || { echo "ID inválido"; exit 1; }
    grava META_WABA_ID "$W"; reinicia
    ;;
  conferir)
    W=$(grep '^META_WABA_ID=' "$ENV" | cut -d= -f2-)
    echo "== conta do WhatsApp"; graph GET "$W?fields=name,currency,timezone_id,account_review_status,ownership_type,on_behalf_of_business_info"
    echo "== saúde da conta (pode enviar mensagens?)"; graph GET "$W?fields=health_status"
    echo "== números da conta"; graph GET "$W/phone_numbers?fields=id,display_phone_number,verified_name,status,quality_rating,code_verification_status,name_status"
    echo "== apps ligados à conta"; graph GET "$W/subscribed_apps"
    ;;
  assinar)
    W=$(grep '^META_WABA_ID=' "$ENV" | cut -d= -f2-)
    graph POST "$W/subscribed_apps"
    ;;
  numero)
    read -rp "ID do número (Phone number ID, só números): " P; P=$(limpa "$P")
    [[ "$P" =~ ^[0-9]{6,}$ ]] || { echo "ID inválido"; exit 1; }
    grava META_PHONE_NUMBER_ID "$P"; reinicia
    ;;
  pedircodigo)
    P=$(grep '^META_PHONE_NUMBER_ID=' "$ENV" | cut -d= -f2-)
    [ -n "$P" ] || { echo "Grave antes o ID do número: bash scripts/meta.sh numero"; exit 1; }
    read -rp "Receber por SMS ou LIGAÇÃO? [sms/voz] " M
    [ "${M,,}" = "voz" ] && M=VOICE || M=SMS
    graph POST "$P/request_code" "{\"code_method\":\"$M\",\"language\":\"pt_BR\"}"
    echo "  Quando chegar, rode: bash scripts/meta.sh codigo"
    ;;
  codigo)
    P=$(grep '^META_PHONE_NUMBER_ID=' "$ENV" | cut -d= -f2-)
    [ -n "$P" ] || { echo "Grave antes o ID do número: bash scripts/meta.sh numero"; exit 1; }
    read -rp "Código de 6 dígitos recebido: " C; C=$(limpa "$C"); C=${C//-/}
    [[ "$C" =~ ^[0-9]{6}$ ]] || { echo "O código tem 6 números"; exit 1; }
    graph POST "$P/verify_code" "{\"code\":\"$C\"}"
    ;;
  registrar)
    P=$(grep '^META_PHONE_NUMBER_ID=' "$ENV" | cut -d= -f2-)
    [ -n "$P" ] || { echo "Grave antes o ID do número: bash scripts/meta.sh numero"; exit 1; }
    read -rsp "Crie um PIN de 6 dígitos (guarde num lugar seguro): " PIN; echo; PIN=$(limpa "$PIN")
    [[ "$PIN" =~ ^[0-9]{6}$ ]] || { echo "O PIN precisa ter 6 números"; exit 1; }
    graph POST "$P/register" "{\"messaging_product\":\"whatsapp\",\"pin\":\"$PIN\"}"
    unset PIN
    ;;
  ativar)
    cp "$ENV" "$ENV.antes-ativar-meta-$(date +%F-%H%M)"
    ANT=$(grep '^WHATSAPP_PROVIDER=' "$ENV" | cut -d= -f2- | tr -d '"' | tr 'A-Z' 'a-z')
    [ "$ANT" = "meta" ] || grava WHATSAPP_PROVIDER_ANTES_META "${ANT:-evolution}"
    grava WHATSAPP_PROVIDER meta; reinicia
    echo "  WhatsFRT agora usa a API oficial. Para voltar: bash scripts/meta.sh voltar"
    ;;
  voltar)
    ANT=$(grep '^WHATSAPP_PROVIDER_ANTES_META=' "$ENV" | cut -d= -f2-)
    ANT=${ANT:-zapi}
    grava WHATSAPP_PROVIDER "$ANT"; reinicia
    echo "  WhatsFRT voltou para a conexão de antes ($ANT)."
    ;;
  *)
    sed -n '4,16p' "$0"
    ;;
esac
