BEGIN;

-- =============================================================================
-- Governança de dados, etapa 1: só o gestor MUDA Origem (leads.lead_source) e
-- Sub-origem (leads.canal) quando o lead já tem valor nelas.
--
--  * role 'sdr' (o closer também é 'sdr') com login de usuário: barrado ao
--    mudar um valor já preenchido.
--  * Preencher campo vazio (NULL ou '') é livre para todos: a pré-venda precisa
--    poder completar o cadastro (ex.: campo obrigatório para reunião/ganho).
--  * is_manager(): livre.
--  * rotina do sistema (auth.uid() nulo: service role, cron, webhook): livre.
--  * INSERT continua livre (a pré-venda escolhe ao criar/importar).
--  * Regravar o mesmo valor não conta como mudança.
--  * Limpar um valor existente (virar NULL/'') conta como mudança: barrado.
--
-- O trigger se chama zz_... para rodar DEPOIS do a00_ontology_canal, que
-- normaliza o `canal`: um apelido do mesmo valor ("apollo" → "Apollo") não é
-- mudança.
--
-- Chave de desligar: app_flags.key = 'lead_origin_guard'. Linha com
-- enabled = false desliga a trava no banco, no app e na tela; linha ausente ou
-- enabled = true trava. (Esta migration NÃO cria a linha.)
--
-- A tentativa barrada NÃO é gravada em audit_log aqui: o RAISE EXCEPTION desfaz
-- a transação inteira, inclusive o INSERT do log. O registro é feito pelo app
-- (update-lead.ts) ao tratar o erro 42501.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.guard_lead_origin_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Só conta como mudança quando já havia valor (NULL ou '' = vazio: preencher passa).
  IF (COALESCE(OLD.lead_source, '') <> '' AND NEW.lead_source IS DISTINCT FROM OLD.lead_source)
     OR (COALESCE(OLD.canal, '') <> '' AND NEW.canal IS DISTINCT FROM OLD.canal) THEN
    IF auth.uid() IS NOT NULL
       AND COALESCE((SELECT f.enabled FROM public.app_flags f WHERE f.key = 'lead_origin_guard'), true)
       AND NOT (SELECT public.is_manager()) THEN
      RAISE EXCEPTION 'Somente o gestor pode alterar Origem ou Sub-origem'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.guard_lead_origin_update() IS
  'Trigger BEFORE UPDATE em leads: só o gestor muda lead_source/canal já preenchidos; preencher vazio e rotinas do sistema (auth.uid() nulo) passam. Desliga com app_flags lead_origin_guard enabled=false. SECURITY DEFINER.';

-- Função de trigger não precisa ser chamável por ninguém.
REVOKE EXECUTE ON FUNCTION public.guard_lead_origin_update() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS zz_guard_lead_origin ON public.leads;
CREATE TRIGGER zz_guard_lead_origin
  BEFORE UPDATE ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.guard_lead_origin_update();

COMMIT;
