import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { ROUTES } from '@/app/routes';
import { AccionesDiscretas } from './AccionesDiscretas';

describe('AccionesDiscretas', () => {
  it('el acceso docente lleva al ingreso del panel', async () => {
    render(
      <MemoryRouter initialEntries={[ROUTES.inicio]}>
        <Routes>
          <Route path={ROUTES.inicio} element={<AccionesDiscretas />} />
          <Route path={ROUTES.profesorLogin} element={<p>Ingreso docente</p>} />
        </Routes>
      </MemoryRouter>,
    );

    await userEvent.click(screen.getByRole('button', { name: /acceso docente/i }));

    expect(screen.getByText('Ingreso docente')).toBeInTheDocument();
  });
});
