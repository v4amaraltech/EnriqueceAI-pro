-- =============================================================================
-- Limpeza: linhas duplicadas do Power Dialer + duração falsa de 9 s
-- Projeto Supabase: dhkmonctyoaenejemkrt (Enriquece) — org V4 Company Amaral
-- Preparado em 22/10/2026 · EXECUTADO em 22/10/2026 com aprovação do Vini
--   1ª tentativa abortou na chave única uq_interactions_sent_step_lead_real
--   (nada gravado); ordem corrigida (duplicadas saem antes de copiar a etapa).
--   Conferência: 32 power_dialer restantes · 0 duplicadas restantes · 2 notas
--   copiadas · 276 etapas copiadas · 481 interações reais marcadas · 9 s → 0 ·
--   backups 520/481/521/481 linhas com RLS e sem grants públicos.
-- Story: docs/stories/power-dialer-auto-dial.story.md (defeito 1)
-- =============================================================================
--
-- O QUE ACONTECEU
--   Até o PR #493 (22/10/2026), concluir uma ligação no Power Dialer criava uma
--   SEGUNDA linha em `calls` (origin='power_dialer', 0 s, sem api4com_call_id)
--   além da linha real criada pelo initiateCall, e uma SEGUNDA interação de
--   telefone. As anotações do SDR e a etapa da cadência ficaram SÓ na cópia.
--
-- O QUE ESTE SCRIPT FAZ (uma transação)
--   1. Casa cada linha 'power_dialer' com a ligação real (mesma org, usuário e
--      lead; criada até 30 min ANTES). Levantamento de 22/10: 520 pares 1:1
--      (mediana de 28 s entre as duas, máximo 24 min).
--   2. Backups em public._bkp_pd_*_20261022 (RLS ligado, sem acesso de
--      anon/authenticated).
--   3. Copia para a ligação real só as anotações com TEXTO DO SDR (2 das 520 no
--      levantamento). As outras 518 são marcações automáticas vazias ("[]",
--      "[Tentativa 1] número - []  (0s)") e não valem ser copiadas. As 520
--      reais estão sem anotações; as cópias apagadas ficam no backup.
--   4. Copia cadence_id/step_id da interação duplicada para a interação real
--      da mesma ligação quando ela não tem (276 casos) — preserva o registro de
--      "etapa executada".
--   5. Apaga as 481 interações duplicadas e as 520 linhas duplicadas.
--   6. Zera a duração falsa de 9 s da ligação 36ee6c90 (NUMBER_CHANGED,
--      ninguém atendeu; gravada pelo app antes do fix do #492).
--
-- O QUE FICA DE FORA (de propósito)
--   - 32 linhas 'power_dialer' SEM ligação real correspondente (7 sem lead;
--     01/03 a 22/09/2026). São o único registro dessas tentativas: ficam.
--     Ver a consulta "SOBRAS" no fim.
--   - 20 interações dessas 32 linhas: ficam.
--   - BI do Sales Hub (projeto ejxlbbbjyexsoltsxiqq): tem 545 cópias
--     (call_logs.ramal='power_dialer') e a cópia da ligação de 9 s. O sync é só
--     de inserção: apagar aqui NÃO apaga lá, e pdi_monthly_goals
--     (ligacoes_realizadas) continua contando as cópias. Limpeza do BI = passo
--     separado, no outro projeto.
--
-- EFEITOS COLATERAIS CONFERIDOS
--   - call_feedback (FK com CASCADE em calls): 0 feedbacks nas 520 cópias.
--   - Gatilho auto_skip_ineligible_call_transcription (UPDATE em calls): 0 das
--     520 reais muda (500 já 'skipped', 20 'completed').
--   - Gatilho sync_meeting_starts_at (interactions): só age em
--     type='meeting_scheduled'; aqui são 'sent' de telefone.
--   - Contadores históricos de "atividades realizadas" por dia CAEM (cada
--     ligação do Power Dialer contava 2). É a correção esperada.
--   - engagement_score dos leads não é recalculado ao apagar interações (o
--     gatilho só roda em INSERT): fica como está.
-- =============================================================================

BEGIN;

-- 1. Pares cópia → ligação real ---------------------------------------------
CREATE TEMP TABLE _pd_map ON COMMIT DROP AS
SELECT pd.id AS pd_id, r.id AS real_id, pd.notes AS pd_notes
FROM public.calls pd
JOIN LATERAL (
  SELECT c.id
  FROM public.calls c
  WHERE c.org_id = pd.org_id
    AND c.user_id = pd.user_id
    AND c.lead_id IS NOT DISTINCT FROM pd.lead_id
    AND c.origin <> 'power_dialer'
    AND c.created_at BETWEEN pd.created_at - interval '30 minutes' AND pd.created_at
  ORDER BY c.created_at DESC
  LIMIT 1
) r ON true
WHERE pd.origin = 'power_dialer';

-- Interação duplicada → interação real da mesma ligação
CREATE TEMP TABLE _pd_int ON COMMIT DROP AS
SELECT p.id AS pd_int_id, p.cadence_id, p.step_id, m.real_id,
  (SELECT r.id FROM public.interactions r
    WHERE r.metadata->>'callId' = m.real_id::text AND r.channel = 'phone'
    ORDER BY r.created_at LIMIT 1) AS real_int_id
FROM _pd_map m
JOIN public.interactions p ON p.metadata->>'callId' = m.pd_id::text;

-- Trava: aborta se o retrato mudou desde o levantamento de 22/10
DO $$
BEGIN
  IF (SELECT count(*) FROM _pd_map) <> 520 OR (SELECT count(DISTINCT real_id) FROM _pd_map) <> 520 THEN
    RAISE EXCEPTION 'Pares mudaram: % (esperado 520, 1:1)', (SELECT count(*) FROM _pd_map);
  END IF;
  IF (SELECT count(*) FROM _pd_int) <> 481 OR EXISTS (SELECT 1 FROM _pd_int WHERE real_int_id IS NULL) THEN
    RAISE EXCEPTION 'Interações mudaram: % (esperado 481, todas com interação real)', (SELECT count(*) FROM _pd_int);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.calls WHERE id = '36ee6c90-82b5-40ec-8415-983733fa5cf3'
                 AND duration_seconds = 9 AND answered_at IS NULL AND hangup_cause = 'NUMBER_CHANGED') THEN
    RAISE EXCEPTION 'Ligação de 9 s não está mais no estado esperado';
  END IF;
