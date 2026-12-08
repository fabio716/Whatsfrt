# Mapa do Projeto — Whatsfrt (FRTWHATS)
> A IA lê ESTE arquivo em vez de vasculhar o projeto. Mantenha curto.

## O que é
Central de atendimento WhatsApp da FRT: URA (menu automático), fila, chats, transmissões. Next.js 16 + Prisma 7 (Postgres) + Redis.

## Rodar
`npm run dev`

## Telas (painel) — `src/app/admin/<tela>/`
chats, fila, contatos, dashboard, metrics, equipe-ao-vivo, transmissao, ura, ura-motor, users, avaliacoes, importar, connect, manual. Login: `src/app/login/`.

## API — `src/app/api/<rota>/`
| Rota | Para quê |
|---|---|
| `webhooks/`, `whatsapp/` | entrada de mensagens do WhatsApp |
| `messages/`, `media/` | enviar/ler mensagens e mídia |
| `queue/` | fila de atendimento |
| `broadcast/` | transmissões/campanhas |
| `contacts/`, `clientes/` | contatos |
| `auth/`, `me/` | login/sessão |
| `sse/` | tempo real |
| `admin/`, `services/`, `health/` | admin/diversos |
| `integracao/enviar` | aviso de texto chamado pelo sistema FRT web (agenda do técnico); chave `INTEGRACAO_CHAVE` no cabeçalho `x-chave-integracao` |

## Lógica
- URA (motor do menu): `src/lib/ura/` (nós em `src/lib/ura/nodes/`)
- Confiabilidade/reenvio: `src/lib/reliability/`
- Componentes: `src/components/admin/`

## Banco — `prisma/schema.prisma` (Postgres)
User, Contact, ServiceSession, Message, UraConfig, UraMenuOption, UraSession, BusinessHour, Campaign, CampaignLog, Cooperative, Territory, NightOffer.

## Docs da URA (ler só se o assunto for URA)
`ARQUITETURA_URA.md`, `URA_ESTRUTURA.md`.
