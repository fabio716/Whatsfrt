-- Transmissão com aprovação do administrador e previsão de custo (API oficial da Meta).
-- Só ACRESCENTA: dois estados novos e colunas opcionais. Nada é apagado.
ALTER TYPE "CampaignStatus" ADD VALUE IF NOT EXISTS 'AWAITING_APPROVAL';
ALTER TYPE "CampaignStatus" ADD VALUE IF NOT EXISTS 'REJECTED';

ALTER TABLE "campaigns"
  ADD COLUMN IF NOT EXISTS "templateName" TEXT,
  ADD COLUMN IF NOT EXISTS "templateLang" TEXT,
  ADD COLUMN IF NOT EXISTS "templateCategory" TEXT,
  ADD COLUMN IF NOT EXISTS "templateParams" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "estimatedCostUsd" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "approvedById" TEXT,
  ADD COLUMN IF NOT EXISTS "approvedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "rejectionReason" TEXT;
