-- E-mail só para avisos (separado do login). Coluna nova e opcional: nada existente muda.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "emailAvisos" TEXT;
