-- Cutover: app host app.enriqueceai.com.br → enriqueceai.v4companyamaral.com
-- and platform Resend sender noreply@enriqueceai.com.br → noreply@v4companyamaral.com.
-- Does not edit older migrations; CREATE OR REPLACE / UPDATE only.

BEGIN;

-- =============================================================================
-- uptime_send_alert: same body as 20261019130000, only the Resend "from" changes
-- =============================================================================

CREATE OR REPLACE FUNCTION public.uptime_send_alert(
  p_monitor public.uptime_monitors,
  p_kind    TEXT,            -- 'down' | 'reminder' | 'recovered'
  p_error   TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_now         TIMESTAMPTZ := clock_timestamp();
  v_since_brt   TEXT := to_char(coalesce(p_monitor.down_since, v_now) AT TIME ZONE 'America/Sao_Paulo', 'DD/MM HH24:MI');
  v_now_brt     TEXT := to_char(v_now AT TIME ZONE 'America/Sao_Paulo', 'DD/MM HH24:MI');
  v_down_for    TEXT;
  v_host        TEXT := regexp_replace(p_monitor.url, '^https?://([^/]+).*$', '\1');
  v_subject     TEXT;
  v_title       TEXT;
  v_body        TEXT;
  v_html        TEXT;
  v_emails      TEXT[];
  v_api_key     TEXT;
  v_resp        extensions.http_response;
  v_email       JSONB;
  v_bell        JSONB;
  v_bell_count  INTEGER := 0;
  v_text_error  TEXT := coalesce(p_error, 'sem detalhe');
BEGIN
  v_down_for := CASE
    WHEN p_monitor.down_since IS NULL THEN NULL
    ELSE (extract(epoch FROM (v_now - p_monitor.down_since)) / 60)::integer || ' min'
  END;

  IF p_kind = 'recovered' THEN
    v_subject := '🟢 EnriqueceAI voltou — ' || v_host || ' (ficou fora ' || coalesce(v_down_for, '?') || ')';
    v_title   := 'EnriqueceAI voltou ao ar';
    v_body    := v_host || ' respondeu de novo às ' || v_now_brt || ' (BRT). Ficou fora desde ' || v_since_brt
                 || ' (' || coalesce(v_down_for, '?') || ').';
  ELSIF p_kind = 'reminder' THEN
    v_subject := '🔴 EnriqueceAI AINDA fora do ar — ' || v_host || ' (' || coalesce(v_down_for, '?') || ')';
    v_title   := 'EnriqueceAI continua fora do ar';
    v_body    := v_host || ' segue sem responder desde ' || v_since_brt || ' (BRT), há ' || coalesce(v_down_for, '?')
                 || '. Último erro: ' || v_text_error || '.';
  ELSE
    v_subject := '🔴 EnriqueceAI FORA DO AR — ' || v_host;
    v_title   := 'EnriqueceAI fora do ar';
    v_body    := v_host || ' parou de responder às ' || v_since_brt || ' (BRT): ' || v_text_error
                 || '. Verificado de fora do servidor (' || p_monitor.failure_threshold || ' rodadas seguidas).';
  END IF;

  v_html := '<p>' || v_body || '</p>'
         || '<p><b>URL:</b> ' || p_monitor.url || '</p>'
         || CASE WHEN p_kind = 'recovered' THEN ''
            ELSE '<p><b>Como checar:</b><br>'
              || '1. <code>curl -s ' || p_monitor.url || '</code> (523 = origem fora; 200 = ok)<br>'
              || '2. Painel Coolify: https://painel.v4companyamaral.com<br>'
              || '3. <code>ssh vps-cerebro ''uptime; last -x reboot | head -3; docker ps -a --filter status=exited''</code><br>'
              || '4. Status da Contabo: https://contabo-status.com</p>'
            END
         || '<p style="color:#888;font-size:12px">Monitor externo (Supabase pg_cron <code>uptime-monitor</code>, a cada 2 min). '
         || 'Histórico: tabela <code>uptime_checks</code>.</p>';

  v_emails := p_monitor.alert_emails;
  IF v_emails IS NULL OR cardinality(v_emails) = 0 THEN
    SELECT array_agg(DISTINCT u.email) INTO v_emails
    FROM public.organization_members m
    JOIN auth.users u ON u.id = m.user_id
    WHERE m.org_id = p_monitor.notify_org_id
      AND m.role = 'manager'
      AND m.status = 'active'
      AND u.email IS NOT NULL;
  END IF;

  SELECT decrypted_secret INTO v_api_key
  FROM vault.decrypted_secrets
  WHERE name = 'resend_api_key'
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_api_key IS NULL THEN
    v_email := jsonb_build_object('sent', false, 'error', 'segredo resend_api_key não existe no Vault');
  ELSIF v_emails IS NULL OR cardinality(v_emails) = 0 THEN
    v_email := jsonb_build_object('sent', false, 'error', 'nenhum destinatário (alert_emails nulo e org sem gestor com e-mail)');
  ELSE
    BEGIN
      SELECT * INTO v_resp FROM extensions.http((
        'POST'::extensions.http_method,
        'https://api.resend.com/emails',
        ARRAY[extensions.http_header('Authorization', 'Bearer ' || v_api_key)],
        'application/json',
        jsonb_build_object(
          'from', 'EnriqueceAI <noreply@v4companyamaral.com>',
          'to', to_jsonb(v_emails),
          'subject', v_subject,
          'html', v_html
        )::text
      )::extensions.http_request);
      v_email := jsonb_build_object(
        'sent', v_resp.status BETWEEN 200 AND 299,
        'status', v_resp.status,
        'to_count', cardinality(v_emails),
        'response', left(coalesce(v_resp.content, ''), 200)
      );
    EXCEPTION WHEN OTHERS THEN
      v_email := jsonb_build_object('sent', false, 'to_count', cardinality(v_emails), 'error', left(SQLERRM, 300));
    END;
  END IF;

  BEGIN
    IF p_monitor.notify_org_id IS NOT NULL THEN
      INSERT INTO public.notifications (org_id, user_id, type, title, body, resource_type, resource_id, metadata)
      SELECT m.org_id, m.user_id, 'integration_error'::public.notification_type, v_title, v_body,
             'uptime', p_monitor.id,
             jsonb_build_object('kind', p_kind, 'monitor', p_monitor.name, 'url', p_monitor.url,
                                'down_since', p_monitor.down_since, 'error', p_error)
      FROM public.organization_members m
      WHERE m.org_id = p_monitor.notify_org_id
        AND m.role = 'manager'
        AND m.status = 'active';
      GET DIAGNOSTICS v_bell_count = ROW_COUNT;
    END IF;
    v_bell := jsonb_build_object('count', v_bell_count);
  EXCEPTION WHEN OTHERS THEN
    v_bell := jsonb_build_object('count', 0, 'error', left(SQLERRM, 300));
  END;

  RETURN jsonb_build_object('kind', p_kind, 'subject', v_subject, 'email', v_email, 'bell', v_bell);
END;
$$;

REVOKE ALL ON FUNCTION public.uptime_send_alert(public.uptime_monitors, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

-- Probe the new host (old URL keeps working until DNS is dropped).
UPDATE public.uptime_monitors
SET url = 'https://enriqueceai.v4companyamaral.com/api/version'
WHERE name = 'enriqueceai-app'
  AND url = 'https://app.enriqueceai.com.br/api/version';

-- pg_cron jobs that POST to the app: rewrite host, keep Authorization tokens.
UPDATE cron.job
SET command = replace(
  command,
  'https://app.enriqueceai.com.br',
  'https://enriqueceai.v4companyamaral.com'
)
WHERE command LIKE '%https://app.enriqueceai.com.br%';

COMMIT;
