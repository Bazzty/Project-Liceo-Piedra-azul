import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApoyosAlumno } from '@/features/docente/components/ApoyosAlumno';
import type { Alumno } from '@/types';

const guardar = vi.hoisted(() => vi.fn());

vi.mock('@/api', async (original) => ({
  ...(await original<typeof import('@/api')>()),
  guardarAjustesEstudiante: guardar,
}));

const ana = (cambios: Partial<Alumno> = {}): Alumno => ({ id: 'ana', nombre: 'Ana', apellido: 'R', temaId: 'suave', fechaCreacion: '', ...cambios });

describe('ApoyosAlumno: agenda del menú', () => {
  beforeEach(() => {
    guardar.mockReset().mockResolvedValue(undefined);
  });

  it('sin agenda propia muestra la de siempre: primero Leer, después Hablar', () => {
    render(<ApoyosAlumno alumno={ana()} />);
    expect(screen.getByRole('combobox', { name: 'Primero' })).toHaveValue('leer');
    expect(screen.getByRole('combobox', { name: 'Después' })).toHaveValue('hablar');
  });

  it('cambiar un paso guarda la agenda del niño en el servidor', async () => {
    render(<ApoyosAlumno alumno={ana()} />);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Después' }), 'estrellas');
    expect(guardar).toHaveBeenCalledWith('ana', { agenda: ['leer', 'estrellas'] });
  });

  it('elegir el mismo paso que el otro los intercambia (nunca quedan dos iguales)', async () => {
    render(<ApoyosAlumno alumno={ana()} />);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Primero' }), 'hablar');
    expect(guardar).toHaveBeenCalledWith('ana', { agenda: ['hablar', 'leer'] });
  });

  it('volver a la agenda de siempre la guarda como null', async () => {
    render(<ApoyosAlumno alumno={ana({ agenda: ['leer', 'estrellas'] })} />);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Después' }), 'hablar');
    expect(guardar).toHaveBeenCalledWith('ana', { agenda: null });
  });

  it('si el servidor falla, lo avisa', async () => {
    guardar.mockRejectedValue(new Error('No se pudieron guardar los ajustes.'));
    render(<ApoyosAlumno alumno={ana()} />);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Después' }), 'estrellas');
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudieron guardar los ajustes.');
  });
});
