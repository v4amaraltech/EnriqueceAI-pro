'use server';

import { z } from 'zod';

import type { ActionResult } from '@/lib/actions/action-result';
import { getAuthOrgIdResult } from '@/lib/auth/get-org-id';
import { from } from '@/lib/supabase/from';
import { createServiceRoleClient } from '@/lib/supabase/service';

import type { AutoDialBlockCode } from '../auto-dial.types';
import type { CockpitViewer } from '../types';
import { isCockpitAutoDialEnabled } from '../services/cockpit-auto-dial-flag';
import { countMotorCallsToday, loadMotorHolidays, rankAutoDialQueue } from '../services/cockpit-auto-dial.service';
import { isDailyCapReached, isWithinDialWindow } from '../utils/auto-dial-rules';
import { DEFAULT_AUTO_DIAL_QUEUE } from '../utils/recovery-queue';

/**
 * Prévia da fila do motor (SÓ LEITURA): os próximos leads na ORDEM EM QUE O MOTOR vai ligar e quem ficou de fora
 * (só contagens). Usa a MESMA função da escolha (`rankAutoDialQueue`), então `ordered[0]` é o lead que o motor escolheria.
 * O alvo é SEMPRE o usuário autenticado; nada é gravado nem guardado em cache.
 */

const MAX_PREVIEW = 20;
const uuid = z.string().uuid();
const previewSchema = z.object({
  queue: z.enum(['normal', 'recovery']).default(DEFAULT_AUTO_DIAL_QUEUE),
  limit: z.number().int().min(1).max(MAX_PREVIEW).default(MAX_PREVIEW),
  // Os mesmos dois campos de `getNextAutoDialCardAction`: com eles a prévia mostra a ordem que a discagem de fato segue.
  excludeLeadIds: z.array(uuid).max(2000).default([]),
  simulatedAttempts: z.record(uuid, z.array(z.string().datetime()).max(10)).optional(),
});

export type AutoDialPreviewTag = 'callback' | 'hot' | 'base' | 'recovery';

export interface AutoDialPreviewItem {
  leadId: string;
  empresa: string;
  contato: string | null;
  tag: AutoDialPreviewTag;
  motivo: string;
  tentativasHoje: number;
}

export interface AutoDialPreview {
  ordered: AutoDialPreviewItem[];
  outside: { attempts: number; gap: number; nextReleaseAt: string | null; talkedToday: number; hold: number };
  /** Por que a discagem não liga AGORA (fora do horário, feriado ou teto do dia); a ordem acima continua valendo. */
  blocked?: AutoDialBlockCode | null;
}

const HOT_FALLBACK_REASON = 'Interesse recente';

function selfViewer(auth: { orgId: string; userId: string; role: string }): CockpitViewer {
  return {
    viewerId: auth.userId,
    orgId: auth.orgId,
    isManager: auth.role === 'manager',
    targetUserId: auth.userId,
    targetName: '',
    sdrOptions: [],
  };
}

export async function previewAutoDialQueueAction(input: unknown): Promise<ActionResult<AutoDialPreview>> {
  const parsed = previewSchema.safeParse(input ?? {});
  if (!parsed.success) return { success: false, error: 'Dados inválidos' };

  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { orgId, userId } = auth.data;
  if (!(await isCockpitAutoDialEnabled({ orgId, userId }))) return { success: false, error: 'Discagem automática desligada' };

  const client = createServiceRoleClient();
  const { queue, limit, excludeLeadIds, simulatedAttempts } = parsed.data;
  const now = new Date();

  // Mesmas travas, na mesma ordem, que a action do pick confere ANTES de escolher (janela/feriado, depois teto do dia).
  let blocked: AutoDialBlockCode | null = null;
  const window = isWithinDialWindow(now, await loadMotorHolidays(client));
  if (!window.allowed) blocked = window.code as AutoDialBlockCode;
  else {
    const motorCalls = await countMotorCallsToday(client, orgId, userId, now);
    if (motorCalls === null) return { success: false, error: 'Falha ao conferir o teto do dia' };
    if (isDailyCapReached(motorCalls)) blocked = 'daily_cap';
  }

  const ranked = await rankAutoDialQueue({ viewer: selfViewer(auth.data), now, queue, limit, excludeLeadIds, simulatedAttempts, client });
  if (ranked.kind === 'error') return { success: false, error: 'Falha ao montar a fila' };

  const outside = {
    attempts: ranked.outside.attempts,
    gap: ranked.outside.gap,
    nextReleaseAt: ranked.outside.nextReleaseAt === null ? null : new Date(ranked.outside.nextReleaseAt).toISOString(),
    talkedToday: ranked.outside.talkedToday,
    hold: ranked.outside.hold,
  };
  if (ranked.ordered.length === 0) return { success: true, data: { ordered: [], outside, blocked } };

  // UM select com os nomes dos (até 20) leads da fila; falha de leitura = erro, nunca lista parcial.
  const ids = ranked.ordered.map((e) => e.leadId);
  const { data, error } = (await from(client, 'leads')
    .select('id, nome_fantasia, razao_social, cnpj, first_name, last_name')
    .eq('org_id', orgId)
    .in('id', ids)) as {
    data: Array<{ id: string; nome_fantasia: string | null; razao_social: string | null; cnpj: string | null; first_name: string | null; last_name: string | null }> | null;
    error: { message: string } | null;
  };
  if (error || !data) return { success: false, error: 'Falha ao ler os nomes da fila' };
  const byId = new Map(data.map((l) => [l.id, l] as const));

  const ordered: AutoDialPreviewItem[] = [];
  for (const e of ranked.ordered) {
    const lead = byId.get(e.leadId);
    if (!lead) return { success: false, error: 'Falha ao ler os nomes da fila' };
    const contato = [lead.first_name, lead.last_name].map((n) => n?.trim()).filter(Boolean).join(' ') || null;
    const tag: AutoDialPreviewTag = e.tier === 'callback' ? 'callback' : e.tier === 'hot' ? 'hot' : queue === 'recovery' ? 'recovery' : 'base';
    const motivo =
      tag === 'callback' ? 'Retorno vencido' : tag === 'hot' ? (e.reason ?? HOT_FALLBACK_REASON) : tag === 'recovery' ? 'Recuperação' : 'Ordem da base';
    ordered.push({
      leadId: e.leadId,
      empresa: lead.nome_fantasia?.trim() || lead.razao_social?.trim() || lead.cnpj?.trim() || 'Lead sem nome',
      contato,
      tag,
      motivo,
      tentativasHoje: e.callsToday,
    });
  }
  return { success: true, data: { ordered, outside, blocked } };
}
