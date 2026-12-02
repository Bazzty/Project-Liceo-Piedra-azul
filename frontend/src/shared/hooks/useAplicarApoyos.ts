import { useEffect } from 'react';
import type { Alumno } from '@/types';
import { useAjustesStore } from '@/shared/store/useAjustesStore';
import { useAuthStore } from '@/shared/store/useAuthStore';
import { THEMES_CONFIG } from '@/shared/config/themes';
import { useThemeStore, type ThemeId } from '@/shared/store/useThemeStore';

// Último niño (y sus apoyos) aplicado. Vive fuera del componente para no repetirlo en cada pantalla
// (si no, se pisarían los cambios que el niño hace él mismo en sus ajustes). Si entra otro niño, o la docente
// cambia los apoyos, la marca cambia y se vuelven a aplicar.
let aplicado: string | null = null;

/** Al entrar un niño, sus ajustes parten de los apoyos y el color que dejó la docente del PIE. */
export const useAplicarApoyos = (alumno: Alumno | undefined) => {
  // Sonido, agenda y velocidad del barrido son de cada niño: al cambiar de niño se cargan los suyos (o los de partida)
  const activeStudentId = useAuthStore((s) => s.activeStudentId);
  useEffect(() => {
    useAjustesStore.getState().cargarAlumno(activeStudentId);
  }, [activeStudentId]);

  // El color del niño es el que eligió la docente; si lo cambia durante la sesión, llega con el refresco.
  const temaId = alumno?.temaId;
  useEffect(() => {
    if (temaId && THEMES_CONFIG.some((t) => t.id === temaId) && useThemeStore.getState().currentTheme !== temaId) {
      useThemeStore.getState().setTheme(temaId as ThemeId);
    }
  }, [alumno?.id, temaId]);

  useEffect(() => {
    if (!alumno?.id) return;
    const apoyos = alumno.apoyos ?? {};
    const marca = `${alumno.id}|${JSON.stringify(apoyos)}`;
    if (aplicado === marca) return;
    aplicado = marca;
    const ajustes = useAjustesStore.getState();
    ajustes.setVozLenta(!!apoyos.vozLenta?.activo);
    ajustes.setMovimiento(!apoyos.sinMovimiento?.activo);
    ajustes.setBarrido(!!apoyos.barrido?.activo);
    ajustes.setPocasOpciones(!!apoyos.pocasOpciones?.activo);
  }, [alumno]);
};
