import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LeadCardInsights } from './LeadCardInsights';

const A = '6f1c2a3e-0000-4000-8000-00000000000a';
const B = '6f1c2a3e-0000-4000-8000-00000000000b';
const fetchMock = vi.fn();
const reply = (data: unknown) => ({ ok: true, json: async () => ({ success: true, data }) });

describe('LeadCardInsights', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('lê pela rota GET, com tempo limite, e mostra o que veio', async () => {
    fetchMock.mockResolvedValue(reply([{ id: 'tier', label: 'Tier', value: 'Tier A' }]));
    render(<LeadCardInsights leadId={A} />);

    expect(await screen.findByText('Tier A')).toBeInTheDocument();
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`/api/cockpit/lead-card-insights?leadId=${A}`);
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ cache: 'no-store', signal: expect.any(AbortSignal) });
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBeUndefined();
  });

  it.each([
    ['número é reais', 500000, 'R$ 500.000,00'],
    ['texto sem ponto é centavos', '15000000', 'R$ 150.000,00'],
    ['texto com ponto é reais', '1094.4', 'R$ 1.094,40'],
  ])('moeda: %s', async (_name, amount, shown) => {
    fetchMock.mockResolvedValue(reply([{ id: 'faturamento', label: 'Faturamento (último mês)', value: String(amount), amount }]));
    render(<LeadCardInsights leadId={A} />);

    expect(await screen.findByText(shown)).toBeInTheDocument();
  });

  it('valor não formatável aparece como veio, sem R$', async () => {
    fetchMock.mockResolvedValue(reply([{ id: 'faturamento', label: 'Faturamento (último mês)', value: 'uns 50 mil' }]));
    render(<LeadCardInsights leadId={A} />);

    expect(await screen.findByText('uns 50 mil')).toBeInTheDocument();
    expect(screen.getByTestId('lead-insight-faturamento').textContent).not.toContain('R$');
  });

  it('texto longo começa recolhido', async () => {
    const value = `${'palavra '.repeat(40)}FIM`;
    fetchMock.mockResolvedValue(reply([{ id: 'gaps', label: 'Gaps da ligação', value }]));
    render(<LeadCardInsights leadId={A} />);

    expect(await screen.findByText('Ver tudo')).toBeInTheDocument();
    expect(screen.getByTestId('lead-insight-gaps').querySelector('details')).not.toHaveAttribute('open');
    expect(screen.getByTestId('lead-insight-gaps').querySelector('summary')?.textContent).not.toContain('FIM');
  });

  it.each([
    ['nada preenchido', () => reply([])],
    ['falha', () => ({ ok: false, json: async () => ({}) })],
    ['resposta de erro', () => ({ ok: true, json: async () => ({ success: false, error: 'x' }) })],
  ])('%s: não desenha nada', async (_name, response) => {
    fetchMock.mockResolvedValue(response());
    const { container } = render(<LeadCardInsights leadId={A} />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await Promise.resolve();
    expect(container).toBeEmptyDOMElement();
  });

  it('trocou de lead: o dado do anterior some na hora', async () => {
    fetchMock.mockResolvedValueOnce(reply([{ id: 'tier', label: 'Tier', value: 'Tier A' }])).mockReturnValue(new Promise(() => {}));
    const { rerender } = render(<LeadCardInsights leadId={A} />);
    await screen.findByText('Tier A');

    rerender(<LeadCardInsights leadId={B} />);

    expect(screen.queryByText('Tier A')).not.toBeInTheDocument();
  });

  it('identificador que não é de lead real não consulta', () => {
    render(<LeadCardInsights leadId="lead-1" />);

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
