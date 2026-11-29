import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RondaArmar, RondaCuenta } from '@/features/aprender/actividades/ActividadesView';
import type { Ronda } from '@/features/aprender/actividades/generarRondas';

vi.mock('@/shared/audio/sonidos', () => ({ sonarToque: vi.fn(), sonarAcierto: vi.fn() }));

const palabra = (texto: string) => ({ texto, pictogramaUrl: `/p/${texto}.png` });
const silabas = [
  { texto: 'me', audioUrl: '' },
  { texto: 'sa', audioUrl: '' },
];
const arma: Extract<Ronda, { tipo: 'arma' }> = { tipo: 'arma', meta: palabra('mesa'), silabas, mezcla: [silabas[1], silabas[0]] };
const cuenta: Extract<Ronda, { tipo: 'cuenta' }> = {
  tipo: 'cuenta',
  frase: 'el sol sale',
  palabras: [palabra('el'), palabra('sol'), palabra('sale')],
  correcta: 3,
  opciones: [2, 3, 4],
};

describe('rondas nuevas (render)', () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => vi.useRealTimers());

  it('RondaArmar: las sílabas en orden terminan sin ayuda', async () => {
    const alTerminar = vi.fn();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<RondaArmar ronda={arma} alTerminar={alTerminar} />);
    await user.click(screen.getByRole('button', { name: 'me' }));
    await user.click(screen.getByRole('button', { name: 'sa' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });
    expect(alTerminar).toHaveBeenCalledWith(false, 'mesa');
  });

  it('RondaArmar: una sílaba equivocada primero termina con ayuda', async () => {
    const alTerminar = vi.fn();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<RondaArmar ronda={arma} alTerminar={alTerminar} />);
    await user.click(screen.getByRole('button', { name: 'sa' }));
    await user.click(screen.getByRole('button', { name: 'me' }));
    await user.click(screen.getByRole('button', { name: 'sa' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });
    expect(alTerminar).toHaveBeenCalledWith(true, 'mesa');
  });

  it('RondaCuenta: elegir la cantidad correcta muestra las palabras y termina', async () => {
    const alTerminar = vi.fn();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<RondaCuenta ronda={cuenta} alTerminar={alTerminar} />);
    expect(screen.getByRole('button', { name: '2 palabras' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '3 palabras' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(8000);
    });
    expect(screen.getAllByRole('img', { name: 'sol' }).length).toBeGreaterThan(0);
    expect(alTerminar).toHaveBeenCalledWith(false, 'el sol sale');
  });

  it('RondaCuenta: una opción equivocada no termina el juego', async () => {
    const alTerminar = vi.fn();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<RondaCuenta ronda={cuenta} alTerminar={alTerminar} />);
    await user.click(screen.getByRole('button', { name: '2 palabras' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(8000);
    });
    expect(alTerminar).not.toHaveBeenCalled();
  });
});
