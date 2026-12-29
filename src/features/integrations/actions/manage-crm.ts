'use server';

import type { ActionResult } from '@/lib/actions/action-result';
import { handleQueryError } from '@/lib/actions/handle-error';
import { logAudit } from '@/lib/audit/audit-log';
import { getAuthOrgIdResult, getManagerOrgId } from '@/lib/auth/get-org-id';

import { decryptJson, encryptJson } from '@/lib/security/encryption';
import { issueOAuthState } from '@/lib/security/oauth-state';
import { from } from '@/lib/supabase/from';
import { getAppUrl } from '@/lib/utils/app-url';

import type {
  CrmConnectionRow,
  CrmConnectionSafe,
  CrmCredentials,
  CrmFieldOption,
  CrmProvider,
  CrmSyncLogRow,
  FieldMapping,
} from '../types/crm';
import { DEFAULT_FIELD_MAPPINGS } from '../types/crm';
import { CRMRegistry } from '../services/crm-registry';
import { CrmSyncService } from '../services/crm-sync.service';
import { ensureFreshCredentials } from '../services/crm-token';
import { APP_LEAD_FIELDS } from '../constants/crm-fields';
import { listCustomFields } from '@/features/settings-prospecting/actions/custom-fields-crud';
import { kommoAccountMismatch, kommoAuthorizeRedirectUri } from '../services/kommo-oauth';

/**
 * Redirect URI for OAuth authorize + code exchange.
 * Kommo: always the configured app URL (new host). KOMMO_REDIRECT_URI is for
 * token *refresh* of legacy connections only — never for authorize, so the
 * state cookie (host-only on the new host) matches the callback host.
 */
function getCrmRedirectUri(provider: CrmProvider): string {
  if (provider === 'kommo') {
    return kommoAuthorizeRedirectUri();
  }
  const baseUrl = getAppUrl().replace(/\/$/, '');
  // Pipedrive forces private apps to use /API/v2/callback
  if (provider === 'pipedrive') {
    return `${baseUrl}/API/v2/callback`;
  }
  return `${baseUrl}/api/auth/callback/${provider}`;
}

export async function getCrmAuthUrl(
  provider: CrmProvider,
): Promise<ActionResult<{ url: string }>> {
  try {
    await getManagerOrgId();

    if (!CRMRegistry.isSupported(provider)) {
      return { success: false, error: `Provedor CRM "${provider}" não suportado` };
    }

    const adapter = CRMRegistry.getAdapter(provider);
    const redirectUri = getCrmRedirectUri(provider);
    // Issue a one-shot HttpOnly state cookie before redirecting. The callback
    // compares this against the `state` returned by the provider so a
    // malicious link can't link some attacker's CRM into a victim's session.
    const state = await issueOAuthState(provider);
    const url = adapter.getAuthUrl(redirectUri, state);

    return { success: true, data: { url } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Erro ao gerar URL de autenticação',
    };
  }
}

