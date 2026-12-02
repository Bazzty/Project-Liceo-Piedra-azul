import { renderHook, waitFor } from '@testing-library/react';
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db/db';
import { useTareasPendientes } from '@/features/tareas/useTareasPendientes';
import { useAuthStore } from '@/shared/store/useAuthStore';
import { useTareasDelServidor } from '@/sync/tareasDelServidor';

const cuento = (id: string, estado: 'publicado' | 'borrador' = 'publicado') => ({ id, nivelId: 'n', titulo: `Cuento ${id}`, descripcion: '', paginas: [], estado, fechaCreacion: '' });

beforeEach(async () => {
  await Promise.all([db.cuentos.clear(), db.registros.clear()]);
  await db.cuentos.bulkAdd([cuento('c1'), cuento('c2'), cuento('c3', 'borrador')]);
  useTareasDelServidor.setState({
    porAlumno: {
      'est-1': [
        { id: 't1', cuento: 'c1', titulo: 'Cuento c1', limite: '2026-12-10T00:00:00Z', nota: 'Con calma', hecha: false },
        { id: 't2', cuento: 'c2', titulo: 'Cuento c2', limite: null, nota: null, hecha: true },
        { id: 't3', cuento: 'c3', titulo: 'Cuento c3', limite: null, nota: null, hecha: false },
      ],
    },
  });
});

describe('useTareasPendientes', () => {
  it('con el niño en el servidor, usa sus tareas (sin las hechas ni las de cuentos sin publicar), aunque no haya conexión', async () => {
    useAuthStore.setState({ alumnoToken: 'tok', activeStudentId: 'est-1' });
    const { result } = renderHook(() => useTareasPendientes('est-1'));
    await waitFor(() => expect(result.current).toHaveLength(1));
    expect(result.current[0].cuento.id).toBe('c1');
    expect(result.current[0].asignacion).toMatchObject({ id: 't1', alumnos: ['est-1'], limite: '2026-12-10', nota: 'Con calma' });
  });

  it('sin servidor (p. ej. la docente acompañando), no hay tareas', async () => {
    useAuthStore.setState({ alumnoToken: null, activeStudentId: 'est-1' });
    const { result } = renderHook(() => useTareasPendientes('est-1'));
    await waitFor(() => expect(result.current).toEqual([]));
  });
});
