BEGIN;

-- =============================================================================
-- Governança de dados, etapa 2: só o gestor exclui lead.
--
-- No app, "excluir" lead é UPDATE em leads.deleted_at (soft delete). Por isso:
--  (a) trigger BEFORE UPDATE: role 'sdr' (o closer também) com login de usuário
--      não marca nem limpa (restaura) deleted_at;
--  (b) política de DELETE físico em leads passa a exigir is_manager().
--
--  * Gestor (is_manager()): livre.
--  * Rotinas do sistema (auth.uid() nulo: service role, cron, funções
--    faxina_leads_sem_site / hard_delete_lead): livres.
--  * Regravar o mesmo deleted_at não conta como mudança. Outros campos: livres.
--
-- Chave de desligar: app_flags.key = 'lead_delete_guard'. Linha com
-- enabled = false desliga a trava no banco e no app; linha ausente ou
-- enabled = true trava. (Esta migration NÃO cria a linha. A política de DELETE
-- não lê a chave: ela é regra permanente de acesso.)
--
-- O nome do trigger (zz_lead_deleted_at_guard) vem depois de todos os demais
-- BEFORE UPDATE de leads, inclusive zz_guard_lead_origin.
-- A tentativa barrada é registrada em audit_log pelo app (o RAISE desfaz
-- qualquer INSERT feito aqui).
-- =============================================================================

CREATE OR REPLACE FUNCTION public.guard_lead_deleted_at_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.deleted_at IS DISTINCT FROM OLD.deleted_at THEN
    IF auth.uid() IS NOT NULL
       AND COALESCE((SELECT f.enabled FROM public.app_flags f WHERE f.key = 'lead_delete_guard'), true)
       AND NOT (SELECT public.is_manager()) THEN
      RAISE EXCEPTION 'Somente o gestor pode excluir ou restaurar leads'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.guard_lead_deleted_at_update() IS
  'Trigger BEFORE UPDATE em leads: só o gestor marca/limpa deleted_at (rotinas do sistema, com auth.uid() nulo, passam). Desliga com app_flags lead_delete_guard enabled=false. SECURITY DEFINER.';

-- Função de trigger não precisa ser chamável por ninguém.
REVOKE EXECUTE ON FUNCTION public.guard_lead_deleted_at_update() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS zz_lead_deleted_at_guard ON public.leads;
CREATE TRIGGER zz_lead_deleted_at_guard
  BEFORE UPDATE ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.guard_lead_deleted_at_update();

-- DELETE físico: mesma forma da política atual (papel PUBLIC, permissiva, FOR DELETE),
-- só acrescenta is_manager(). Definição anterior: USING (org_id = user_org_id()).
DROP POLICY IF EXISTS leads_org_delete ON public.leads;
CREATE POLICY leads_org_delete ON public.leads
  FOR DELETE
  USING ((org_id = (SELECT public.user_org_id())) AND (SELECT public.is_manager()));

COMMIT;
