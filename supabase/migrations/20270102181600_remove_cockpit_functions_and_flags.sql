-- =============================================================================
-- Cockpit: remove as 4 funções SQL e as 5 flags que ficaram sem uso
-- =============================================================================
-- O menu, as telas e o discador automático do Cockpit saíram do app (PRs #756 a
-- #761). As funções abaixo não têm nenhum chamador no código nem em outras
-- funções do banco, e as flags estão todas desligadas:
--   funções: cockpit_lead_stages, cockpit_next_call_candidates,
--            cockpit_recovery_candidates, count_cockpit_lead_stages
--   flags:   call_cockpit_v1, call_cockpit_outcomes, cockpit_auto_dial,
--            cockpit_auto_dial_live, cockpit_cold_order
-- Ficam de fora de propósito: call_priority_v2 (o Power Dialer ainda lê) e
-- dialer_phone_rotation_v1 (decisão do usuário: manter).
--
-- Reversão (a migration é só para frente): as definições ficam em
-- _bkp_cockpit_functions_20270102 e as linhas das flags em
-- _bkp_cockpit_flags_20270102. Revisar e apagar as duas tabelas só quando o
-- usuário pedir. Ambas nascem com RLS ligada e sem acesso para anon/authenticated.
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public._bkp_cockpit_flags_20270102 AS
SELECT f.*, now() AS backed_up_at
FROM public.app_flags f
WHERE f.key IN ('call_cockpit_v1', 'call_cockpit_outcomes', 'cockpit_auto_dial', 'cockpit_auto_dial_live', 'cockpit_cold_order');

CREATE TABLE IF NOT EXISTS public._bkp_cockpit_functions_20270102 AS
SELECT p.proname AS function_name,
       pg_get_function_identity_arguments(p.oid) AS identity_args,
       pg_get_functiondef(p.oid) AS definition,
       now() AS backed_up_at
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN ('cockpit_lead_stages', 'cockpit_next_call_candidates', 'cockpit_recovery_candidates', 'count_cockpit_lead_stages');

ALTER TABLE public._bkp_cockpit_flags_20270102 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._bkp_cockpit_functions_20270102 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bkp_cockpit_flags_20270102 FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public._bkp_cockpit_functions_20270102 FROM PUBLIC, anon, authenticated;

DROP FUNCTION IF EXISTS public.cockpit_lead_stages(uuid, uuid[]);
DROP FUNCTION IF EXISTS public.cockpit_next_call_candidates(uuid, uuid, text[], text[], uuid[], timestamptz, integer, integer, integer, integer, integer, integer);
DROP FUNCTION IF EXISTS public.cockpit_recovery_candidates(uuid, uuid, uuid[], timestamptz, text[], text[], integer, integer, integer);
DROP FUNCTION IF EXISTS public.count_cockpit_lead_stages(uuid);

DELETE FROM public.app_flags
WHERE key IN ('call_cockpit_v1', 'call_cockpit_outcomes', 'cockpit_auto_dial', 'cockpit_auto_dial_live', 'cockpit_cold_order');

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname ILIKE '%cockpit%'
  ) THEN
    RAISE EXCEPTION 'Sobrou função cockpit em public: assinatura diferente do esperado';
  END IF;
END $$;

COMMIT;
