import type { SupabaseClient } from '@supabase/supabase-js';

import { entraNaFilaHumana } from '@/features/activities/utils/fila-humana';
import { from } from '@/lib/supabase/from';
import { createServiceRoleClient } from '@/lib/supabase/service';

import type { CadenceAutoSend } from '../utils/auto-send';
import {
  type MixedAutoEmailScope,
  isMixedAutoEmailCadence,
  orgAllowsMixedAutoEmail,
  readMixedAutoEmailScope,
} from './mixed-auto-email.service';
import { loadStepsByCadence } from './mixed-email-batch.service';

export interface AutoSendCadence {
  id: string;
  type?: string | null;
  executor?: string | null;
}

interface StepRow {
  cadence_id: string;
  step_order: number;
  channel: string;
  auto_send?: boolean | null;
  template_id?: string | null;
  delay_days?: number | null;
  delay_hours?: number | null;
}

/**
 * Diz, para cada cadência da org, se ela envia sozinha — com as mesmas regras do motor:
 * `auto_email`; passo de WhatsApp automático com template (fila do WhatsApp); passo de
 * e-mail em cadência mista ligada para a org. Cadência que não envia fica fora do mapa.
 * Devolve `error` se não der para saber: quem chama não pode seguir como "não envia".
 */
export async function loadAutoSend(
  supabase: SupabaseClient,
  orgId: string,
  cadences: AutoSendCadence[],
): Promise<{ byId: Map<string, CadenceAutoSend>; error: string | null }> {
  const byId = new Map<string, CadenceAutoSend>();
  const fail = (error: string) => ({ byId: new Map<string, CadenceAutoSend>(), error });
  if (cadences.length === 0) return { byId, error: null };

  const loaded = await loadStepsByCadence<StepRow>(
    supabase,
    cadences.map((c) => c.id),
  );
  if (loaded.error) return fail(loaded.error);

  // A flag só é lida quando alguma cadência mista tem passo de e-mail.
  let mixedScope: MixedAutoEmailScope = { kind: 'none' };
  const needsFlag = cadences.some(
    (c) =>
      isMixedAutoEmailCadence(c) &&
      [...(loaded.steps.get(c.id)?.values() ?? [])].some((s) => s.channel === 'email'),
  );
  if (needsFlag) {
    // app_flags só é legível por gestor: lê com service role, como o motor.
    const flag = await readMixedAutoEmailScope(createServiceRoleClient());
    if (flag.error) return fail(flag.error);
    mixedScope = flag.scope;
  }
  const mixedOn = orgAllowsMixedAutoEmail(mixedScope, orgId);

  for (const cadence of cadences) {
    const steps = [...(loaded.steps.get(cadence.id)?.values() ?? [])].sort(
      (a, b) => a.step_order - b.step_order,
    );
    const isAutoEmail = cadence.type === 'auto_email';
    const emails = (s: StepRow) =>
      isAutoEmail || (s.channel === 'email' && mixedOn && isMixedAutoEmailCadence(cadence));
    const whatsapps = (s: StepRow) =>
      s.channel === 'whatsapp' && !!s.auto_send && !!s.template_id && entraNaFilaHumana(cadence);

    const first = steps.find((s) => emails(s) || whatsapps(s));
    if (!first && !isAutoEmail) continue;
    byId.set(cadence.id, {
      email: isAutoEmail || steps.some(emails),
      whatsapp: steps.some(whatsapps),
      firstStep: first?.step_order ?? null,
      immediate: !!first && first.step_order === 1 && !first.delay_days && !first.delay_hours,
    });
  }
  return { byId, error: null };
}

/**
 * Mesma pergunta para uma cadência pelo id. Cadência que não existe na org devolve
 * `autoSend: null` (a inscrição já falha por conta própria).
 */
export async function loadCadenceAutoSend(
  supabase: SupabaseClient,
  orgId: string,
  cadenceId: string,
): Promise<{ autoSend: CadenceAutoSend | null; error: string | null }> {
  const { data, error } = (await from(supabase, 'cadences')
    .select('id, type, executor')
    .eq('id', cadenceId)
    .eq('org_id', orgId)
    .maybeSingle()) as { data: AutoSendCadence | null; error: { message: string } | null };
  if (error) return { autoSend: null, error: error.message };
  if (!data) return { autoSend: null, error: null };
  const loaded = await loadAutoSend(supabase, orgId, [data]);
  return { autoSend: loaded.byId.get(data.id) ?? null, error: loaded.error };
}
