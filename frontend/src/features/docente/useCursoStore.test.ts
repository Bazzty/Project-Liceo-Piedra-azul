import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useCursoStore } from '@/features/docente/useCursoStore';

const api = vi.hoisted(() => ({ listarCursos: vi.fn(), crearCurso: vi.fn() }));
vi.mock('@/api/servidor', () => api);

const curso = (id: string) => ({ id, nombre: `Curso ${id}`, anio: 2026, docente: null, estudiantes_activos: 0 });

describe('useCursoStore', () => {
  beforeEach(() => {
    api.listarCursos.mockReset();
    useCursoStore.setState({ cursos: [], cursoId: null, cargado: false, cargadoPara: null, cargadoEn: 0, error: null });
  });

  it('recuerda para qué cuenta cargó la lista y elige el primer curso', async () => {
    api.listarCursos.mockResolvedValue([curso('c1')]);
    await useCursoStore.getState().cargar('ana');

    expect(useCursoStore.getState()).toMatchObject({ cargado: true, cargadoPara: 'ana', cursoId: 'c1' });
  });

  it('refrescar trae un curso recién asignado, pero no repite la petición antes de 15 s', async () => {
    api.listarCursos.mockResolvedValueOnce([]).mockResolvedValue([curso('nuevo')]);
    await useCursoStore.getState().cargar('ana');
    const despues = useCursoStore.getState().cargadoEn;

    await useCursoStore.getState().refrescar('ana', despues + 5_000);
    expect(api.listarCursos).toHaveBeenCalledTimes(1);
    expect(useCursoStore.getState().cursos).toEqual([]);

    await useCursoStore.getState().refrescar('ana', despues + 16_000);
    expect(api.listarCursos).toHaveBeenCalledTimes(2);
    expect(useCursoStore.getState().cursos.map((c) => c.id)).toEqual(['nuevo']);
    expect(useCursoStore.getState().cursoId).toBe('nuevo');
  });

  it('si el curso elegido ya no está asignado, pasa al siguiente o a ninguno', async () => {
    useCursoStore.setState({ cursoId: 'quitado' });
    api.listarCursos.mockResolvedValue([]);
    await useCursoStore.getState().cargar('ana');

    expect(useCursoStore.getState().cursoId).toBeNull();
  });
});
