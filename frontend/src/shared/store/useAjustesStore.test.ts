import { beforeEach, describe, expect, it } from 'vitest';
import { useAjustesStore } from '@/shared/store/useAjustesStore';

describe('useAjustesStore por alumno', () => {
  beforeEach(() => {
    useAjustesStore.setState({ alumnoId: null, porAlumno: {}, sonido: true, barridoVelocidad: 'normal' });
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

  it('al actualizar la app se descarta la agenda que antes se guardaba en el equipo (ahora llega con cada niño)', async () => {
    const migrar = useAjustesStore.persist.getOptions().migrate!;
    const v1 = { sonido: false, agenda: ['estrellas', 'leer'], agendaClase: ['estrellas', 'leer'], porAlumno: {} };
    const migrado = (await migrar(v1, 1)) as unknown as Record<string, unknown>;
    expect(migrado).not.toHaveProperty('agenda');
    expect(migrado).not.toHaveProperty('agendaClase');
    expect(migrado.sonido).toBe(false);
  });
});
