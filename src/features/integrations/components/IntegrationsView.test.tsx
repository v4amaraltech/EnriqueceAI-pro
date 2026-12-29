import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { Api4ComConnectionSafe, Api4ComOrgOverview, CalendarConnectionSafe, CrmConnectionSafe, GmailConnectionSafe, WhatsAppConnectionSafe } from '../types';
import { IntegrationsView } from './IntegrationsView';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => ({ get: vi.fn().mockReturnValue(null) }),
}));

vi.mock('next/image', () => ({
  // eslint-disable-next-line jsx-a11y/alt-text, @next/next/no-img-element
  default: (props: React.ImgHTMLAttributes<HTMLImageElement>) => <img {...props} />,
}));

vi.mock('../actions/manage-gmail', () => ({
  getGmailAuthUrl: vi.fn(),
  disconnectGmail: vi.fn(),
}));

vi.mock('../actions/manage-apollo', () => ({
  deleteApolloConnection: vi.fn(),
}));

vi.mock('../actions/manage-whatsapp', () => ({
  disconnectEvolutionWhatsApp: vi.fn(),
}));

vi.mock('../actions/manage-api4com-org', () => ({
  assignApi4ComExtension: vi.fn(),
  disconnectApi4ComOrg: vi.fn(),
  setWebphoneEnabled: vi.fn(),
  syncApi4ComExtensions: vi.fn(),
  saveApi4ComOrgSettings: vi.fn(),
}));

vi.mock('../actions/manage-api4com', () => ({
  disconnectApi4Com: vi.fn(),
}));

vi.mock('@/features/billing/services/feature-flags', () => ({
  checkFeature: vi.fn().mockReturnValue(true),
}));

vi.mock('@/features/cadences/components/WebhookEndpointsManager', () => ({
  WebhookEndpointsManager: () => <div data-testid="webhook-manager" />,
}));

vi.mock('./Api4ComConfigModal', () => ({
  Api4ComConfigModal: () => null,
}));

vi.mock('./ApolloConfigModal', () => ({
  ApolloConfigModal: () => null,
}));

vi.mock('./CrmFieldMappingModal', () => ({
  CrmFieldMappingModal: () => null,
}));

vi.mock('./RdStationTokenModal', () => ({
  RdStationTokenModal: () => null,
}));

vi.mock('./SignatureEditor', () => ({
  SignatureEditor: () => null,
}));

vi.mock('./WhatsAppEvolutionModal', () => ({
  WhatsAppEvolutionModal: () => null,
}));

vi.mock('../actions/manage-crm', () => ({
  getCrmAuthUrl: vi.fn(),
  disconnectCrm: vi.fn(),
  triggerCrmSync: vi.fn(),
}));

vi.mock('../hooks/useEvolutionWhatsApp', () => ({
  useEvolutionWhatsApp: () => ({
    step: 'idle' as const,
    qrBase64: null,
    phone: null,
    error: null,
    connect: vi.fn(),
    refreshQr: vi.fn(),
  }),
}));


const gmailConnected: GmailConnectionSafe = {
  id: 'gmail-1',
  email_address: 'user@gmail.com',
  custom_signature: null,
  status: 'connected',
  created_at: '2026-02-15T10:00:00Z',
  updated_at: '2026-02-15T10:00:00Z',
};

const _whatsappConnected: WhatsAppConnectionSafe = {
  id: 'wa-1',
  phone_number_id: '123456789',
  business_account_id: 'BA-987',
  status: 'connected',
  created_at: '2026-02-15T10:00:00Z',
  updated_at: '2026-02-15T10:00:00Z',
};

const calendarConnected: CalendarConnectionSafe = {
  id: 'cal-1',
  calendar_email: 'user@gmail.com',
  status: 'connected',
  created_at: '2026-02-15T10:00:00Z',
  updated_at: '2026-02-15T10:00:00Z',
};

const api4comConnected: Api4ComConnectionSafe = {
  id: 'voip-1',
  ramal: '1014',
  base_url: 'https://api.api4com.com/api/v1/',
  sip_domain: null,
  org_sip_domain: null,
  has_api_key: true,
  has_sip_password: false,
  org_managed: false,
  status: 'connected',
  created_at: '2026-02-15T10:00:00Z',
  updated_at: '2026-02-15T10:00:00Z',
};

const kommoConnected: CrmConnectionSafe = {
  id: 'crm-kommo-1',
  crm_provider: 'kommo',
  field_mapping: { leads: { email: 'EMAIL' } },
  status: 'connected',
  last_sync_at: '2026-12-01T10:00:00Z',
  created_at: '2026-02-15T10:00:00Z',
  updated_at: '2026-02-15T10:00:00Z',
};

const defaultProps = { gmail: null, whatsapp: null, crmConnections: [], calendar: null, api4com: null, evolutionInstance: null, apollo: null, planFeatures: { enrichment: 'full' as const, crm: true, calendar: true }, isManager: true, myWhatsAppCall: { userId: 'user-1', name: 'Você', session: null } };

