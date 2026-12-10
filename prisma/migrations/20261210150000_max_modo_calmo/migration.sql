-- MAX em modo calmo (preferência por pessoa). Coluna nova com padrão: nada existente muda.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "maxModoCalmo" BOOLEAN NOT NULL DEFAULT false;
