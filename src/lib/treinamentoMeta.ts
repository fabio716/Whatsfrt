// ═══════════════════════════════════════════════════════════════════════════
// Trilha de treinamento do WhatsApp oficial (Meta) — dados compartilhados
// entre a tela (simulador) e o servidor (confere a prova final).
//
// Nada do treinamento envia mensagem de verdade: clientes, modelos e
// transmissão são de exemplo. Ao trocar o conteúdo de forma importante,
// suba TREINO_VERSAO para todos refazerem.
// ═══════════════════════════════════════════════════════════════════════════

export const TREINO_VERSAO = "v1"

export interface PerguntaQuiz {
  pergunta: string
  opcoes: string[]
  certa: number
  explicacao: string
}

export const QUIZ: PerguntaQuiz[] = [
  {
    pergunta: "O cliente não escreve há 2 dias e você precisa dar um retorno. O que você faz?",
    opcoes: ["Mando uma mensagem de texto normal", "Chamo pelo botão 📋 Modelo, com um modelo aprovado", "Mando um áudio explicando"],
    certa: 1,
    explicacao: "Passou de 24 horas sem o cliente escrever, só sai modelo aprovado. Texto, áudio e foto não são entregues.",
  },
  {
    pergunta: "O cliente escreveu há 1 hora. Quanto custa para a FRT responder?",
    opcoes: ["Nada: dentro das 24 horas é grátis", "Cerca de US$ 0,06", "Cerca de US$ 0,007"],
    certa: 0,
    explicacao: "Responder dentro das 24 horas não tem custo. Por isso responda rápido.",
  },
  {
    pergunta: "Você quer mandar uma oferta para 30 clientes. O que acontece?",
    opcoes: ["Sai na hora para todos", "Vai para aprovação do administrador, com o custo previsto", "Não é permitido mandar oferta"],
    certa: 1,
    explicacao: "Toda transmissão de vendedora fica 'Aguardando aprovação'. O administrador vê quantos recebem e o custo, e aprova ou recusa.",
  },
  {
    pergunta: "Um contato que NUNCA escreveu para a FRT aparece na sua carteira. Posso chamar ele?",
    opcoes: ["Sim, com um modelo", "Sim, com texto normal", "Não. Só se ele pediu proposta pelo site"],
    certa: 2,
    explicacao: "Chamar quem nunca falou com a FRT gera denúncia, e denúncia derruba a qualidade do número. O sistema bloqueia.",
  },
  {
    pergunta: "Mandei uma mensagem com um erro de digitação. O que dá para fazer?",
    opcoes: ["Editar a mensagem", "Apagar para todos", "Mandar outra mensagem corrigindo"],
    certa: 2,
    explicacao: "Na API oficial, mensagem enviada não pode ser editada nem apagada. Confira sempre antes de enviar.",
  },
  {
    pergunta: "Quero mandar a mesma arte de oferta para vários clientes no atendimento. Qual o limite?",
    opcoes: ["Sem limite", "No máximo 5 clientes diferentes a cada 6 horas", "No máximo 50 por dia"],
    certa: 1,
    explicacao: "A mesma arte vai para no máximo 5 clientes a cada 6 horas. Para mais gente, use a Transmissão, que passa por aprovação.",
  },
]

export const FRASE_FINAL = "Entendi e vou seguir as regras do WhatsApp oficial"

// Compara sem acento, maiúscula, pontuação ou espaço extra.
export function normalizarFrase(t: string): string {
  return t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim()
}

export function provaCorreta(respostas: unknown, frase: unknown): boolean {
  if (!Array.isArray(respostas) || respostas.length !== QUIZ.length) return false
  if (!QUIZ.every((q, i) => respostas[i] === q.certa)) return false
  return typeof frase === "string" && normalizarFrase(frase) === normalizarFrase(FRASE_FINAL)
}