describe('IntegrationsView', () => {
  it('should render integrations header', () => {
    render(<IntegrationsView {...defaultProps} />);
    expect(screen.getByText('Integrações')).toBeInTheDocument();
  });

  it('should show unified Google card with description', () => {
    render(<IntegrationsView {...defaultProps} />);
    expect(screen.getByText('Google')).toBeInTheDocument();
    expect(screen.getByText(/Sincronize e-mails e compromissos/)).toBeInTheDocument();
  });

  it('should show connect button when Google not connected', () => {
    render(<IntegrationsView {...defaultProps} />);
    // Google section shows a generic "Conectar" button
    expect(screen.getAllByText('Conectar').length).toBeGreaterThanOrEqual(1);
  });

  it('should show WhatsApp card', () => {
    render(<IntegrationsView {...defaultProps} />);
    expect(screen.getByText('WhatsApp')).toBeInTheDocument();
  });

  it('should let a SDR self-pair their WhatsApp Call number', () => {
    render(<IntegrationsView {...defaultProps} isManager={false} />);
    expect(screen.getByText('WhatsApp Call')).toBeInTheDocument();
    expect(screen.getByText('Parear meu número')).toBeInTheDocument();
    // SDR vê o auto-pareamento, não o link de gestão de números.
    expect(screen.queryByText('Gerenciar números')).not.toBeInTheDocument();
  });

  it('should show the SDR connected number on the WhatsApp Call row', () => {
    render(
      <IntegrationsView
        {...defaultProps}
        isManager={false}
        myWhatsAppCall={{
          userId: 'user-1',
          name: 'Ismael',
          session: { status: 'connected', phoneNumber: '+5511999990000', serviceSessionId: 'sess-1' },
        }}
      />,
    );
    expect(screen.getByText(/Conectado: \+5511999990000/)).toBeInTheDocument();
    expect(screen.getByText('Reparear')).toBeInTheDocument();
  });

  it('should show the manage-numbers link to a manager', () => {
    render(<IntegrationsView {...defaultProps} isManager={true} />);
    // Fica escondido até abrir a seta da linha.
    expect(screen.queryByText('Gerenciar números')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mais opções de WhatsApp Call' }));
    expect(screen.getByText('Gerenciar números')).toBeInTheDocument();
    expect(screen.queryByText('Parear meu número')).not.toBeInTheDocument();
  });

  it('should show email address when Gmail connected', () => {
    render(<IntegrationsView {...defaultProps} gmail={gmailConnected} />);
    expect(screen.getByText(/user@gmail\.com/)).toBeInTheDocument();
  });

  it('should show connected status for Google', () => {
    render(<IntegrationsView {...defaultProps} gmail={gmailConnected} />);
    expect(screen.getAllByText('Conectado').length).toBeGreaterThanOrEqual(1);
  });

  it('should show disconnect button when Google connected', () => {
    render(<IntegrationsView {...defaultProps} gmail={gmailConnected} />);
    expect(screen.getAllByText('Desconectar').length).toBeGreaterThanOrEqual(1);
  });

  it('should show WhatsApp description when not connected', () => {
    render(<IntegrationsView {...defaultProps} />);
    expect(screen.getByText(/Integre o WhatsApp para enviar mensagens/)).toBeInTheDocument();
  });

  it('should show error status for Google when Gmail has error', () => {
    render(
      <IntegrationsView
        {...defaultProps}
        gmail={{ ...gmailConnected, status: 'error' }}
      />,
    );
    expect(screen.getByText('Erro')).toBeInTheDocument();
  });

  it('should show connected status when only calendar connected', () => {
    render(<IntegrationsView {...defaultProps} calendar={calendarConnected} />);
    expect(screen.getByText(/user@gmail\.com/)).toBeInTheDocument();
    expect(screen.getAllByText('Conectado').length).toBeGreaterThanOrEqual(1);
  });

  it('should show single email when both Gmail and Calendar connected', () => {
    render(
      <IntegrationsView
        {...defaultProps}
        gmail={gmailConnected}
        calendar={calendarConnected}
      />,
    );
    expect(screen.getByText(/user@gmail\.com/)).toBeInTheDocument();
    expect(screen.getAllByText('Conectado').length).toBeGreaterThanOrEqual(1);
  });

  it('should show error status for Google when calendar has error', () => {
    render(
      <IntegrationsView
        {...defaultProps}
        calendar={{ ...calendarConnected, status: 'error' }}
      />,
    );
    expect(screen.getAllByText('Erro').length).toBeGreaterThanOrEqual(1);
  });

  it('should show API4Com card with description', () => {
    render(<IntegrationsView {...defaultProps} />);
    expect(screen.getByText('API4Com')).toBeInTheDocument();
    expect(screen.getByText(/Integração automática com sistema de ligações/)).toBeInTheDocument();
  });

  it('should show connect buttons when not connected', () => {
    render(<IntegrationsView {...defaultProps} />);
    // All connect buttons use generic "Conectar" label
    expect(screen.getAllByText('Conectar').length).toBeGreaterThanOrEqual(3);
  });

  it('shows Reconectar next to Desconectar for a connected Kommo without requiring disconnect', async () => {
    const { getCrmAuthUrl } = await import('../actions/manage-crm');
    vi.mocked(getCrmAuthUrl).mockResolvedValue({
      success: true,
      data: { url: 'https://www.kommo.com/oauth?x=1' },
    });

    render(<IntegrationsView {...defaultProps} crmConnections={[kommoConnected]} />);
    expect(screen.getByText('Reconectar')).toBeInTheDocument();
    expect(screen.getByText('Desconectar')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Reconectar'));
    await vi.waitFor(() => {
      expect(getCrmAuthUrl).toHaveBeenCalledWith('kommo');
    });
  });

  it('should show ramal and Gerenciar button when API4Com connected', () => {
    render(<IntegrationsView {...defaultProps} api4com={api4comConnected} />);
    expect(screen.getByText(/Ramal 1014/)).toBeInTheDocument();
    // Na linha fica só Desconectar; Testar/Gerenciar aparecem ao abrir a seta.
    expect(screen.getByText('Desconectar')).toBeInTheDocument();
    expect(screen.queryByText('Gerenciar')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mais opções de API4Com' }));
    expect(screen.getByText('Gerenciar')).toBeInTheDocument();
    expect(screen.getByText('Testar')).toBeInTheDocument();
  });

  it('should show connected status for API4Com', () => {
    render(<IntegrationsView {...defaultProps} api4com={api4comConnected} />);
    expect(screen.getAllByText('Conectado').length).toBeGreaterThanOrEqual(1);
  });

  it('should show error status for API4Com when error', () => {
    render(
      <IntegrationsView
        {...defaultProps}
        api4com={{ ...api4comConnected, status: 'error' }}
      />,
    );
    expect(screen.getAllByText('Erro').length).toBeGreaterThanOrEqual(1);
  });

  it('esconde Desconectar da API4Com para o SDR quando a org tem token', () => {
    render(
      <IntegrationsView {...defaultProps} isManager={false} api4com={{ ...api4comConnected, org_managed: true }} />,
    );
    expect(screen.getByText(/Ramal 1014/)).toBeInTheDocument();
    expect(screen.queryByText('Desconectar')).not.toBeInTheDocument();
  });

  const orgOverview: Api4ComOrgOverview = {
    settings: { configured: true, base_url: 'https://api.api4com.com/api/v1/', sip_domain: 'v4amaral.api4com.com', last_synced_at: null },
    team: [
      { userId: 'u1', name: 'Vinicius', email: 'v@x.com', role: 'manager', ramal: '1014', hasSipPassword: true, syncedAt: null, hasOwnToken: true, webphoneEnabled: true },
      { userId: 'u2', name: 'Ismael', email: 'i@x.com', role: 'sdr', ramal: null, hasSipPassword: false, syncedAt: null, hasOwnToken: false, webphoneEnabled: false },
      { userId: 'u3', name: 'Matheus', email: 'm@x.com', role: 'sdr', ramal: '1028', hasSipPassword: false, syncedAt: null, hasOwnToken: false, webphoneEnabled: false },
    ],
  };

  it('gestor com token da org vê um cartão só, com a situação de cada pessoa', () => {
    render(<IntegrationsView {...defaultProps} api4com={api4comConnected} api4comOrg={orgOverview} />);
    // A linha individual (Ramal 1014 · Gerenciar/Desconectar) some.
    expect(screen.queryByText(/Ramal 1014/)).not.toBeInTheDocument();
    expect(screen.queryByText('Gerenciar')).not.toBeInTheDocument();
    expect(screen.getByText('1 de 3 prontos para ligar')).toBeInTheDocument();
    // Começa minimizado: a tabela do time só aparece ao clicar no resumo.
    expect(screen.queryByText('Pronto')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mais opções de API4Com' }));
    expect(screen.getByText('Pronto')).toBeInTheDocument();
    expect(screen.getByText('Sem ramal')).toBeInTheDocument();
    expect(screen.getByText('Falta sincronizar')).toBeInTheDocument();
    expect(screen.getByLabelText('Ramal de Ismael')).toBeInTheDocument();
    expect(screen.queryByText(/token próprio/)).not.toBeInTheDocument();
  });

  it('gestor sem token da org continua vendo o ramal individual', () => {
    render(
      <IntegrationsView
        {...defaultProps}
        api4com={api4comConnected}
        api4comOrg={{ settings: { configured: false, base_url: null, sip_domain: null, last_synced_at: null }, team: [] }}
      />,
    );
    expect(screen.getByText(/Ramal 1014/)).toBeInTheDocument();
    expect(screen.getByText('Configurar token')).toBeInTheDocument();
  });

  it('mantém Desconectar da API4Com para o gestor mesmo com token da org', () => {
    render(<IntegrationsView {...defaultProps} api4com={{ ...api4comConnected, org_managed: true }} />);
    expect(screen.getByText('Desconectar')).toBeInTheDocument();
  });

});
