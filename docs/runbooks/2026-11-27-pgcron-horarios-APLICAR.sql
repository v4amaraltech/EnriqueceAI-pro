-- APLICAR: novos horários do pg_cron + timeout 15 s nas chamadas HTTP (APLICADO em 27/11/2026 12:42 BRT, com OK do Vini)
-- Projeto dhkmonctyoaenejemkrt. cron.timezone = GMT (UTC). Rodar como postgres. Nenhum segredo aqui: o command é alterado DENTRO do banco.
BEGIN;
-- Trava: aborta se algum command HTTP fugir do formato esperado (exatamente um '::jsonb' seguido de ')' no fim).
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE command ILIKE '%net.http_post%' AND command NOT ILIKE '%timeout_milliseconds%'
             AND ((length(command)-length(replace(command,'::jsonb','')))/7 <> 1 OR command !~ '::jsonb\s*\)\s*;\s*$')) THEN
    RAISE EXCEPTION 'formato de command inesperado; nada alterado';
  END IF;
END $$;

-- 1) Horários (mesma frequência; só muda o minuto). Confere jobid + jobname.
SELECT cron.alter_job(job_id := 11, schedule := '3-59/10 * * * *') FROM cron.job WHERE jobid = 11 AND jobname = 'check-email-replies';  -- antes: */10 * * * *
SELECT cron.alter_job(job_id := 12, schedule := '4-59/5 11-20 * * 1-5') FROM cron.job WHERE jobid = 12 AND jobname = 'execute-cadence-steps';  -- antes: */5 11-20 * * 1-5
SELECT cron.alter_job(job_id := 24, schedule := '10 3 * * *') FROM cron.job WHERE jobid = 24 AND jobname = 'cleanup-provider-events';  -- antes: 0 3 * * *
SELECT cron.alter_job(job_id := 27, schedule := '2-59/5 * * * *') FROM cron.job WHERE jobid = 27 AND jobname = 'process-pending-transcriptions';  -- antes: */5 * * * *
SELECT cron.alter_job(job_id := 28, schedule := '11-59/15 * * * *') FROM cron.job WHERE jobid = 28 AND jobname = 'recover-missing-recordings';  -- antes: */15 * * * *
SELECT cron.alter_job(job_id := 30, schedule := '0-59/5 * * * *') FROM cron.job WHERE jobid = 30 AND jobname = 'activity-reminders';  -- antes: */5 * * * *
SELECT cron.alter_job(job_id := 32, schedule := '12,42 * * * *') FROM cron.job WHERE jobid = 32 AND jobname = 'whatsapp-health-check';  -- antes: */30 * * * *
SELECT cron.alter_job(job_id := 36, schedule := '16-59/20 * * * *') FROM cron.job WHERE jobid = 36 AND jobname = 'evolution-cleanup';  -- antes: */20 * * * *
SELECT cron.alter_job(job_id := 37, schedule := '8,38 * * * *') FROM cron.job WHERE jobid = 37 AND jobname = 'sync-crm';  -- antes: */30 * * * *
SELECT cron.alter_job(job_id := 45, schedule := '2 11 * * *') FROM cron.job WHERE jobid = 45 AND jobname = 'check-google-connections';  -- antes: 0 11 * * *
SELECT cron.alter_job(job_id := 46, schedule := '7 * * * *') FROM cron.job WHERE jobid = 46 AND jobname = 'reconcile-api4com-calls';  -- antes: 0 * * * *
SELECT cron.alter_job(job_id := 47, schedule := '25 */2 * * *') FROM cron.job WHERE jobid = 47 AND jobname = 'health-check-workers';  -- antes: 0 */2 * * *
SELECT cron.alter_job(job_id := 48, schedule := '9-59/10 * * * *') FROM cron.job WHERE jobid = 48 AND jobname = 'reap-stuck-imports';  -- antes: */10 * * * *
SELECT cron.alter_job(job_id := 49, schedule := '23,53 * * * *') FROM cron.job WHERE jobid = 49 AND jobname = 'back-associate-api4com-webhooks';  -- antes: */30 * * * *
SELECT cron.alter_job(job_id := 50, schedule := '6-59/15 * * * *') FROM cron.job WHERE jobid = 50 AND jobname = 'persist-pending-recordings';  -- antes: */15 * * * *
SELECT cron.alter_job(job_id := 52, schedule := '4 11 * * 1-5') FROM cron.job WHERE jobid = 52 AND jobname = 'meeting-outcome-check';  -- antes: 0 11 * * 1-5
SELECT cron.alter_job(job_id := 53, schedule := '14-59/15 * * * *') FROM cron.job WHERE jobid = 53 AND jobname = 'meeting-reminders';  -- antes: */15 * * * *
SELECT cron.alter_job(job_id := 56, schedule := '1 * * * *') FROM cron.job WHERE jobid = 56 AND jobname = 'meeting-webhook-dispatch';  -- antes: 0 * * * *
SELECT cron.alter_job(job_id := 59, schedule := '6 12 * * 1-5') FROM cron.job WHERE jobid = 59 AND jobname = 'cadence-limbo-alert';  -- antes: 0 12 * * 1-5
SELECT cron.alter_job(job_id := 60, schedule := '1-59/5 * * * *') FROM cron.job WHERE jobid = 60 AND jobname = 'ingest-email-inbox';  -- antes: */5 * * * *
SELECT cron.alter_job(job_id := 61, schedule := '8-59/10 * * * *') FROM cron.job WHERE jobid = 61 AND jobname = 'reconcile-email-reply-intents';  -- antes: */10 * * * *
SELECT cron.alter_job(job_id := 62, schedule := '13-59/15 * * * *') FROM cron.job WHERE jobid = 62 AND jobname = 'reconcile-meeting-requests';  -- antes: */15 * * * *
SELECT cron.alter_job(job_id := 65, schedule := '10 11 * * 1-5') FROM cron.job WHERE jobid = 65 AND jobname = 'consentimento_alimentar_inbound';  -- antes: 0 11 * * 1-5
SELECT cron.alter_job(job_id := 66, schedule := '1-59/2 * * * *') FROM cron.job WHERE jobid = 66 AND jobname = 'uptime-monitor';  -- antes: */2 * * * *
SELECT cron.alter_job(job_id := 68, schedule := '10-59/15 * * * *') FROM cron.job WHERE jobid = 68 AND jobname = 'process-pending-transcription-engine';  -- antes: */15 * * * *

-- 2) Timeout 15 s (padrão do pg_net é 5 s) em todas as net.http_post que ainda não têm timeout. Idempotente.
SELECT jobid, jobname, cron.alter_job(job_id := jobid, command := regexp_replace(command, '::jsonb(\s*)\)', '::jsonb, timeout_milliseconds := 15000\1)'))
FROM cron.job WHERE command ILIKE '%net.http_post%' AND command NOT ILIKE '%timeout_milliseconds%';

-- Conferência (sem imprimir command):
SELECT jobid, jobname, schedule, (regexp_match(command, 'timeout_milliseconds := ([0-9]+)'))[1] AS timeout_ms FROM cron.job ORDER BY jobid;
COMMIT;
