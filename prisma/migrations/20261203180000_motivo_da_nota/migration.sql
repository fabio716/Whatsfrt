-- Pesquisa de satisfação em 3 perguntas (atendente, tempo, resolvido) + mensagem opcional,
-- e classificação do motivo da nota baixa pelo administrador. Só ADICIONA colunas opcionais.
ALTER TABLE "service_sessions"
  ADD COLUMN "ratingTempo" INTEGER,
  ADD COLUMN "resolvido" TEXT,
  ADD COLUMN "pesquisaEtapa" TEXT,
  ADD COLUMN "pesquisaEm" TIMESTAMP(3),
  ADD COLUMN "ratingMotivo" TEXT,
  ADD COLUMN "motivoPor" TEXT;
