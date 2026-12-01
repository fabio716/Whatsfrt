-- Modo férias coletivas (02/12/2026). Só ACRESCENTA colunas.
ALTER TABLE "atendente_virtual_config" ADD COLUMN "feriasInicio" TIMESTAMP(3),
ADD COLUMN "feriasVolta" TIMESTAMP(3),
ADD COLUMN "feriasCupons" TEXT NOT NULL DEFAULT '',
ADD COLUMN "feriasResumo" BOOLEAN NOT NULL DEFAULT true;
