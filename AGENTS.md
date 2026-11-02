<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

> Economia: leia na pasta de docs do Next SÓ o guia da API que vai usar (busque pelo nome), nunca a pasta inteira.

# Modo Econômico — regras obrigatórias

Objetivo: resolver o pedido gastando o MÍNIMO de tokens. Cada arquivo lido e cada linha escrita custa crédito.

## Leitura
- Leia PRIMEIRO o `MAPA_DO_PROJETO.md`. NÃO explore o projeto inteiro.
- Arquivo/rota citado → vá direto nele. Prefira buscar pelo nome a abrir arquivos inteiros.
- NUNCA ler: `node_modules/` (exceto o guia citado acima), `.next/`, `package-lock.json`, `*.log`, `.env*`, relatórios `.md` (CHECKPOINT_*, DEPLOY*) a menos que pedido.

## Banco de dados
- Schema: `prisma/schema.prisma` (Postgres). Busque só o `model X` necessário.
- Nunca `SELECT *` sem `LIMIT 5`.

## Edição
- Altere SÓ as linhas necessárias. Nunca reescreva arquivo/função inteira se uma troca pontual resolve.
- Não refatore nem renomeie sem pedido. Não crie relatórios `.md` novos.

## Resposta
- Curta e direta. Mostre só o trecho alterado.
- Falta informação → UMA pergunta curta.
- Precisa ler mais de ~5 arquivos → plano curto antes.
- Criou rota/módulo novo → 1 linha no `MAPA_DO_PROJETO.md`.
