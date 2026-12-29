import MaxPagina from "./MaxPagina"

// Painel do MAX: atalhos para cada parte dele (cada uma em sua própria tela).
const CARTOES = [
  { href: "/admin/max/volta", emoji: "🗓️", titulo: "Organizar retornos da volta", texto: "Manda a cada cliente do MAX 6 horários livres no mesmo dia (3 de manhã e 3 à tarde) da agenda da pessoa dele para escolher (1 a 6)." },
  { href: "/admin/max/boletim", emoji: "📊", titulo: "Boletim do MAX", texto: "O que o MAX fez: clientes atendidos, retornos para a equipe, conversas do site e a avaliação dos clientes." },
  { href: "/admin/max/site", emoji: "🏷️", titulo: "Ofertas e promoções", texto: "Cupom, frete grátis, oferta para fechar agora e promoções por categoria que o MAX usa no site e no WhatsApp. Também o teste de e-mail." },
  { href: "/admin/max/rodizio", emoji: "🔄", titulo: "Rodízio do site", texto: "Quem é a próxima vendedora e para quem foi cada cliente do site (atendeu, transferiu, sem resposta)." },
  { href: "/admin/conversas-site", emoji: "💬", titulo: "Conversas do site", texto: "O que os visitantes perguntam ao MAX na loja, em que página estavam, cupons e propostas." },
  { href: "/admin/max/whatsapp", emoji: "📱", titulo: "MAX no WhatsApp", texto: "Atendente virtual fora do horário, números de teste e as figurinhas animadas do MAX." },
  { href: "/admin/max/ferias", emoji: "🏖️", titulo: "Férias", texto: "Datas das férias coletivas, cupons de férias e o resumo diário." },
  { href: "/admin/max/assistencia", emoji: "🔧", titulo: "Assistência", texto: "O que o MAX pode orientar em problemas de equipamento (base fixa + complemento dos técnicos)." },
  { href: "/admin/mascote", emoji: "🧑‍🏫", titulo: "Treinar o MAX (equipe)", texto: "Como o MAX conversa com a equipe dentro do FRTWhats." },
  { href: "/admin/copiloto", emoji: "🧠", titulo: "Base de conhecimento", texto: "Tudo o que a IA sabe sobre a FRT (sugestões de resposta no chat)." },
]

export default function PainelMax() {
  return (
    <MaxPagina titulo="Painel do MAX" descricao="Tudo do MAX em um lugar: site, WhatsApp, equipe, ofertas, férias e assistência. Escolha o que quer ajustar.">
      <div className="grid gap-3 sm:grid-cols-2">
        {CARTOES.map((c) => (
          <a key={c.href} href={c.href} className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm transition hover:border-emerald-300 hover:shadow">
            <p className="text-[15px] font-semibold text-zinc-900">{c.emoji} {c.titulo}</p>
            <p className="mt-1 text-[12.5px] leading-relaxed text-zinc-500">{c.texto}</p>
          </a>
        ))}
      </div>
    </MaxPagina>
  )
}
