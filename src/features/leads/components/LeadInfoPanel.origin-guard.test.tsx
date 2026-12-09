import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ usePathname: () => '/leads', useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../actions/update-lead', () => ({ updateLead: vi.fn() }));
vi.mock('@/features/cadences/components/LeadTimeline', () => ({ LeadTimeline: () => null }));
vi.mock('@/features/activities/components/ScheduleActivityForm', () => ({ ScheduleActivityForm: () => null }));
vi.mock('./LeadNotes', () => ({ LeadNotes: () => null }));
vi.mock('./LeadContactsSection', () => ({ LeadContactsSection: () => null }));
vi.mock('./LeadTimelineTab', () => ({ LeadTimelineTab: () => null }));
vi.mock('./LeadActivityTab', () => ({ LeadActivityTab: () => null }));
vi.mock('./LeadScheduleTab', () => ({ LeadScheduleTab: () => null }));
vi.mock('./GenerateBantDialog', () => ({ GenerateBantDialog: () => null }));

import { OrgContext, type OrgContextValue } from '@/features/auth/components/OrganizationProvider';

import type { LeadInfoPanelData } from './lead-info-panel.utils';
import { LeadInfoPanel } from './LeadInfoPanel';

// Dados sintéticos.
const DATA = {
  id: 'lead-1',
  cnpj: null,
  nome_fantasia: 'Empresa Fictícia',
  razao_social: null,
  first_name: null,
  last_name: null,
  job_title: null,
  lead_source: 'Outbound',
  canal: 'Indicação',
  segmento: null,
  email: null,
  emails: null,
  telefone: null,
  phones: null,
  porte: null,
  cnae: null,
  situacao_cadastral: null,
  faturamento_estimado: null,
  endereco: null,
  socios: null,
  fit_score: null,
  engagement_score: null,
  status: 'new',
  enrichment_status: null,
  notes: null,
  instagram: null,
  linkedin: null,
  website: null,
  custom_field_values: null,
  assigned_to: null,
  created_at: null,
} as LeadInfoPanelData;

type Ctx = { isManager: boolean; leadOriginGuard?: boolean } | null;

function renderEditing(ctx: Ctx, data: LeadInfoPanelData = DATA) {
  const ui = <LeadInfoPanel data={data} />;
  render(ctx === null ? ui : <OrgContext.Provider value={{ ...ctx, members: [] } as unknown as OrgContextValue}>{ui}</OrgContext.Provider>);
  return userEvent.setup().click(screen.getByRole('button', { name: 'Editar lead' }));
}

const EMPTY = { ...DATA, lead_source: null, canal: '' } as LeadInfoPanelData;

describe('LeadInfoPanel — Origem e Sub-origem em edição', () => {
  it.each([
    ['SDR', { isManager: false }],
    ['SDR com a chave explicitamente ligada', { isManager: false, leadOriginGuard: true }],
    ['sem contexto da organização', null],
  ])('%s, valores preenchidos: os dois campos ficam só de leitura, com a dica', async (_name, ctx) => {
    await renderEditing(ctx as Ctx);

    for (const key of ['lead_source', 'canal']) {
      expect(screen.getByTestId(`origin-readonly-${key}`)).toHaveTextContent('Somente o gestor altera');
    }
    expect(screen.getByTestId('origin-readonly-canal')).toHaveTextContent('Indicação');
    expect(screen.queryByText('Selecione a origem')).not.toBeInTheDocument();
    expect(screen.queryByText('Selecione o canal')).not.toBeInTheDocument();
  });

  it('SDR com campos vazios: continuam editáveis', async () => {
    await renderEditing({ isManager: false }, EMPTY);

    expect(screen.queryByTestId('origin-readonly-lead_source')).not.toBeInTheDocument();
    expect(screen.queryByTestId('origin-readonly-canal')).not.toBeInTheDocument();
    expect(screen.getByText('Selecione a origem')).toBeInTheDocument();
    expect(screen.getByText('Selecione o canal')).toBeInTheDocument();
  });

  it('SDR com só um campo preenchido: trava só esse', async () => {
    await renderEditing({ isManager: false }, { ...DATA, canal: null } as LeadInfoPanelData);

    expect(screen.getByTestId('origin-readonly-lead_source')).toBeInTheDocument();
    expect(screen.queryByTestId('origin-readonly-canal')).not.toBeInTheDocument();
    expect(screen.getByText('Selecione o canal')).toBeInTheDocument();
  });

  it('chave lead_origin_guard desligada: SDR edita normalmente', async () => {
    await renderEditing({ isManager: false, leadOriginGuard: false });

    expect(screen.queryByTestId('origin-readonly-lead_source')).not.toBeInTheDocument();
    expect(screen.queryByTestId('origin-readonly-canal')).not.toBeInTheDocument();
    expect(screen.queryByText('Somente o gestor altera')).not.toBeInTheDocument();
  });

  it('gestor: continua com os campos editáveis', async () => {
    await renderEditing({ isManager: true });

    expect(screen.queryByTestId('origin-readonly-lead_source')).not.toBeInTheDocument();
    expect(screen.queryByTestId('origin-readonly-canal')).not.toBeInTheDocument();
    expect(screen.queryByText('Somente o gestor altera')).not.toBeInTheDocument();
    expect(screen.getAllByRole('combobox').length).toBeGreaterThanOrEqual(2);
  });
});
