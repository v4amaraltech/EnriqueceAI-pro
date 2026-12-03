-- Corrige o CHECK de scheduled_activities.calendar_event_id (20261202100000): o Postgres só aceita repetição de
-- regex até 255, então '{5,1024}' dava erro em TODA gravação do id. O tamanho passa a ser conferido com char_length.
-- Já aplicada em produção; aqui para o repositório ficar igual ao banco. Idempotente.

BEGIN;

ALTER TABLE public.scheduled_activities DROP CONSTRAINT IF EXISTS scheduled_activities_calendar_event_id_chk;

ALTER TABLE public.scheduled_activities ADD CONSTRAINT scheduled_activities_calendar_event_id_chk
  CHECK (calendar_event_id IS NULL OR (calendar_event_id ~ '^[a-v0-9]+$' AND char_length(calendar_event_id) BETWEEN 5 AND 1024));

COMMIT;
