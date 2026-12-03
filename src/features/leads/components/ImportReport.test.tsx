import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }));

import type { ImportLeadsResult } from '../actions/import-leads';

import { ImportReport } from './ImportReport';

const base: ImportLeadsResult = {
  importId: 'i1', totalRows: 3, successCount: 1, errorCount: 0, duplicateCount: 0, errors: [], warnings: [],
  ignoredCount: 0, ignoredByReason: {}, ignored: [],
};

describe('ImportReport — ignorados', () => {
  it('sem ignorados: nada de seção nem contador', () => {
    render(<ImportReport result={base} />);
    expect(screen.queryByTestId('import-ignored')).toBeNull();
    expect(screen.queryByText(/Ignorados:/)).toBeNull();
  });

  it('com ignorados: contador, contagem por motivo e as linhas com o motivo', () => {
    render(
      <ImportReport
        result={{
          ...base,
          ignoredCount: 2,
          ignoredByReason: { lost_or_archived: 1, email_suppressed: 1 },
          ignored: [
            { id: '', import_id: 'i1', row_number: 2, cnpj: '11222333000181', error_message: 'Ignorado: já existe como perdido/arquivado', kind: 'duplicate', created_at: '' },
            { id: '', import_id: 'i1', row_number: 3, cnpj: null, error_message: 'Ignorado: e-mail descadastrado', kind: 'duplicate', created_at: '' },
          ],
        }}
      />,
    );
    const box = screen.getByTestId('import-ignored');
    expect(box.textContent).toContain('Ignorados — não entraram na base (2)');
    expect(box.textContent).toContain('já existe como perdido/arquivado: 1');
    expect(box.textContent).toContain('e-mail descadastrado: 1');
    expect(screen.getAllByText(/Ignorado:/)).toHaveLength(2);
    expect(screen.getByText(/Ignorados:/).textContent).toContain('2');
  });
});

describe('ImportReport — avisos do arquivo', () => {
  it('mostra o aviso de coluna não gravada; sem aviso, nada', () => {
    const { rerender } = render(<ImportReport result={base} />);
    expect(screen.queryByTestId('import-notices')).toBeNull();
    rerender(<ImportReport result={{ ...base, notices: ['A coluna "Fonte da lista" não foi gravada.'] }} />);
    expect(screen.getByTestId('import-notices').textContent).toContain('Fonte da lista');
  });
});
