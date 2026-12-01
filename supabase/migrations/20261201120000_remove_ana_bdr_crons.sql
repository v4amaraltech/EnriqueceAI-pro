BEGIN;

-- Remoção do código da Ana (BDR IA): desagenda os 4 crons cujas rotas deixam de existir.
-- Só desagenda. Tabelas, funções, triggers, roles, colunas e dados ficam. Idempotente.
DO $$
DECLARE
  v_job text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    RETURN;
  END IF;

  FOR v_job IN
    SELECT jobname FROM cron.job
    WHERE jobname IN (
      'ingest-email-inbox',
      'reconcile-email-reply-intents',
      'reconcile-meeting-requests',
      'bdr-mailbox-health'
    )
  LOOP
    PERFORM cron.unschedule(v_job);
  END LOOP;
END
$$;

COMMIT;
