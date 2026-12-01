import type { SupabaseClient } from '@supabase/supabase-js';

import { from } from '@/lib/supabase/from';
import { createServiceRoleClient } from '@/lib/supabase/service';

import { isLeadMessagesCaptureEnabled } from './flag';
import { brPhoneVariants, phoneDigits } from './phone-match';
import { recordLeadMessage, recordLeadMessageStatus, type LeadMessageMedia, type RecordResult } from './record';

type Db = SupabaseClient;

export interface InboundMatch {
  leadId: string;
  leadContactId: string | null;
}

type Rpc = (
  fn: string,
  args: Record<string, unknown>,
) => Promise<{ data: unknown; error: { message: string } | null }>;

/** `telefone` ou algum item de `phones` é exatamente uma das variantes. */
function hasPhone(lead: { telefone: string | null; phones: unknown }, variants: string[]): boolean {
  const numbers: unknown[] = [lead.telefone, ...(Array.isArray(lead.phones) ? lead.phones : [])];
  return numbers.some((item) => {
    const entry = item && typeof item === 'object' ? (item as Record<string, unknown>) : null;
    const value = entry ? entry.numero ?? entry.number : item;
    return typeof value === 'string' && variants.includes(phoneDigits(value));
  });
}

/**
 * Soma aos contatos os leads cujo `telefone`/`phones` é o número, e descarta lead apagado ou de
 * outra org. A RPC (a mesma da Edge) só acha candidatos; vale a igualdade exata. Qualquer erro
 * sobe: falha de leitura não pode virar `no_lead`.
 */
async function liveLeadsByPhone(
  db: Db,
  orgId: string,
  variants: string[],
  contactLeadIds: string[],
): Promise<string[]> {
  const candidates = new Set(contactLeadIds);
  for (const local of variants.filter((v) => v.length <= 11)) {
    const { data, error } = await (db.rpc as unknown as Rpc).call(db, 'find_lead_ids_by_phone', {
      p_org_id: orgId,
      p_phone_digits: local,
    });
    if (error) throw new Error(error.message);
    for (const id of (data ?? []) as string[]) candidates.add(id);
  }
  if (candidates.size === 0) return [];
  const { data, error } = (await from(db, 'leads')
    .select('id, telefone, phones')
    .in('id', [...candidates])
    .eq('org_id', orgId)
    .is('deleted_at', null)) as {
    data: Array<{ id: string; telefone: string | null; phones: unknown }> | null;
    error: { message: string } | null;
  };
  if (error) throw new Error(error.message);
  return (data ?? [])
    .filter((lead) => contactLeadIds.includes(lead.id) || hasPhone(lead, variants))
    .map((lead) => lead.id);
}

export async function matchLeadByContactPhone(
  db: Db,
  orgId: string,
  phone: string,
  options: { includeLeadPhones?: boolean } = {},
): Promise<
  | { kind: 'one'; match: InboundMatch }
  | { kind: 'none' }
  | { kind: 'ambiguous'; leadIds: string[] }
> {
  const variants = brPhoneVariants(phone);
  if (variants.length === 0) return { kind: 'none' };
  const { data, error } = await (db.rpc as unknown as Rpc).call(db, 'match_lead_contacts_by_phone', {
    p_org_id: orgId,
    p_variants: variants,
  });
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Array<{ lead_id: string; lead_contact_id: string }>;
  const contactLeadIds = [...new Set(rows.map((row) => row.lead_id))];
  const leadIds = options.includeLeadPhones
    ? await liveLeadsByPhone(db, orgId, variants, contactLeadIds)
    : contactLeadIds;
  if (leadIds.length === 0) return { kind: 'none' };
  if (leadIds.length > 1) return { kind: 'ambiguous', leadIds };
  return {
    kind: 'one',
    match: {
      leadId: leadIds[0]!,
      leadContactId: rows.find((row) => row.lead_id === leadIds[0])?.lead_contact_id ?? null,
    },
  };
}

