import type { Metadata } from "next"

// Política de privacidade pública do atendimento pelo WhatsApp (exigida pela Meta
// para o app da API oficial). Página estática, sem login.

export const metadata: Metadata = {
  title: "Política de privacidade — atendimento FRT Automação",
  description: "Como a FRT Automação trata os dados de quem fala com a empresa pelo WhatsApp.",
}

const ATUALIZADA = "04/12/2026"

export default function Privacidade() {
  return (
    <main className="mx-auto max-w-3xl px-5 py-10 text-[15px] leading-relaxed text-zinc-800">
      <h1 className="text-2xl font-bold text-zinc-900">Política de privacidade do atendimento pelo WhatsApp</h1>
      <p className="mt-1 text-[13px] text-zinc-500">A P FORTES TEODORO LTDA (FRT Automação Comercial), CNPJ 05.325.823/0001-00 · Atualizada em {ATUALIZADA}</p>

      <h2 className="mt-8 text-lg font-semibold text-zinc-900">1. O que é este serviço</h2>
      <p className="mt-2">A FRT Automação atende clientes pelo WhatsApp por meio do seu sistema próprio de atendimento, ligado à plataforma oficial do WhatsApp Business (Meta). Esta política explica quais dados tratamos nesse atendimento, para quê, e como você pode exercer seus direitos de acordo com a Lei Geral de Proteção de Dados (Lei 13.709/2018).</p>

      <h2 className="mt-8 text-lg font-semibold text-zinc-900">2. Dados que tratamos</h2>
      <ul className="mt-2 list-disc space-y-1 pl-6">
        <li>Número de telefone e nome de perfil do WhatsApp;</li>
        <li>O conteúdo das mensagens, imagens, áudios e arquivos que você nos envia e que enviamos a você;</li>
        <li>Dados que você mesmo informa no atendimento, como empresa, cidade, produto de interesse, número de série do equipamento e dados de pedido;</li>
        <li>Datas e horários das conversas e a situação de entrega das mensagens.</li>
      </ul>

      <h2 className="mt-8 text-lg font-semibold text-zinc-900">3. Para que usamos</h2>
      <ul className="mt-2 list-disc space-y-1 pl-6">
        <li>Responder suas dúvidas, fazer orçamentos e vendas, prestar assistência técnica e combinar retornos;</li>
        <li>Enviar avisos sobre o seu atendimento ou pedido;</li>
        <li>Enviar ofertas, somente quando houver relação comercial ou consentimento. Você pode parar de receber a qualquer momento respondendo <b>SAIR</b>;</li>
        <li>Medir a qualidade do atendimento, por meio da avaliação opcional ao fim da conversa.</li>
      </ul>
      <p className="mt-2">As bases legais são a execução de contrato e de procedimentos preliminares a pedido do cliente, o legítimo interesse no atendimento e no relacionamento comercial, e o consentimento quando aplicável.</p>

      <h2 className="mt-8 text-lg font-semibold text-zinc-900">4. Assistente virtual</h2>
      <p className="mt-2">Fora do horário de atendimento, ou quando a equipe está indisponível, um assistente virtual da FRT pode responder. Ele se identifica como assistente virtual, atende somente sobre produtos, assistência e agendamento da FRT, e encaminha o atendimento para a equipe. Para gerar as respostas, o texto da conversa é processado por um provedor de inteligência artificial contratado pela FRT, apenas para essa finalidade.</p>

      <h2 className="mt-8 text-lg font-semibold text-zinc-900">5. Com quem compartilhamos</h2>
      <ul className="mt-2 list-disc space-y-1 pl-6">
        <li>Meta Platforms (WhatsApp), que transporta as mensagens;</li>
        <li>Empresas que hospedam o nosso sistema e prestam serviços de tecnologia à FRT, sob contrato e apenas para operar o atendimento;</li>
        <li>Autoridades, quando a lei exigir.</li>
      </ul>
      <p className="mt-2">Não vendemos dados pessoais.</p>

      <h2 className="mt-8 text-lg font-semibold text-zinc-900">6. Por quanto tempo guardamos</h2>
      <p className="mt-2">Guardamos as conversas enquanto houver relacionamento comercial e pelo prazo necessário para cumprir obrigações legais, como garantia de produtos e obrigações fiscais. Depois disso, os dados são excluídos ou tornados anônimos.</p>

      <h2 className="mt-8 text-lg font-semibold text-zinc-900">7. Seus direitos e exclusão dos dados</h2>
      <p className="mt-2">Você pode pedir a confirmação do tratamento, acesso, correção, anonimização ou exclusão dos seus dados, além de informações sobre compartilhamento. Para pedir, escreva para <b>contato@frtautomacao.com.br</b> com o número de telefone usado no WhatsApp, ou peça diretamente na conversa. Respondemos em até 15 dias.</p>

      <h2 className="mt-8 text-lg font-semibold text-zinc-900">8. Segurança</h2>
      <p className="mt-2">O acesso ao sistema é restrito à equipe autorizada, com senha individual. As conversas trafegam criptografadas e os arquivos ficam em área privada do servidor.</p>

      <h2 className="mt-8 text-lg font-semibold text-zinc-900">9. Contato</h2>
      <p className="mt-2">A P FORTES TEODORO LTDA (FRT Automação Comercial) · contato@frtautomacao.com.br · site: frtautomacao.com.br</p>
    </main>
  )
}
