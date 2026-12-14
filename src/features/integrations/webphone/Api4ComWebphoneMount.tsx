'use client';

import { useEffect, useState } from 'react';

import { getWebphoneSipConfig } from '@/features/calls/actions/get-webphone-sip-config';

import { WebphonePanel } from './WebphonePanel';
import { startWebphone, stopWebphone } from './webphone-client';
import { startWebphoneConflictReporting } from './webphone-conflict-report';

/**
 * Liga o webphone da aba quando o gestor liberou para o usuário e monta o
 * painel flutuante (bloco 3). Para quem não tem o webphone liberado não
 * renderiza nada — nem o pill.
 */
export function Api4ComWebphoneMount() {
  const [enabled, setEnabled] = useState(false);
  const [liveListen, setLiveListen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const stopReporting = startWebphoneConflictReporting();
    getWebphoneSipConfig()
      .then((r) => {
        if (cancelled || !r.success || !r.data.enabled) return;
        setEnabled(true);
        setLiveListen(r.data.liveListen);
        return startWebphone({
          sipDomain: r.data.sipDomain,
          ramal: r.data.ramal,
          sipPassword: r.data.sipPassword,
          liveListen: r.data.liveListen,
        });
      })
      .catch((err: unknown) => console.error('[webphone] start failed:', err));
    return () => {
      cancelled = true;
      stopReporting();
      stopWebphone();
    };
  }, []);

  if (!enabled) return null;
  return <WebphonePanel liveListen={liveListen} />;
}
