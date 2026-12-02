import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useAplicarApoyos } from '@/shared/hooks/useAplicarApoyos';
import { useThemeStore } from '@/shared/store/useThemeStore';
import type { Alumno } from '@/types';

const alumno = (temaId: string, id = 'a1'): Alumno => ({ id, nombre: 'Luz', apellido: 'R', temaId, fechaCreacion: '' });

describe('useAplicarApoyos: color del niño', () => {
  beforeEach(() => useThemeStore.setState({ currentTheme: 'suave' }));

  it('aplica el tema del alumno y lo cambia si la docente lo cambia durante la sesión', () => {
    const { rerender } = renderHook(({ a }) => useAplicarApoyos(a), { initialProps: { a: alumno('calida') } });
    expect(useThemeStore.getState().currentTheme).toBe('calida');

    rerender({ a: alumno('alto-contraste') });
    expect(useThemeStore.getState().currentTheme).toBe('alto-contraste');
  });

  it('ignora un tema que la app no conoce', () => {
    renderHook(() => useAplicarApoyos(alumno('rosado-neon')));
    expect(useThemeStore.getState().currentTheme).toBe('suave');
  });
});