export async function handleCrmCallback(
  provider: CrmProvider,
  code: string,
  referer?: string,
): Promise<ActionResult<CrmConnectionSafe>> {
  try {
    const { orgId, supabase } = await getManagerOrgId();

    const adapter = CRMRegistry.getAdapter(provider);
    const redirectUri = getCrmRedirectUri(provider);
    // Kommo adapter needs subdomain (referer) for token exchange
    const credentials = provider === 'kommo' && 'exchangeCode' in adapter
      ? await (adapter as import('../services/kommo.adapter').KommoAdapter).exchangeCode(code, redirectUri, referer)
      : await adapter.exchangeCode(code, redirectUri);

    // Validate the connection works
    const valid = await adapter.validateConnection(credentials);
    if (!valid) {
      return { success: false, error: 'Não foi possível validar a conexão com o CRM' };
    }

    // Load existing row (if any) before writing. Reconnect must keep mapping,
    // default pipeline/stage/responsible, sync timestamps and sync logs.
    const { data: existingConn } = (await from(supabase, 'crm_connections')
      .select('id, field_mapping, credentials_encrypted')
      .eq('org_id', orgId)
      .eq('crm_provider', provider)
      .maybeSingle()) as {
      data: {
        id: string;
        field_mapping: FieldMapping | null;
        credentials_encrypted: string;
      } | null;
    };

    if (existingConn) {
      if (provider === 'kommo') {
        let existingCreds: CrmCredentials;
        try {
          existingCreds = decryptJson<CrmCredentials>(existingConn.credentials_encrypted);
        } catch {
          return {
            success: false,
            error: 'Não foi possível ler a conexão Kommo atual. Tente novamente ou desconecte manualmente.',
          };
        }
        if (kommoAccountMismatch(existingCreds.subdomain, credentials.subdomain)) {
          return {
            success: false,
            error:
              'A conta Kommo autorizada é diferente da conexão atual. Desconecte antes de ligar outra conta.',
          };
        }
      }

      // Credentials-only update — leaves field_mapping, default_pipeline_id,
      // default_stage_id, default_responsible_user_id, last_sync_at and sync
      // logs intact. Failed/cancelled OAuth never reaches here (Reconectar
      // does not delete the row).
      const { data, error } = (await from(supabase, 'crm_connections')
        .update({
          credentials_encrypted: encryptJson(credentials),
          status: 'connected',
          updated_at: new Date().toISOString(),
        } as Record<string, unknown>)
        .eq('id', existingConn.id)
        .select('id, crm_provider, field_mapping, status, last_sync_at, created_at, updated_at')
        .single()) as { data: CrmConnectionSafe | null; error: { message: string } | null };

      const qErr = handleQueryError(error, 'Erro ao atualizar conexão CRM', 'crm');
      if (qErr || !data) return qErr ?? { success: false, error: 'Erro ao atualizar conexão CRM' };
      return { success: true, data };
    }

    const { data, error } = (await from(supabase, 'crm_connections')
      .insert({
        org_id: orgId,
        crm_provider: provider,
        credentials_encrypted: encryptJson(credentials),
        field_mapping: DEFAULT_FIELD_MAPPINGS[provider],
        status: 'connected',
      } as Record<string, unknown>)
      .select('id, crm_provider, field_mapping, status, last_sync_at, created_at, updated_at')
      .single()) as { data: CrmConnectionSafe | null; error: { message: string } | null };

    const qErr = handleQueryError(error, 'Erro ao salvar conexão CRM', 'crm');
    if (qErr || !data) return qErr ?? { success: false, error: 'Erro ao salvar conexão CRM' };

    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Erro ao conectar CRM',
    };
  }
}

export async function connectRdStationCrm(
  token: string,
): Promise<ActionResult<CrmConnectionSafe>> {
  try {
    const { orgId, supabase } = await getManagerOrgId();

    const adapter = CRMRegistry.getAdapter('rdstation');
    const credentials = { access_token: token, api_key: token };

    const valid = await adapter.validateConnection(credentials);
    if (!valid) {
      return { success: false, error: 'Token inválido. Verifique e tente novamente.' };
    }

    const fieldMapping = DEFAULT_FIELD_MAPPINGS.rdstation;

    const { data, error } = (await from(supabase, 'crm_connections')
      .upsert(
        {
          org_id: orgId,
          crm_provider: 'rdstation',
          credentials_encrypted: encryptJson(credentials),
          field_mapping: fieldMapping,
          status: 'connected',
        } as Record<string, unknown>,
        { onConflict: 'org_id,crm_provider' },
      )
      .select('id, crm_provider, field_mapping, status, last_sync_at, created_at, updated_at')
      .single()) as { data: CrmConnectionSafe | null; error: { message: string } | null };

    const qErr2 = handleQueryError(error, 'Erro ao salvar conexão RD Station CRM', 'crm');
    if (qErr2 || !data) return qErr2 ?? { success: false, error: 'Erro ao salvar conexão RD Station CRM' };

    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Erro ao conectar RD Station CRM',
    };
  }
}