END $$;

-- 2. Backups -------------------------------------------------------------------
CREATE TABLE public._bkp_pd_dup_calls_20261022 AS
  SELECT c.* FROM public.calls c WHERE c.id IN (SELECT pd_id FROM _pd_map);
CREATE TABLE public._bkp_pd_dup_interactions_20261022 AS
  SELECT i.* FROM public.interactions i WHERE i.id IN (SELECT pd_int_id FROM _pd_int);
CREATE TABLE public._bkp_pd_real_calls_20261022 AS
  SELECT c.* FROM public.calls c
  WHERE c.id IN (SELECT real_id FROM _pd_map) OR c.id = '36ee6c90-82b5-40ec-8415-983733fa5cf3';
CREATE TABLE public._bkp_pd_real_interactions_20261022 AS
  SELECT i.* FROM public.interactions i WHERE i.id IN (SELECT real_int_id FROM _pd_int);

ALTER TABLE public._bkp_pd_dup_calls_20261022 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._bkp_pd_dup_interactions_20261022 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._bkp_pd_real_calls_20261022 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._bkp_pd_real_interactions_20261022 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bkp_pd_dup_calls_20261022 FROM anon, authenticated;
REVOKE ALL ON public._bkp_pd_dup_interactions_20261022 FROM anon, authenticated;
REVOKE ALL ON public._bkp_pd_real_calls_20261022 FROM anon, authenticated;
REVOKE ALL ON public._bkp_pd_real_interactions_20261022 FROM anon, authenticated;

