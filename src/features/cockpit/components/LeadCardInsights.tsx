'use client';

import { useEffect, useState } from 'react';

import type { ActionResult } from '@/lib/actions/action-result';
import { isUuid } from '@/lib/utils/uuid';

import { formatBRL } from '@/features/leads/components/CurrencyInput';

import type { LeadInsight } from '../utils/lead-card-insights';

/** Acima disto o texto começa recolhido. */
const LONG_TEXT = 140;
const TIMEOUT_MS = 10_000;

const isLong = (value: string) => value.length > LONG_TEXT || value.split('\n').length > 3;

async function fetchLeadInsights(leadId: string): Promise<LeadInsight[]> {
  try {
    const res = await fetch(`/api/cockpit/lead-card-insights?leadId=${encodeURIComponent(leadId)}`, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return [];
    const body = (await res.json()) as ActionResult<LeadInsight[]>;
    return body.success && Array.isArray(body.data) ? body.data : [];
  } catch {
    return [];
  }
}

/**
 * Tier, faturamento, gaps e oportunidades do lead (flag `lead_card_insights_v1`). Carrega à parte, sem segurar o
 * cartão nem o discador. Sem nada para mostrar (ou desligado, ou falha), não desenha nada.
 */
export function LeadCardInsights({ leadId }: { leadId: string }) {
  const [loaded, setLoaded] = useState<{ leadId: string; items: LeadInsight[] } | null>(null);

  useEffect(() => {
    if (!isUuid(leadId)) return;
    let cancelled = false;
    void fetchLeadInsights(leadId).then((items) => {
      if (!cancelled) setLoaded({ leadId, items });
    });
    return () => {
      cancelled = true;
    };
  }, [leadId]);

  // Nunca mostra o dado do lead anterior enquanto o novo carrega.
  const items = loaded?.leadId === leadId ? loaded.items : [];
  if (items.length === 0) return null;

  return (
    <dl className="space-y-2 rounded-md border p-3 text-xs" data-testid="lead-insights">
      {items.map((item) => (
        <div key={item.id} data-testid={`lead-insight-${item.id}`}>
          <dt className="text-muted-foreground font-medium">{item.label}</dt>
          <dd className="break-words whitespace-pre-wrap">
            {item.amount !== undefined ? (
              `R$ ${formatBRL(item.amount)}`
            ) : isLong(item.value) ? (
              <details key={leadId} className="group">
                <summary className="cursor-pointer">
                  <span className="group-open:hidden">{item.value.split('\n').slice(0, 3).join('\n').slice(0, LONG_TEXT).trimEnd()}… </span>
                  <span className="underline underline-offset-2 group-open:hidden">Ver tudo</span>
                  <span className="hidden underline underline-offset-2 group-open:inline">Recolher</span>
                </summary>
                <p className="mt-1">{item.value}</p>
              </details>
            ) : (
              item.value
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
