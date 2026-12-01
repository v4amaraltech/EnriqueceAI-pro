-- Modo teste de cadência (story cadencia-modo-teste): os motores automáticos só enviam
-- para e-mails de membros ativos e números das instâncias de WhatsApp da própria org.
-- Aplicar ANTES de publicar o código; somente com aprovação.
BEGIN;

ALTER TABLE public.cadences
  ADD COLUMN IF NOT EXISTS test_mode boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.cadences.test_mode IS
  'Cadência de teste: o envio automático só sai para contatos da própria equipe.';

COMMIT;
