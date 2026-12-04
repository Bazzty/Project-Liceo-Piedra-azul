import { beforeEach, describe, expect, it } from 'vitest';
import { useReconocimientosDelServidor } from '@/sync/reconocimientosDelServidor';

const rec = (id: string, monedas = 2) => ({ id, monedas, creado: '2026-12-02T10:00:00.000Z' });

describe('useReconocimientosDelServidor', () => {
  beforeEach(() => useReconocimientosDelServidor.setState({ porAlumno: {}, vistosPorAlumno: {} }));

  it('guarda la lista de cada niño sin mezclar a los niños', () => {
    const { guardar } = useReconocimientosDelServidor.getState();
    guardar('ana', [rec('r1')]);
    guardar('beto', [rec('r2', 5)]);
    const { porAlumno } = useReconocimientosDelServidor.getState();
    expect(porAlumno['ana']).toEqual([rec('r1')]);
    expect(porAlumno['beto']).toEqual([rec('r2', 5)]);
  });

  it('guardar de nuevo reemplaza solo la lista de ese niño', () => {
    const { guardar } = useReconocimientosDelServidor.getState();
    guardar('ana', [rec('r1')]);
    guardar('beto', [rec('r2')]);
    guardar('ana', [rec('r1'), rec('r3')]);
    const { porAlumno } = useReconocimientosDelServidor.getState();
    expect(porAlumno['ana']).toHaveLength(2);
    expect(porAlumno['beto']).toEqual([rec('r2')]);
  });

  it('los vistos se guardan por niño, sin repetir ni mezclar', () => {
    const { marcarVistos } = useReconocimientosDelServidor.getState();
    marcarVistos('ana', ['r1']);
    marcarVistos('ana', ['r1', 'r2']);
    marcarVistos('beto', ['r9']);
    const { vistosPorAlumno } = useReconocimientosDelServidor.getState();
    expect(vistosPorAlumno['ana']).toEqual(['r1', 'r2']);
    expect(vistosPorAlumno['beto']).toEqual(['r9']);
  });
});