export async function disconnectCrm(
  provider: CrmProvider,
): Promise<ActionResult<{ disconnected: boolean }>> {
  try {
    const { orgId, supabase } = await getManagerOrgId();

    const { error } = await from(supabase, 'crm_connections')
      .delete()
      .eq('org_id', orgId)
      .eq('crm_provider', provider);

    const qErr3 = handleQueryError(error, 'Erro ao desconectar CRM', 'crm');
    if (qErr3) return qErr3;

    logAudit({ orgId, action: 'crm.disconnected', resourceType: 'integration', metadata: { provider } });
    return { success: true, data: { disconnected: true } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Erro ao desconectar CRM',
    };
  }
}

export async function updateCrmFieldMapping(
  provider: CrmProvider,
  fieldMapping: FieldMapping,
): Promise<ActionResult<CrmConnectionSafe>> {
  try {
    const { orgId, supabase } = await getManagerOrgId();

    // Preserve existing crmFieldCache when saving mapping
    const { data: existing } = (await from(supabase, 'crm_connections')
      .select('field_mapping')
      .eq('org_id', orgId)
      .eq('crm_provider', provider)
      .single()) as { data: { field_mapping: FieldMapping | null } | null };

    const merged = {
      ...fieldMapping,
      crmFieldCache: existing?.field_mapping?.crmFieldCache,
    };

    const { data, error } = (await from(supabase, 'crm_connections')
      .update({ field_mapping: merged } as Record<string, unknown>)
      .eq('org_id', orgId)
      .eq('crm_provider', provider)
      .select('id, crm_provider, field_mapping, status, last_sync_at, created_at, updated_at')
      .single()) as { data: CrmConnectionSafe | null; error: { message: string } | null };

    const qErr4 = handleQueryError(error, 'Erro ao atualizar mapeamento de campos', 'crm');
    if (qErr4 || !data) return qErr4 ?? { success: false, error: 'Erro ao atualizar mapeamento de campos' };

    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Erro ao atualizar mapeamento',
    };
  }
}

export async function fetchCrmConnections(): Promise<ActionResult<CrmConnectionSafe[]>> {
  try {
    const auth = await getAuthOrgIdResult();
    if (!auth.success) return auth;
    const { orgId, supabase } = auth.data;

    const { data, error } = (await from(supabase, 'crm_connections')
      .select('id, crm_provider, field_mapping, status, last_sync_at, created_at, updated_at')
      .eq('org_id', orgId)) as { data: CrmConnectionSafe[] | null; error: { message: string } | null };

    const qErr5 = handleQueryError(error, 'Erro ao buscar conexões CRM', 'crm');
    if (qErr5) return qErr5;

    return { success: true, data: data ?? [] };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Erro ao buscar conexões CRM',
    };
  }
}

export async function fetchCrmSyncLogs(
  provider: CrmProvider,
  limit = 10,
): Promise<ActionResult<CrmSyncLogRow[]>> {
  try {
    const auth = await getAuthOrgIdResult();
    if (!auth.success) return auth;
    const { orgId, supabase } = auth.data;

    // Get connection ID for this provider
    const { data: connection } = (await from(supabase, 'crm_connections')
      .select('id')
      .eq('org_id', orgId)
      .eq('crm_provider', provider)
      .maybeSingle()) as { data: { id: string } | null };

    if (!connection) {
      return { success: true, data: [] };
    }

    const { data, error } = (await from(supabase, 'crm_sync_log')
      .select('*')
      .eq('connection_id', connection.id)
      .order('created_at', { ascending: false })
      .limit(limit)) as { data: CrmSyncLogRow[] | null; error: { message: string } | null };

    const qErr6 = handleQueryError(error, 'Erro ao buscar logs de sincronização', 'crm');
    if (qErr6) return qErr6;

    return { success: true, data: data ?? [] };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Erro ao buscar logs',
    };
  }
}

