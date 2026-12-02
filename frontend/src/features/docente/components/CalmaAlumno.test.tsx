import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CalmaAlumno } from '@/features/docente/components/CalmaAlumno';
import type { Alumno } from '@/types';

const guardar = vi.hoisted(() => vi.fn());
vi.mock('@/api', () => ({ guardarAjustesEstudiante: guardar }));

const alumno = (calma: unknown): Alumno => ({ id: 'a1', nombre: 'Ana', apellido: 'R', temaId: 'suave', fechaCreacion: '2026-01-01', calma }) as Alumno;

describe('CalmaAlumno', () => {
  beforeEach(() => {
    guardar.mockReset().mockResolvedValue(undefined);
  });

  it('desmarcar una actividad guarda las que quedan', async () => {
    render(<CalmaAlumno alumno={alumno(null)} />);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Dibujar' }));
    expect(guardar).toHaveBeenCalledWith('a1', {
      calma: { actividades: ['respirar', 'burbujas', 'luciernagas', 'sonidos'], sugerida: null },
    });
  });

  it('no deja quitar la última actividad', async () => {
    render(<CalmaAlumno alumno={alumno({ actividades: ['respirar'], sugerida: null })} />);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Respirar' }));
    expect(guardar).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('al menos una');
  });

  it('la sugerida solo ofrece las marcadas y se guarda', async () => {
    render(<CalmaAlumno alumno={alumno({ actividades: ['respirar', 'sonidos'], sugerida: null })} />);
    const select = screen.getByLabelText('Sugerir primero');
    expect(Array.from((select as HTMLSelectElement).options).map((o) => o.value)).toEqual(['', 'respirar', 'sonidos']);
    await userEvent.selectOptions(select, 'sonidos');
    expect(guardar).toHaveBeenCalledWith('a1', { calma: { actividades: ['respirar', 'sonidos'], sugerida: 'sonidos' } });
  });

  it('al desmarcar la sugerida, la sugerida se limpia', async () => {
    render(<CalmaAlumno alumno={alumno({ actividades: ['respirar', 'sonidos'], sugerida: 'sonidos' })} />);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Sonidos suaves' }));
    expect(guardar).toHaveBeenCalledWith('a1', { calma: { actividades: ['respirar'], sugerida: null } });
  });

  it('«Usar todas» guarda null', async () => {
    render(<CalmaAlumno alumno={alumno({ actividades: ['respirar'], sugerida: null })} />);
    await userEvent.click(screen.getByRole('button', { name: 'Usar todas' }));
    expect(guardar).toHaveBeenCalledWith('a1', { calma: null });
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Guardado'));
  });

  it('muestra el error si el servidor falla', async () => {
    guardar.mockRejectedValue(new Error('Sin conexión'));
    render(<CalmaAlumno alumno={alumno({ actividades: ['respirar', 'dibujar'], sugerida: null })} />);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Dibujar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Sin conexión');
  });
});
