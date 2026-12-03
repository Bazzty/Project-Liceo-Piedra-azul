import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AlbumEstrellas } from '@/features/estrellas/AlbumEstrellas';

const datos = vi.hoisted(() => ({ progresos: undefined as unknown[] | undefined, registros: undefined as unknown[] | undefined }));

vi.mock('@/shared/hooks/useHablar', async (original) => ({
  ...(await original<typeof import('@/shared/hooks/useHablar')>()),
  useHablar: () => vi.fn(),
}));

vi.mock('@/api', async (original) => ({
  ...(await original<typeof import('@/api')>()),
  useProgresosDeAlumno: () => datos.progresos,
  useRegistrosDeAlumno: () => datos.registros,
}));

const haceDias = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

describe('AlbumEstrellas', () => {
  beforeEach(() => {
    datos.progresos = undefined;
    datos.registros = undefined;
  });

  it('mientras lee sus datos no anuncia una racha falsa', () => {
    render(<AlbumEstrellas alumnoId="ana" />);
    expect(screen.getByRole('status')).toHaveTextContent('Cargando tus estrellas');
    expect(screen.queryByText('¡Hoy empieza tu racha!')).not.toBeInTheDocument();
  });

  it('con sus datos cuenta los días seguidos', () => {
    datos.progresos = [];
    datos.registros = [0, 1, 2].map((n) => ({ id: `r${n}`, alumnoId: 'ana', tipo: 'lectura', fecha: haceDias(n) }));
    render(<AlbumEstrellas alumnoId="ana" />);
    expect(screen.getByText('¡3 días seguidos!')).toBeInTheDocument();
  });

  it('sin actividad, invita a empezar la racha', () => {
    datos.progresos = [];
    datos.registros = [];
    render(<AlbumEstrellas alumnoId="ana" />);
    expect(screen.getByText('¡Hoy empieza tu racha!')).toBeInTheDocument();
  });
});
