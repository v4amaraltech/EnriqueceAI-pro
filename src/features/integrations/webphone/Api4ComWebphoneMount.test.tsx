import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ stopReporting: vi.fn(), startReporting: vi.fn() }));

vi.mock('@/features/calls/actions/get-webphone-sip-config', () => ({
  getWebphoneSipConfig: async () => ({ success: true, data: { enabled: false, reason: 'not_enabled' } }),
}));
vi.mock('./WebphonePanel', () => ({ WebphonePanel: () => null }));
vi.mock('./webphone-client', () => ({ startWebphone: vi.fn(), stopWebphone: vi.fn() }));
vi.mock('./webphone-conflict-report', () => ({ startWebphoneConflictReporting: mocks.startReporting }));

import { Api4ComWebphoneMount } from './Api4ComWebphoneMount';

describe('Api4ComWebphoneMount', () => {
  afterEach(() => cleanup());

  it('observa os conflitos enquanto está montado e para ao desmontar', () => {
    mocks.startReporting.mockReturnValue(mocks.stopReporting);
    const view = render(<Api4ComWebphoneMount />);
    expect(mocks.startReporting).toHaveBeenCalledTimes(1);

    view.unmount();
    expect(mocks.stopReporting).toHaveBeenCalledTimes(1);
  });
});
