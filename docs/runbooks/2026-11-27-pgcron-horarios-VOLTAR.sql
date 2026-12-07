-- VOLTAR ao estado de 27/11/2026 (NÃO EXECUTADO). Rodar como postgres.
BEGIN;
SELECT cron.alter_job(job_id := 11, schedule := '*/10 * * * *') FROM cron.job WHERE jobid = 11 AND jobname = 'check-email-replies';
SELECT cron.alter_job(job_id := 12, schedule := '*/5 11-20 * * 1-5') FROM cron.job WHERE jobid = 12 AND jobname = 'execute-cadence-steps';
SELECT cron.alter_job(job_id := 24, schedule := '0 3 * * *') FROM cron.job WHERE jobid = 24 AND jobname = 'cleanup-provider-events';
SELECT cron.alter_job(job_id := 27, schedule := '*/5 * * * *') FROM cron.job WHERE jobid = 27 AND jobname = 'process-pending-transcriptions';
SELECT cron.alter_job(job_id := 28, schedule := '*/15 * * * *') FROM cron.job WHERE jobid = 28 AND jobname = 'recover-missing-recordings';
SELECT cron.alter_job(job_id := 30, schedule := '*/5 * * * *') FROM cron.job WHERE jobid = 30 AND jobname = 'activity-reminders';
SELECT cron.alter_job(job_id := 32, schedule := '*/30 * * * *') FROM cron.job WHERE jobid = 32 AND jobname = 'whatsapp-health-check';
SELECT cron.alter_job(job_id := 36, schedule := '*/20 * * * *') FROM cron.job WHERE jobid = 36 AND jobname = 'evolution-cleanup';
SELECT cron.alter_job(job_id := 37, schedule := '*/30 * * * *') FROM cron.job WHERE jobid = 37 AND jobname = 'sync-crm';
SELECT cron.alter_job(job_id := 45, schedule := '0 11 * * *') FROM cron.job WHERE jobid = 45 AND jobname = 'check-google-connections';
SELECT cron.alter_job(job_id := 46, schedule := '0 * * * *') FROM cron.job WHERE jobid = 46 AND jobname = 'reconcile-api4com-calls';
SELECT cron.alter_job(job_id := 47, schedule := '0 */2 * * *') FROM cron.job WHERE jobid = 47 AND jobname = 'health-check-workers';
SELECT cron.alter_job(job_id := 48, schedule := '*/10 * * * *') FROM cron.job WHERE jobid = 48 AND jobname = 'reap-stuck-imports';
SELECT cron.alter_job(job_id := 49, schedule := '*/30 * * * *') FROM cron.job WHERE jobid = 49 AND jobname = 'back-associate-api4com-webhooks';
SELECT cron.alter_job(job_id := 50, schedule := '*/15 * * * *') FROM cron.job WHERE jobid = 50 AND jobname = 'persist-pending-recordings';
SELECT cron.alter_job(job_id := 52, schedule := '0 11 * * 1-5') FROM cron.job WHERE jobid = 52 AND jobname = 'meeting-outcome-check';
SELECT cron.alter_job(job_id := 53, schedule := '*/15 * * * *') FROM cron.job WHERE jobid = 53 AND jobname = 'meeting-reminders';
SELECT cron.alter_job(job_id := 56, schedule := '0 * * * *') FROM cron.job WHERE jobid = 56 AND jobname = 'meeting-webhook-dispatch';
SELECT cron.alter_job(job_id := 59, schedule := '0 12 * * 1-5') FROM cron.job WHERE jobid = 59 AND jobname = 'cadence-limbo-alert';
SELECT cron.alter_job(job_id := 60, schedule := '*/5 * * * *') FROM cron.job WHERE jobid = 60 AND jobname = 'ingest-email-inbox';
SELECT cron.alter_job(job_id := 61, schedule := '*/10 * * * *') FROM cron.job WHERE jobid = 61 AND jobname = 'reconcile-email-reply-intents';
SELECT cron.alter_job(job_id := 62, schedule := '*/15 * * * *') FROM cron.job WHERE jobid = 62 AND jobname = 'reconcile-meeting-requests';
SELECT cron.alter_job(job_id := 65, schedule := '0 11 * * 1-5') FROM cron.job WHERE jobid = 65 AND jobname = 'consentimento_alimentar_inbound';
SELECT cron.alter_job(job_id := 66, schedule := '*/2 * * * *') FROM cron.job WHERE jobid = 66 AND jobname = 'uptime-monitor';
SELECT cron.alter_job(job_id := 68, schedule := '*/15 * * * *') FROM cron.job WHERE jobid = 68 AND jobname = 'process-pending-transcription-engine';

-- Tira o timeout que o APLICAR colocou (só o trecho exato).
SELECT jobid, jobname, cron.alter_job(job_id := jobid, command := replace(command, ', timeout_milliseconds := 15000', ''))
FROM cron.job WHERE command LIKE '%, timeout_milliseconds := 15000%';
SELECT jobid, jobname, schedule, (command ILIKE '%timeout_milliseconds%') AS ainda_tem_timeout FROM cron.job ORDER BY jobid;
COMMIT;
