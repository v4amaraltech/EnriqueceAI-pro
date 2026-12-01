'use client';

import { useCallback, useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { enrollLeads } from '@/features/cadences/actions/manage-cadences';
import type { AutoSendItem } from '@/features/cadences/components/AutoSendConfirmation';
import {
  type CadenceAutoSend,
  MAX_AUTO_SEND_BATCH,
  autoSendLimitMessage,
} from '@/features/cadences/utils/auto-send';
import { fetchActiveCadences } from '@/features/leads/actions/fetch-active-cadences';

import { fetchCadencesWithAvailability } from '../actions/fetch-cadences-with-availability';
import type { AvailableCadence, ForecastDay, SubOriginCount } from '../types/start-new-leads';

interface UseStartNewLeadsReturn {
  cadences: AvailableCadence[];
  isLoading: boolean;
  totalAvailable: number;
  availableLeadIds: string[];
  forecast: ForecastDay[];
  selectedIds: Set<string>;
  toggleCadence: (id: string) => void;
  subOrigins: SubOriginCount[];
  selectedCanais: Set<string>;
  toggleCanal: (canal: string) => void;
  quantity: number;
  setQuantity: (n: number) => void;
  /** Cadências escolhidas que enviam sozinhas, com quantos leads cada uma recebe. */
  autoSendPlan: AutoSendItem[];
  /** Sem saber quem envia sozinha ('ok'), nada é iniciado. */
  autoSendStatus: 'loading' | 'ok' | 'error';
  retryAutoSend: () => void;
  startLeads: (options?: { confirmAutoSend?: boolean }) => void;
  isStarting: boolean;
  todayActivities: number;
  newActivitiesPerDay: (dayOffset: number) => number;
}

const DAY_MULTIPLIERS = [1.0, 0.3, 0.2, 0.15, 0.1];

/** Round-robin: lead 0 → cadência 0, lead 1 → cadência 1… cada lead em UMA cadência. */
function distribute(leadIds: string[], cadenceIds: string[]): Map<string, string[]> {
  const buckets = new Map<string, string[]>(cadenceIds.map((id) => [id, []]));
  if (cadenceIds.length === 0) return buckets;
  leadIds.forEach((leadId, i) => buckets.get(cadenceIds[i % cadenceIds.length]!)!.push(leadId));
  return buckets;
}

function getBusinessDayLabels(count: number): string[] {
  const labels: string[] = [];
  const dayNames = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
  const now = new Date();
  const current = new Date(now);

  for (let i = 0; labels.length < count; i++) {
    const day = current.getDay();
    if (day !== 0 && day !== 6) {
      labels.push(labels.length === 0 ? 'hoje' : dayNames[day]!);
    }
    current.setDate(current.getDate() + 1);
  }
  return labels;
}

function buildForecast(
  _quantity: number,
  _selectedCadences: AvailableCadence[],
): ForecastDay[] {
  const dayLabels = getBusinessDayLabels(5);

  return dayLabels.map((dayLabel, i) => {
    // Mock existing activities (will be replaced by RPC later)
    const existingActivities = Math.floor(Math.random() * 21) + 20;

    return {
      dayOffset: i,
      dayLabel,
      existingActivities,
    };
  });
}

export function useStartNewLeads(open: boolean): UseStartNewLeadsReturn {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [cadences, setCadences] = useState<AvailableCadence[]>([]);
  const [totalAvailable, setTotalAvailable] = useState(0);
  const [availableLeadIds, setAvailableLeadIds] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [subOrigins, setSubOrigins] = useState<SubOriginCount[]>([]);
  const [selectedCanais, setSelectedCanais] = useState<Set<string>>(new Set());
  const [quantity, setQuantity] = useState(10);
  const [isStarting, setIsStarting] = useState(false);
  const [autoSendById, setAutoSendById] = useState<Map<string, CadenceAutoSend>>(new Map());
  const [autoSendStatus, setAutoSendStatus] = useState<'loading' | 'ok' | 'error'>('loading');

  const loadAutoSendInfo = useCallback(async () => {
    const active = await fetchActiveCadences({ withAutoSend: true }).catch(() => null);
    if (!active?.success) {
      setAutoSendStatus('error');
      return;
    }
    setAutoSendById(
      new Map(active.data.flatMap((c) => (c.auto_send ? [[c.id, c.auto_send] as const] : []))),
    );
    setAutoSendStatus('ok');
  }, []);

  const retryAutoSend = useCallback(() => {
    setAutoSendStatus('loading');
    startTransition(loadAutoSendInfo);
  }, [loadAutoSendInfo]);

  // Memoized so the effect only re-runs when the canal filter actually changes
  // (the Set identity only changes on toggle)
  const canaisArr = useMemo(() => [...selectedCanais].sort(), [selectedCanais]);

  // Load data when modal opens, and reload when the sub-origin filter changes
  useEffect(() => {
    if (open) {
      startTransition(async () => {
        const [result] = await Promise.all([
          fetchCadencesWithAvailability({ canais: canaisArr }),
          loadAutoSendInfo(),
        ]);
        if (result.success) {
          setCadences(result.data.cadences);
          setTotalAvailable(result.data.totalAvailable);
          setAvailableLeadIds(result.data.availableLeadIds);
          setSubOrigins(result.data.subOrigins);
        }
        setLoaded(true);
      });
    }
    if (!open) {
      startTransition(() => {
        setLoaded(false);
        setCadences([]);
        setSelectedIds(new Set());
        setSubOrigins([]);
        setSelectedCanais(new Set());
        setQuantity(10);
        setTotalAvailable(0);
        setAvailableLeadIds([]);
        setAutoSendById(new Map());
        setAutoSendStatus('loading');
      });
    }
  }, [open, canaisArr, loadAutoSendInfo]);

  const toggleCadence = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleCanal = useCallback((canal: string) => {
    setSelectedCanais((prev) => {
      const next = new Set(prev);
      if (next.has(canal)) next.delete(canal);
      else next.add(canal);
      return next;
    });
  }, []);

  const selectedCadences = useMemo(
    () => cadences.filter((c) => selectedIds.has(c.id)),
    [cadences, selectedIds],
  );

  const leadsPerCadence = useCallback(
    (_c: AvailableCadence) => {
      if (selectedCadences.length === 0) return 0;
      return Math.ceil(quantity / selectedCadences.length);
    },
    [quantity, selectedCadences.length],
  );

  const todayActivities = useMemo(
    () =>
      selectedCadences.reduce(
        (sum, c) => sum + leadsPerCadence(c) * c.firstDayActivities,
        0,
      ),
    [selectedCadences, leadsPerCadence],
  );

  const newActivitiesPerDay = useCallback(
    (dayOffset: number) => {
      const multiplier = DAY_MULTIPLIERS[dayOffset] ?? 0.1;
      return Math.round(todayActivities * multiplier);
    },
    [todayActivities],
  );

  const forecast = useMemo(
    () => buildForecast(quantity, selectedCadences),
    [quantity, selectedCadences],
  );

  const autoSendPlan = useMemo(() => {
    const buckets = distribute(availableLeadIds.slice(0, quantity), [...selectedIds]);
    return [...buckets].flatMap(([id, leadIds]) => {
      const autoSend = autoSendById.get(id);
      if (!autoSend || leadIds.length === 0) return [];
      const name = cadences.find((c) => c.id === id)?.name ?? 'Cadência';
      return [{ id, name, autoSend, count: leadIds.length }];
    });
  }, [availableLeadIds, quantity, selectedIds, autoSendById, cadences]);

  const startLeads = useCallback((options?: { confirmAutoSend?: boolean }) => {
    if (selectedIds.size === 0 || availableLeadIds.length === 0) return;
    // Sem a classificação, o servidor recusaria só uma parte do lote.
    if (autoSendStatus !== 'ok') return;

    // Confere o teto antes de inscrever qualquer um, para não deixar pela metade.
    const overLimit = autoSendPlan.find((item) => item.count > MAX_AUTO_SEND_BATCH);
    if (overLimit) {
      toast.error(`${overLimit.name}: ${autoSendLimitMessage(overLimit.count)}`);
      return;
    }

    setIsStarting(true);
    const buckets = distribute(availableLeadIds.slice(0, quantity), [...selectedIds]);

    // Distribute leads across cadences (Meetime style — each lead in ONE cadence)
    startTransition(async () => {
      let totalEnrolled = 0;
      let totalErrors = 0;
      const cadenceNames: string[] = [];
      const refused: string[] = [];

      for (const [cadenceId, leadIds] of buckets) {
        if (leadIds.length === 0) continue;
        const confirm = options?.confirmAutoSend === true && autoSendById.has(cadenceId);
        const result = confirm
          ? await enrollLeads(cadenceId, leadIds, 'active', { confirmAutoSend: true })
          : await enrollLeads(cadenceId, leadIds);
        if (result.success) {
          totalEnrolled += result.data.enrolled;
          totalErrors += result.data.errors.length;
          if (result.data.enrolled > 0) {
            const cad = cadences.find((c) => c.id === cadenceId);
            if (cad) cadenceNames.push(cad.name);
          }
        } else {
          const name = cadences.find((c) => c.id === cadenceId)?.name ?? 'Cadência';
          refused.push(`${name}: ${leadIds.length} lead(s) não inscrito(s). ${result.error}`);
        }
      }

      for (const message of refused) toast.error(message);

      if (totalEnrolled > 0) {
        const first = cadenceNames[0] ?? '';
        const rest = cadenceNames.length > 1 ? ` e ${cadenceNames.length - 1} outra${cadenceNames.length > 2 ? 's' : ''}` : '';
        toast.success(`${totalEnrolled} lead${totalEnrolled > 1 ? 's' : ''} iniciado${totalEnrolled > 1 ? 's' : ''} em ${first}${rest}`);
        if (totalErrors > 0) {
          toast.warning(`${totalErrors} erro(s) ao inscrever`);
        }
      } else if (refused.length === 0) {
        toast.error('Erro ao inscrever leads nas cadências');
      }

      setIsStarting(false);
      router.refresh();
    });
  }, [
    selectedIds,
    availableLeadIds,
    quantity,
    cadences,
    router,
    autoSendPlan,
    autoSendById,
    autoSendStatus,
  ]);

  return {
    cadences,
    isLoading: isPending && !loaded,
    totalAvailable,
    availableLeadIds,
    forecast,
    selectedIds,
    toggleCadence,
    subOrigins,
    selectedCanais,
    toggleCanal,
    quantity,
    setQuantity,
    autoSendPlan,
    autoSendStatus,
    retryAutoSend,
    startLeads,
    isStarting,
    todayActivities,
    newActivitiesPerDay,
  };
}
