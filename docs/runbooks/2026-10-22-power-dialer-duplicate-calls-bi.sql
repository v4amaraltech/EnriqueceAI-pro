-- =============================================================================
-- Limpeza no BI do Sales Hub: cópias das ligações duplicadas do Power Dialer
-- Projeto Supabase: ejxlbbbjyexsoltsxiqq (warehouse V4 Sales)
-- Preparado em 22/10/2026 · EXECUTADO em 22/10/2026 com aprovação do Vini
--   Conferência: 25 power_dialer restantes · 520 realizadas removidas ·
--   0 conectadas alteradas · 0 cópias restantes · backups 520 + 22 linhas
--   (RLS, sem grants públicos) · os 11 meses-SDR bateram com o previsto.
-- Continuação de: docs/runbooks/2026-10-22-power-dialer-duplicate-calls.sql
-- (executado no Enriquece em 22/10/2026)
-- =============================================================================
--
-- CONTEXTO
--   O n8n "Sync Calls" copia `calls` do Enriquece para `call_logs` (chave:
--   metadata.api4com_call_id ou o id da ligação) e reconta pdi_monthly_goals só
--   nos meses que chegam no envio. O sync é só de inserção: as 520 linhas
--   apagadas no Enriquece continuam aqui como cópias (ramal='power_dialer').
--
-- LEVANTAMENTO (22/10/2026, só leitura)
--   - 545 cópias com ramal='power_dialer': 520 = exatamente as apagadas no
--     Enriquece; 25 = linhas que FICARAM no Enriquece (sem ligação real) — ficam.
--   - Nenhuma das 520 é "conectada" → só ligacoes_realizadas muda;
--     ligacoes_conectadas é recontada pela mesma regra e não deve mudar.
--   - 2 SDRs, 11 meses-SDR (mai a out/2026). Hoje a meta bate 100% com a
--     contagem de call_logs em todos os 11 (mesma conta do sync, fuso UTC).
--   - Ligação de 9 s (225767cc…): o sync de 22/10 08:00 UTC já trouxe 0 s —
--     nada a fazer aqui.
--   - Gatilho trg_sync_closer_taxa_conversao (pdi_monthly_goals): só age para
--     membros 'closer'; os 2 são SDRs.
--   - Painéis (get_dashboard_gestor, get_sdr_team_stats, get_weekly_breakdown,
--     sync_health) leem call_logs ao vivo: corrigem sozinhos.
--
--   Antes → depois (ligacoes_realizadas):
--     Guilherme Marques  mai 1170→1169 · jun 921→902 · jul 1896→1886 ·
--                        ago 2132→2070 · set 2133→2119 · out 1402→1371
--     Ismael Dobelin     mai 1562→1557 · jun 1868→1858 · jul 2317→1983 ·
--                        ago 1865→1832 · set 2076→2075
--     Total removido: 520
-- =============================================================================

BEGIN;

-- As 32 linhas power_dialer que continuam no Enriquece (não apagar as cópias delas)
CREATE TEMP TABLE _kept (id text PRIMARY KEY) ON COMMIT DROP;
INSERT INTO _kept (id) VALUES
 ('0752ddb2-d0d8-4251-98d4-7b3cd39c39b4'),('0802e80b-394c-4a2b-9e4f-1d5015133dfd'),('1276a176-0a2f-4862-8475-165eb87da73a'),
 ('13f89b2f-7c5c-4e3c-a3af-9249939117eb'),('1f50f8cc-a143-469a-96a3-4b69f55ba402'),('23d5bb8f-f7f9-4209-a727-f3adeba0c11a'),
 ('256f1a1f-9afd-4b52-913f-cac208487d31'),('2cbb2418-6eb5-450f-a59a-b92fe91cc66e'),('35241dcc-a818-4fa8-98e2-b6558f8f078f'),
 ('411a927b-9262-449e-a83c-a02d218ca826'),('46af42a2-73c8-409d-b52b-35479f5ac90b'),('48cd6283-d62f-47a3-8429-c14b5773501e'),
 ('5def9d9d-ebdf-4ed1-8534-7df3dbefa02e'),('78c4e9db-96cc-4ee5-9593-3063d47d8b7b'),('820367e3-f300-4f7a-9d46-9724ae52dd2d'),
 ('820d4117-6359-45c0-ac04-11619539159e'),('824f29e7-65e4-4e1e-95af-5f36ca469e54'),('8372ce62-322d-4a68-9a69-7d1a5d599733'),
 ('840c96d1-8703-4925-9265-f41fde1d03d2'),('844dedc8-8dae-4e41-8b44-a8b5d7fb9d57'),('8a2b3aac-d00a-4bd1-a26d-da6c2abb11cb'),
 ('8a3e16e6-58c0-4a15-ac4c-5522a640c24c'),('8e302593-1d44-4564-9097-1f7faa765fc1'),('980a35aa-6a10-46a2-96f0-6d338ae10ee4'),
 ('9ff1a246-3797-4fb4-b94e-c4aaff73b715'),('a2415525-e870-4ecd-add7-a67b35f9473e'),('bba2a27c-803a-4869-8986-2438b405bd39'),
 ('c60aea8d-53f4-4cfc-b8b9-751cf397f2c9'),('d4faa4f4-c4fd-42a3-81e7-076333f59d51'),('d95e9ee1-006d-4a75-b491-2300f2e2a79c'),
 ('f54a7066-b5c3-4c54-aa55-ac424343b7b0'),('fc31cc65-b946-43e6-8588-180a22e7c5eb');

