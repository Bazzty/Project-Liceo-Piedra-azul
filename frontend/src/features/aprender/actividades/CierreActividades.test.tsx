import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { CierreActividades } from './CierreActividades';

vi.mock('@/api', async (original) => ({ ...(await original<typeof import('@/api')>()), useAlumno: () => ({ id: 'ana', nombre: 'Ana' }) }));
vi.mock('@/features/estrellas/Sticker', () => ({ Sticker: () => <div data-testid="sticker" /> }));

const montar = (aciertos: number, stickerNuevo: number | null = 3) => {
  const acciones = { alReiniciar: vi.fn(), alVolver: vi.fn(), alInicio: vi.fn() };
  render(
    <MemoryRouter>
      <CierreActividades aciertos={aciertos} total={4} stickerNuevo={stickerNuevo} {...acciones} />
    </MemoryRouter>,
  );
  return acciones;
};

describe('CierreActividades', () => {
  it('sin ninguna ronda resuelta sin ayuda cierra con calma: sin elogio, estrellas ni sticker', async () => {
    const acciones = montar(0);

    expect(screen.getAllByText('¡Terminamos!').length).toBeGreaterThan(0);
    expect(screen.queryByText('¡Lo lograste!')).not.toBeInTheDocument();
    expect(screen.queryByText('¡Qué bien jugaste!')).not.toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /estrellas/ })).not.toBeInTheDocument();
    expect(screen.queryByTestId('sticker')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Jugar otra vez/ }));
    await userEvent.click(screen.getByRole('button', { name: /Otro cuento/ }));
    expect(acciones.alReiniciar).toHaveBeenCalled();
    expect(acciones.alVolver).toHaveBeenCalled();
  });

  it('con al menos una ronda sin ayuda conserva el elogio, las estrellas y el sticker', () => {
    montar(1);

    expect(screen.getByText('¡Qué bien jugaste!')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '1 de 3 estrellas' })).toBeInTheDocument();
    expect(screen.getByTestId('sticker')).toBeInTheDocument();
  });
});
