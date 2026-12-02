-- Número de telefone marcado como ruim, por lead (Fase 5). Um número marcado não é discado pelo motor do Cockpit;
-- os outros números do lead seguem. Desmarcar = preencher cleared_at (a linha fica para auditoria).
-- phone_digits = número nacional só com dígitos (DDD + número, 10 ou 11 dígitos, sem 55).
--
-- Como voltar (forward-only; só com autorização):
--   DROP TABLE IF EXISTS public.lead_phone_flags;

BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.lead_phone_flags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  phone_digits text NOT NULL CHECK (phone_digits ~ '^[0-9]{10,11}$'),
  status text NOT NULL CHECK (status IN ('invalid', 'wrong_person')),
  source text NOT NULL CHECK (source IN ('operator_422', 'operator_hangup', 'amd_confirmed', 'sdr')),
  call_id uuid REFERENCES public.calls(id) ON DELETE SET NULL,
  -- Por que o motor marcou (mensagem da operadora truncada, hangup_cause...). Só para medir falso positivo; sem dado pessoal.
  reason text CHECK (reason IS NULL OR char_length(reason) <= 200),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  cleared_at timestamptz,
  cleared_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Idempotente também se a tabela já existir sem a coluna.
ALTER TABLE public.lead_phone_flags ADD COLUMN IF NOT EXISTS reason text;

-- Uma marca ativa por (lead, número).
CREATE UNIQUE INDEX IF NOT EXISTS uq_lead_phone_flags_active
  ON public.lead_phone_flags (org_id, lead_id, phone_digits)
  WHERE cleared_at IS NULL;

-- Busca por número na org (mesmo número em outro lead).
CREATE INDEX IF NOT EXISTS idx_lead_phone_flags_org_phone_active
  ON public.lead_phone_flags (org_id, phone_digits)
  WHERE cleared_at IS NULL;

ALTER TABLE public.lead_phone_flags ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS lead_phone_flags_select ON public.lead_phone_flags;
CREATE POLICY lead_phone_flags_select ON public.lead_phone_flags
  FOR SELECT USING (org_id = (SELECT public.user_org_id()));

DROP POLICY IF EXISTS lead_phone_flags_insert ON public.lead_phone_flags;
CREATE POLICY lead_phone_flags_insert ON public.lead_phone_flags
  FOR INSERT WITH CHECK (
    org_id = (SELECT public.user_org_id())
    -- Ninguém marca em nome de outra pessoa (created_by é o próprio usuário ou nulo, como nas marcas do sistema).
    AND (created_by IS NULL OR created_by = (SELECT auth.uid()))
    -- O lead tem que ser da mesma org.
    AND EXISTS (SELECT 1 FROM public.leads l WHERE l.id = lead_id AND l.org_id = (SELECT public.user_org_id()))
  );

-- Desmarcar: quem marcou (SDR) ou o gestor.
DROP POLICY IF EXISTS lead_phone_flags_update ON public.lead_phone_flags;
CREATE POLICY lead_phone_flags_update ON public.lead_phone_flags
  FOR UPDATE USING (
    org_id = (SELECT public.user_org_id())
    AND (created_by = (SELECT auth.uid()) OR (SELECT public.is_manager()))
  )
  WITH CHECK (org_id = (SELECT public.user_org_id()));

-- Sem DELETE para usuários (auditoria): zera os privilégios herdados e concede só o necessário.
REVOKE ALL ON public.lead_phone_flags FROM anon;
REVOKE ALL ON public.lead_phone_flags FROM authenticated;
GRANT SELECT, INSERT, UPDATE ON public.lead_phone_flags TO authenticated;
GRANT ALL ON public.lead_phone_flags TO service_role;

DROP TRIGGER IF EXISTS set_updated_at ON public.lead_phone_flags;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.lead_phone_flags
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

COMMENT ON TABLE public.lead_phone_flags IS
  'Números de telefone marcados como ruins por lead (inválido/outra pessoa). cleared_at preenchido = desmarcado.';

COMMIT;