-- 3. Anotações da cópia → ligação real (só texto do SDR, só onde a real está vazia)
--    Texto do SDR = sobra algo depois de tirar [marcações], "(Ns)", números,
--    "+", espaços, parênteses e hífens.
UPDATE public.calls c
SET notes = m.pd_notes
FROM _pd_map m
WHERE c.id = m.real_id
  AND (c.notes IS NULL OR c.notes = '')
  AND regexp_replace(COALESCE(m.pd_notes, ''), '\[[^\]]*\]|\(\d+s\)|[+0-9\s()\-]', '', 'g') <> '';

-- 4. Etapa da cadência → interação real -----------------------------------------
--    As duplicadas saem ANTES: elas ocupam a chave única
--    uq_interactions_sent_step_lead_real (cadence_id, step_id, lead_id) que a
--    interação real vai receber. 1ª execução (22/10) abortou aqui por isso,
--    sem gravar nada. A etapa delas já está em _pd_int.
DELETE FROM public.interactions WHERE id IN (SELECT pd_int_id FROM _pd_int);

UPDATE public.interactions r
SET cadence_id = COALESCE(r.cadence_id, p.cadence_id),
    step_id    = COALESCE(r.step_id, p.step_id),
    metadata   = COALESCE(r.metadata, '{}'::jsonb)
                 || jsonb_build_object('merged_power_dialer_interaction', p.pd_int_id::text)
FROM _pd_int p
WHERE r.id = p.real_int_id;

-- 5. Apagar as linhas duplicadas de calls -----------------------------------
DELETE FROM public.calls WHERE id IN (SELECT pd_id FROM _pd_map);

-- 6. Duração falsa de 9 s --------------------------------------------------------
UPDATE public.calls
SET duration_seconds = 0
WHERE id = '36ee6c90-82b5-40ec-8415-983733fa5cf3'
  AND duration_seconds = 9 AND answered_at IS NULL AND hangup_cause = 'NUMBER_CHANGED';

-- Conferência (esperado: 32 · 0 · 2 · 0)
SELECT
  (SELECT count(*) FROM public.calls WHERE origin = 'power_dialer') AS power_dialer_restantes,
  (SELECT count(*) FROM public.interactions WHERE id IN (SELECT id FROM public._bkp_pd_dup_interactions_20261022)) AS interacoes_dup_restantes,
  (SELECT count(*) FROM public.calls c JOIN _pd_map m ON m.real_id = c.id WHERE c.notes IS NOT NULL AND c.notes <> '') AS reais_com_notas,
  (SELECT duration_seconds FROM public.calls WHERE id = '36ee6c90-82b5-40ec-8415-983733fa5cf3') AS duracao_9s_agora;

COMMIT;

-- =============================================================================
-- DESFAZER (se precisar) — restaura a partir dos backups
-- =============================================================================
-- BEGIN;
-- INSERT INTO public.calls SELECT * FROM public._bkp_pd_dup_calls_20261022;
-- INSERT INTO public.interactions SELECT * FROM public._bkp_pd_dup_interactions_20261022;  -- dispara recalc de engagement (INSERT)
-- UPDATE public.calls c SET notes = b.notes, duration_seconds = b.duration_seconds
--   FROM public._bkp_pd_real_calls_20261022 b WHERE c.id = b.id;
-- UPDATE public.interactions i SET cadence_id = b.cadence_id, step_id = b.step_id, metadata = b.metadata
--   FROM public._bkp_pd_real_interactions_20261022 b WHERE i.id = b.id;
-- COMMIT;

-- =============================================================================
-- SOBRAS (só leitura): as 32 linhas sem ligação real, para decidir depois
-- =============================================================================
-- SELECT pd.id, pd.created_at, pd.user_id, pd.lead_id, left(pd.notes, 80) AS notas
-- FROM public.calls pd
-- WHERE pd.origin = 'power_dialer'
--   AND NOT EXISTS (
--     SELECT 1 FROM public.calls c
--     WHERE c.org_id = pd.org_id AND c.user_id = pd.user_id
--       AND c.lead_id IS NOT DISTINCT FROM pd.lead_id AND c.origin <> 'power_dialer'
--       AND c.created_at BETWEEN pd.created_at - interval '30 minutes' AND pd.created_at)
-- ORDER BY pd.created_at;