export async function quarantineLeadMessage(input: {
  orgId: string;
  channel: 'whatsapp' | 'email';
  provider: 'evolution' | 'meta' | 'gmail' | 'ana_n8n';
  connectionId?: string | null;
  ourAddress?: string | null;
  theirAddress?: string | null;
  bodyText?: string | null;
  media?: LeadMessageMedia | null;
  providerMessageId: string;
  occurredAt?: string | null;
  reason: 'no_lead' | 'ambiguous_lead' | 'lid_no_number';
}): Promise<void> {
  if (!input.providerMessageId.trim()) return;
  // WhatsApp de quem não é lead (conversa pessoal no aparelho), ou sem número para saber: só o
  // registro com horário, sem número, texto ou mídia.
  const dropContent = input.provider === 'evolution' && input.reason !== 'ambiguous_lead';
  const bodyText = dropContent ? null : input.bodyText ?? null;
  const media = dropContent ? null : input.media;
  try {
    if (!(await isLeadMessagesCaptureEnabled(input.orgId))) return;
    const db = createServiceRoleClient();
    const { error } = await from(db, 'lead_message_unmatched').upsert(
      {
        org_id: input.orgId,
        channel: input.channel,
        provider: input.provider,
        connection_id: input.connectionId ?? null,
        our_address: input.ourAddress ?? null,
        their_address: dropContent ? null : input.theirAddress ?? null,
        body_text: bodyText,
        media: media ? { type: media.type, provider_media_id: media.provider_media_id ?? null, mime: media.mime ?? null } : null,
        provider_message_id: input.providerMessageId.trim(),
        occurred_at: input.occurredAt ?? new Date().toISOString(),
        reason: input.reason,
      } as Record<string, unknown>,
      { onConflict: 'org_id,provider,provider_message_id', ignoreDuplicates: true },
    );
    if (error) console.error('[lead-messages] quarentena falhou:', error.message);
  } catch (err) {
    console.error('[lead-messages] quarentena falhou:', err instanceof Error ? err.message : err);
  }
}

export type StoreResult =
  | { kind: 'matched'; leadId: string; record: RecordResult }
  | { kind: 'ambiguous'; leadIds: string[] }
  | { kind: 'none' }
  | { kind: 'skipped' };

export async function storeOrQuarantine(input: {
  db: Db;
  orgId: string;
  channel: 'whatsapp' | 'email';
  provider: 'evolution' | 'meta' | 'gmail' | 'ana_n8n';
  phone: string;
  connectionId?: string | null;
  ourAddress?: string | null;
  bodyText?: string | null;
  bodyHtml?: string | null;
  subject?: string | null;
  media?: LeadMessageMedia | null;
  providerMessageId: string;
  threadId?: string | null;
  rfcMessageId?: string | null;
  direction: 'inbound' | 'outbound';
  sentBy?: string | null;
  aiGenerated?: boolean;
  occurredAt?: string | null;
  status?: 'sent' | 'delivered' | 'read' | 'failed' | null;
}): Promise<StoreResult> {
  if (!(await isLeadMessagesCaptureEnabled(input.orgId))) return { kind: 'skipped' };
  // Telefones do próprio lead só na Evolution; os outros provedores seguem casando só por contato.
  const found = await matchLeadByContactPhone(input.db, input.orgId, input.phone, {
    includeLeadPhones: input.provider === 'evolution',
  });
  if (found.kind !== 'one') {
    await quarantineLeadMessage({
      orgId: input.orgId,
      channel: input.channel,
      provider: input.provider,
      connectionId: input.connectionId,
      ourAddress: input.ourAddress,
      theirAddress: input.phone,
      bodyText: input.bodyText,
      media: input.media,
      providerMessageId: input.providerMessageId,
      occurredAt: input.occurredAt,
      reason: found.kind === 'ambiguous' ? 'ambiguous_lead' : 'no_lead',
    });
    return found.kind === 'ambiguous' ? { kind: 'ambiguous', leadIds: found.leadIds } : { kind: 'none' };
  }
  const record = await recordLeadMessage({
    orgId: input.orgId,
    leadId: found.match.leadId,
    leadContactId: found.match.leadContactId,
    channel: input.channel,
    direction: input.direction,
    provider: input.provider,
    connectionId: input.connectionId,
    ourAddress: input.ourAddress,
    leadAddress: input.phone,
    bodyText: input.bodyText,
    bodyHtml: input.bodyHtml,
    subject: input.subject,
    media: input.media,
    providerMessageId: input.providerMessageId,
    threadId: input.threadId,
    rfcMessageId: input.rfcMessageId,
    sentBy: input.sentBy,
    aiGenerated: input.aiGenerated,
    occurredAt: input.occurredAt ?? undefined,
    status: input.status,
  });
  return { kind: 'matched', leadId: found.match.leadId, record };
}

export async function appendStatusByProviderMessage(input: {
  orgId: string;
  providerMessageId: string;
  status: 'sent' | 'delivered' | 'read' | 'failed';
  occurredAt?: string;
  raw?: Record<string, unknown> | null;
}): Promise<void> {
  if (!input.providerMessageId.trim()) return;
  try {
    if (!(await isLeadMessagesCaptureEnabled(input.orgId))) return;
    const db = createServiceRoleClient();
    const { data } = (await from(db, 'lead_messages')
      .select('id')
      .eq('org_id', input.orgId)
      .eq('provider_message_id', input.providerMessageId)
      .limit(1)
      .maybeSingle()) as { data: { id: string } | null };
    if (!data) return;
    await recordLeadMessageStatus({
      orgId: input.orgId,
      messageId: data.id,
      status: input.status,
      occurredAt: input.occurredAt,
      raw: input.raw,
    });
  } catch (err) {
    console.error('[lead-messages] status falhou:', err instanceof Error ? err.message : err);
  }
}
