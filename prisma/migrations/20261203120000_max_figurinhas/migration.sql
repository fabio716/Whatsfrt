-- MAX: figurinhas do assistente virtual. Só ADICIONA (colunas com padrão e uma tabela nova).
ALTER TABLE "atendente_virtual_config"
  ADD COLUMN "maxAtivo" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "maxNumerosTeste" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "maxPorConversa" INTEGER NOT NULL DEFAULT 3,
  ADD COLUMN "maxConfig" JSONB NOT NULL DEFAULT '{}';

CREATE TABLE "max_figurinha_envios" (
  "id" TEXT NOT NULL,
  "contactId" TEXT NOT NULL,
  "expressao" TEXT NOT NULL,
  "animada" BOOLEAN NOT NULL DEFAULT false,
  "respostaId" TEXT NOT NULL,
  "pedidoId" TEXT,
  "estado" TEXT NOT NULL DEFAULT 'RESERVADA',
  "messageId" TEXT,
  "providerMessageId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "max_figurinha_envios_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "max_figurinha_envios_respostaId_key" ON "max_figurinha_envios"("respostaId");
CREATE UNIQUE INDEX "max_figurinha_envios_pedidoId_key" ON "max_figurinha_envios"("pedidoId");
CREATE INDEX "max_figurinha_envios_contactId_createdAt_idx" ON "max_figurinha_envios"("contactId", "createdAt");
