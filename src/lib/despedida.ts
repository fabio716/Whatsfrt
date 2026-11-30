// ═══════════════════════════════════════════════════════════════════════════
// Mensagem de DESPEDIDA / agradecimento do cliente ("Obrigado, boa tarde!",
// "Muito obrigado pela ajuda", "Valeu 👍", "Tchau, até mais").
// Não é cliente esperando resposta — mas SÓ vale depois que uma pessoa da equipe
// já atendeu a conversa (um "Boa tarde" sozinho, no começo, é um pedido de atendimento).
//
// A mensagem precisa ser CURTA e formada só por palavras de despedida/gratidão:
// "Obrigado, mas ainda não resolveu" NÃO é despedida (tem palavras de fora da lista).
// Mesmo padrão usado no navegador (JS) e no banco (Postgres) — só sintaxe compatível com os dois.
// ═══════════════════════════════════════════════════════════════════════════

const PALAVRAS = [
  "ok", "okay", "okk+", "obrigad[oa]s?", "obg", "brigad[oa]", "valeu", "vlw", "show", "top", "blz", "beleza",
  "certo", "combinado", "perfeito", "joia", "jóia", "entendi", "entendido", "tudo bem", "tranquilo", "fechado",
  "de nada", "disponha", "agrade[cç]o", "agradecid[oa]", "grat[oa]", "muito", "muitíssimo", "demais", "pela",
  "pelo", "ajuda", "aten[cç][aã]o", "atendimento", "retorno", "rapidez", "boa tarde", "bom dia", "boa noite",
  "tchau", "até mais", "ate mais", "até logo", "ate logo", "até amanhã", "ate amanha", "abra[cç]os?", "um abra[cç]o",
  "bom trabalho", "bons negócios", "boa semana", "bom fim de semana", "deus abençoe",
  "👍", "🙏", "❤️?", "😊", "😉", "😀", "😁", "😃", "👏", "✅", "🤝",
]
const SEP = "[\\s.,!;:?…~\\-]"

// Padrão (sem âncoras de flags) — serve para o JS e para o Postgres (`~*`).
export const DESPEDIDA_PADRAO = `^${SEP}*(?:(?:${PALAVRAS.join("|")})${SEP}*)+$`
export const DESPEDIDA_MAX_CARACTERES = 80

const RE = new RegExp(DESPEDIDA_PADRAO, "i")

export function ehDespedida(texto: string | null | undefined): boolean {
  const t = (texto ?? "").trim()
  return t.length > 0 && t.length <= DESPEDIDA_MAX_CARACTERES && RE.test(t)
}
