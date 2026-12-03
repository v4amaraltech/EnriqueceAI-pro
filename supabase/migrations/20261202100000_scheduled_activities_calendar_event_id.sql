-- Retorno guarda o id do evento no Google Agenda do SDR (Fase 3, PR-A).
-- null = sem evento (ainda não criado, SDR sem Google, ou evento já apagado).
-- O id é determinístico ('ret' + id do retorno sem hífens), então recriar nunca duplica.
-- Aplicar ANTES do deploy do código que grava a coluna. RLS e set_updated_at da tabela já cobrem a coluna.
--
-- Como voltar (projeto é forward-only; rodar só com autorização):
--   DROP INDEX IF EXISTS public.idx_scheduled_activities_calendar_to_remove;
--   DROP INDEX IF EXISTS public.idx_scheduled_activities_calendar_missing;
--   ALTER TABLE public.scheduled_activities DROP CONSTRAINT IF EXISTS scheduled_activities_calendar_event_id_chk;
--   ALTER TABLE public.scheduled_activities DROP COLUMN IF EXISTS calendar_event_id;
--   (os eventos que já estão no Google ficam lá; listar antes com o script de órfãos)

BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE public.scheduled_activities
  ADD COLUMN IF NOT EXISTS calendar_event_id text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'scheduled_activities_calendar_event_id_chk'
      AND conrelid = 'public.scheduled_activities'::regclass
  ) THEN
    ALTER TABLE public.scheduled_activities
      ADD CONSTRAINT scheduled_activities_calendar_event_id_chk
      CHECK (calendar_event_id IS NULL OR calendar_event_id ~ '^[a-v0-9]{5,1024}$');
  END IF;
END $$;

-- Fila da rotina: retornos pendentes sem evento.
CREATE INDEX IF NOT EXISTS idx_scheduled_activities_calendar_missing
  ON public.scheduled_activities (scheduled_at)
  WHERE calendar_event_id IS NULL AND status = 'pending' AND kind = 'return';

-- Fila da rotina: cancelados que ainda têm evento.
CREATE INDEX IF NOT EXISTS idx_scheduled_activities_calendar_to_remove
  ON public.scheduled_activities (updated_at)
  WHERE calendar_event_id IS NOT NULL AND status = 'cancelled';

COMMENT ON COLUMN public.scheduled_activities.calendar_event_id IS
  'Id do evento no Google Agenda do SDR (user_id). null = sem evento. Determinístico: ret + id sem hífens.';

COMMIT;
