import { beforeEach, describe, expect, it } from 'vitest';
import { useAjustesStore } from '@/shared/store/useAjustesStore';

describe('useAjustesStore por alumno', () => {
  beforeEach(() => {
    useAjustesStore.setState({ alumnoId: null, porAlumno: {}, agendaClase: ['leer', 'hablar'], sonido: true, barridoVelocidad: 'normal', agenda: ['leer', 'hablar'] });
  });

  it('el sonido y la velocidad del barrido de un niño no pasan al siguiente', () => {
    const { cargarAlumno, setSonido, setBarridoVelocidad } = useAjustesStore.getState();
    cargarAlumno('ana');
    setSonido(false);
    setBarridoVelocidad('lento');

    cargarAlumno('beto');
    expect(useAjustesStore.getState().sonido).toBe(true);
    expect(useAjustesStore.getState().barridoVelocidad).toBe('normal');

    cargarAlumno('ana');
    expect(useAjustesStore.getState().sonido).toBe(false);
    expect(useAjustesStore.getState().barridoVelocidad).toBe('lento');
  });

  it('la agenda que deja la docente (sin niño activo) es la de partida de todos', () => {
    useAjustesStore.getState().setAgenda(['estrellas', 'leer']);

    useAjustesStore.getState().cargarAlumno('ana');

    expect(useAjustesStore.getState().agenda).toEqual(['estrellas', 'leer']);
  });
});