CREATE TEMP TABLE _del ON COMMIT DROP AS
SELECT cl.* FROM public.call_logs cl
WHERE cl.ramal = 'power_dialer' AND cl.api4com_call_id NOT IN (SELECT id FROM _kept);

-- Meses-SDR afetados (mesma conta do sync: EXTRACT em timestamptz, sessão UTC)
CREATE TEMP TABLE _alvo ON COMMIT DROP AS
SELECT DISTINCT member_id, EXTRACT(YEAR FROM started_at)::int AS y, EXTRACT(MONTH FROM started_at)::int AS m
FROM _del;

-- Trava: aborta se o retrato mudou desde o levantamento
DO $$
BEGIN
  IF current_setting('TimeZone') <> 'UTC' THEN
    RAISE EXCEPTION 'Sessão fora de UTC (%): a recontagem mensal mudaria de mês', current_setting('TimeZone');
  END IF;
  IF (SELECT count(*) FROM _kept) <> 32 THEN RAISE EXCEPTION 'Lista de mantidas incompleta'; END IF;
  IF (SELECT count(*) FROM _del) <> 520 THEN
    RAISE EXCEPTION 'Cópias a apagar mudaram: % (esperado 520)', (SELECT count(*) FROM _del);
  END IF;
  IF EXISTS (SELECT 1 FROM _del WHERE connected) THEN RAISE EXCEPTION 'Há cópia conectada: revisar'; END IF;
  IF (SELECT count(*) FROM _alvo) <> 11 THEN
    RAISE EXCEPTION 'Meses-SDR mudaram: % (esperado 11)', (SELECT count(*) FROM _alvo);
  END IF;
END $$;

-- Backups ----------------------------------------------------------------------
CREATE TABLE public._bkp_pd_call_logs_20261022 AS SELECT * FROM _del;
CREATE TABLE public._bkp_pd_goals_20261022 AS
  SELECT g.* FROM public.pdi_monthly_goals g
  JOIN _alvo a ON a.member_id = g.member_id AND a.y = g.year AND a.m = g.month
  WHERE g.indicator_key IN ('ligacoes_realizadas', 'ligacoes_conectadas');
ALTER TABLE public._bkp_pd_call_logs_20261022 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._bkp_pd_goals_20261022 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bkp_pd_call_logs_20261022 FROM anon, authenticated;
REVOKE ALL ON public._bkp_pd_goals_20261022 FROM anon, authenticated;

-- Apagar as cópias ---------------------------------------------------------------
DELETE FROM public.call_logs WHERE id IN (SELECT id FROM _del);

-- Recontar as metas dos meses-SDR afetados (mesma regra do sync) ----------------
UPDATE public.pdi_monthly_goals g
SET actual_value = sub.v, updated_at = now()
FROM (
  SELECT a.member_id, a.y, a.m, ind.k,
    CASE WHEN ind.k = 'ligacoes_realizadas'
         THEN (SELECT count(*) FROM public.call_logs cl
               WHERE cl.member_id = a.member_id
                 AND EXTRACT(YEAR FROM cl.started_at)::int = a.y
                 AND EXTRACT(MONTH FROM cl.started_at)::int = a.m)
         ELSE (SELECT count(*) FROM public.call_logs cl
               WHERE cl.member_id = a.member_id
                 AND EXTRACT(YEAR FROM cl.started_at)::int = a.y
                 AND EXTRACT(MONTH FROM cl.started_at)::int = a.m
                 AND cl.connected = true)
    END::numeric AS v
  FROM _alvo a
  CROSS JOIN (VALUES ('ligacoes_realizadas'), ('ligacoes_conectadas')) AS ind(k)
) sub
WHERE g.member_id = sub.member_id AND g.year = sub.y AND g.month = sub.m AND g.indicator_key = sub.k;

-- Conferência (esperado: 25 · 520 · 0 · 0)
SELECT
  (SELECT count(*) FROM public.call_logs WHERE ramal = 'power_dialer') AS power_dialer_restantes,
  (SELECT sum(b.actual_value) - sum(g.actual_value)
     FROM public._bkp_pd_goals_20261022 b
     JOIN public.pdi_monthly_goals g ON g.id = b.id
    WHERE b.indicator_key = 'ligacoes_realizadas') AS realizadas_removidas,
  (SELECT count(*) FROM public._bkp_pd_goals_20261022 b
     JOIN public.pdi_monthly_goals g ON g.id = b.id
    WHERE b.indicator_key = 'ligacoes_conectadas' AND b.actual_value <> g.actual_value) AS conectadas_alteradas,
  (SELECT count(*) FROM public.call_logs WHERE id IN (SELECT id FROM public._bkp_pd_call_logs_20261022)) AS copias_restantes;

COMMIT;

-- =============================================================================
-- DESFAZER (se precisar)
-- =============================================================================
-- BEGIN;
-- INSERT INTO public.call_logs SELECT * FROM public._bkp_pd_call_logs_20261022;
-- UPDATE public.pdi_monthly_goals g SET actual_value = b.actual_value, updated_at = now()
--   FROM public._bkp_pd_goals_20261022 b WHERE g.id = b.id;
-- COMMIT;
