import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ApolloIgnoredNotice } from './ApolloIgnoredNotice';

describe('ApolloIgnoredNotice', () => {
  it('sem ignorados (ausente ou 0): não mostra nada', () => {
    const { container, rerender } = render(<ApolloIgnoredNotice />);
    expect(container).toBeEmptyDOMElement();
    rerender(<ApolloIgnoredNotice ignored={0} byReason={{}} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('mostra o total e a contagem por motivo, com os textos do relatório do CSV', () => {
    render(<ApolloIgnoredNotice ignored={4} byReason={{ contact_blocked: 2, email_suppressed: 1, lost_or_archived: 1 }} />);
    const box = screen.getByTestId('apollo-ignored');
    expect(box.textContent).toContain('Ignorados — não entraram na base (4)');
    expect(box.textContent).toContain('contato com bloqueio ativo (pediu para não ser procurado, ou já respondeu/tem reunião): 2');
    expect(box.textContent).toContain('e-mail descadastrado: 1');
    expect(box.textContent).toContain('já existe como perdido/arquivado: 1');
  });
});