export async function fetchCrmFields(
  provider: CrmProvider,
): Promise<ActionResult<CrmFieldOption[]>> {
  try {
    const { orgId, supabase } = await getManagerOrgId();

    const { data: connection } = (await from(supabase, 'crm_connections')
      .select('*')
      .eq('org_id', orgId)
      .eq('crm_provider', provider)
      .single()) as { data: CrmConnectionRow | null };

    if (!connection) {
      return { success: false, error: 'Conexão CRM não encontrada' };
    }

    const adapter = CRMRegistry.getAdapter(provider);
    const credentials = await ensureFreshCredentials(connection, adapter, supabase);
    const fields = await adapter.listFields(credentials);

    // Cache field labels for fallback when API is unavailable (only if custom fields were returned)
    const hasCustomFields = fields.some((f) => f.isCustom);
    if (hasCustomFields) {
      const crmFieldCache: Record<string, string> = {};
      for (const f of fields) {
        crmFieldCache[f.value] = f.label;
      }
      const existingMapping = (connection.field_mapping ?? { leads: {} }) as FieldMapping;
      await from(supabase, 'crm_connections')
        .update({ field_mapping: { ...existingMapping, crmFieldCache } } as Record<string, unknown>)
        .eq('id', connection.id);
    }

    return { success: true, data: fields };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Erro ao buscar campos do CRM',
    };
  }
}

export async function fetchAppFieldsWithCustom(): Promise<
  ActionResult<Array<{ value: string; label: string; isCustom?: boolean }>>
> {
  const baseFields = APP_LEAD_FIELDS.map((f) => ({ ...f, isCustom: false }));
  try {
    const customResult = await listCustomFields();
    if (customResult.success && customResult.data.length > 0) {
      const customFields = customResult.data.map((cf) => ({
        value: `custom_${cf.id}`,
        label: cf.field_name,
        isCustom: true,
      }));
      return { success: true, data: [...baseFields, ...customFields] };
    }
  } catch {
    /* fallback */
  }
  return { success: true, data: baseFields };
}

export async function triggerCrmSync(
  provider: CrmProvider,
): Promise<ActionResult<{ message: string }>> {
  try {
    const { orgId, supabase } = await getManagerOrgId();

    // Get connection
    const { data: connection } = (await from(supabase, 'crm_connections')
      .select('*')
      .eq('org_id', orgId)
      .eq('crm_provider', provider)
      .single()) as { data: CrmConnectionRow | null };

    if (!connection) {
      return { success: false, error: 'Conexão CRM não encontrada' };
    }

    // If stuck in syncing for more than 10 minutes, auto-reset
    if (connection.status === 'syncing') {
      const updatedAt = new Date(connection.updated_at).getTime();
      const staleMs = 10 * 60 * 1000; // 10 minutes
      if (Date.now() - updatedAt < staleMs) {
        return { success: false, error: 'Sincronização já em andamento' };
      }
      // Stale sync — reset and allow retry
      console.warn('[triggerCrmSync] Resetting stale syncing status for connection:', connection.id);
    }

    // Mark as syncing
    await from(supabase, 'crm_connections')
      .update({ status: 'syncing', updated_at: new Date().toISOString() } as Record<string, unknown>)
      .eq('id', connection.id);

    // Run sync in background with error recovery
    void CrmSyncService.syncConnection(connection.id).catch(async (err) => {
      console.error('[triggerCrmSync] Sync failed:', err);
      // Reset status so it doesn't stay stuck as 'syncing' forever
      try {
        const serviceSupabase = (await import('@/lib/supabase/service')).createServiceRoleClient();
        await from(serviceSupabase, 'crm_connections')
          .update({ status: 'error', updated_at: new Date().toISOString() } as Record<string, unknown>)
          .eq('id', connection.id);
      } catch {
        console.error('[triggerCrmSync] Failed to reset status after error');
      }
    });

    return { success: true, data: { message: 'Sincronização iniciada' } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Erro ao iniciar sincronização',
    };
  }
}
