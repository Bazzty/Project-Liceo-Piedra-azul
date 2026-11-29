import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { crearCurso, listarCursos, type CursoDelServidor } from '@/api/servidor';
import { NOMBRE_CURSO } from '@/shared/config/curso';

interface CursoState {
  cursos: CursoDelServidor[];
  /** Curso que se está mirando en el panel (se recuerda en este navegador). */
  cursoId: string | null;
  cargado: boolean;
  /** Cuenta para la que se cargó la lista: si entra otra, se pide de nuevo. */
  cargadoPara: string | null;
  /** Cuándo se pidió la lista por última vez (para no repetir la petición en cada foco). */
  cargadoEn: number;
  error: string | null;
  cargar: (usuarioId?: string) => Promise<void>;
  /** Vuelve a pedir la lista si pasó un rato: así aparece un curso que el admin acaba de asignar. */
  refrescar: (usuarioId: string, ahora?: number) => Promise<void>;
  elegir: (id: string) => void;
  crear: (datos: { nombre: string; anio: number }) => Promise<CursoDelServidor>;
}

/** Elige el curso guardado si sigue existiendo; si no, el más reciente. */
const elegirValido = (cursos: CursoDelServidor[], actual: string | null) =>
  cursos.some((c) => c.id === actual) ? actual : (cursos[0]?.id ?? null);

export const useCursoStore = create<CursoState>()(
  persist(
    (set, get) => ({
      cursos: [],
      cursoId: null,
      cargado: false,
      cargadoPara: null,
      cargadoEn: 0,
      error: null,
      cargar: async (usuarioId) => {
        set({ cargadoEn: Date.now() });
        try {
          const cursos = await listarCursos();
          set({ cursos, cursoId: elegirValido(cursos, get().cursoId), cargado: true, cargadoPara: usuarioId ?? null, error: null });
        } catch (e) {
          set({ cargado: true, cargadoPara: usuarioId ?? null, error: e instanceof Error ? e.message : 'No se pudieron cargar los cursos.' });
        }
      },
      refrescar: async (usuarioId, ahora = Date.now()) => {
        if (ahora - get().cargadoEn < 15_000) return;
        await get().cargar(usuarioId);
      },
      elegir: (id) => set({ cursoId: id }),
      crear: async (datos) => {
        const curso = await crearCurso(datos);
        set((s) => ({ cursos: [curso, ...s.cursos], cursoId: curso.id }));
        return curso;
      },
    }),
    // Solo se recuerda qué curso se eligió; la lista se pide al servidor.
    { name: 'curso-actual', version: 1, partialize: (s) => ({ cursoId: s.cursoId }) },
  ),
);

export const etiquetaDeCurso = (c: Pick<CursoDelServidor, 'nombre' | 'anio'>) => `${c.nombre} · ${c.anio}`;

/** El curso elegido, o null si aún no hay. */
export const useCursoActual = () => useCursoStore((s) => s.cursos.find((c) => c.id === s.cursoId) ?? null);

/** Etiqueta del curso para los encabezados: el elegido; si no hay, el nombre configurado (o nada). */
export const useEtiquetaCurso = () => {
  const actual = useCursoActual();
  const sinCursos = useCursoStore((s) => s.cargado && s.cursos.length === 0);
  // Una docente sin cursos no ve el nombre del curso por defecto como si fuera suyo.
  return actual ? etiquetaDeCurso(actual) : sinCursos ? '' : NOMBRE_CURSO;
};
