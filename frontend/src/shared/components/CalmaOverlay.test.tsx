import 'fake-indexeddb/auto';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/db/db';
import { CalmaOverlay } from '@/shared/components/CalmaOverlay';
import { useAuthStore } from '@/shared/store/useAuthStore';
import { useCalmaStore } from '@/shared/store/useCalmaStore';

const hablar = vi.fn();
const crearRegistro = vi.fn();
vi.mock('@/shared/hooks/useHablar', () => ({ useHablar: () => hablar }));
vi.mock('@/api', async (original) => ({ ...(await original<typeof import('@/api')>()), crearRegistro: (r: unknown) => crearRegistro(r) }));

const ALUMNO = 'est-1';

beforeEach(async () => {
  hablar.mockClear();
  crearRegistro.mockClear();
  await db.alumnos.clear();
  await db.alumnos.add({ id: ALUMNO, nombre: 'Sofía', apellido: 'P', temaId: 'suave', fechaCreacion: '2026-01-01' });
  useAuthStore.setState({ activeStudentId: ALUMNO, supervision: false, sessionType: 'casa' });
  useCalmaStore.setState({ abierta: true, origen: 'menu' });
});

const abrir = async () => {
  const usuario = userEvent.setup();
  const onCerrar = vi.fn();
  render(<CalmaOverlay abierto onCerrar={onCerrar} />);
  return { usuario, onCerrar };
};
const opciones = () => screen.queryAllByRole('button').filter((b) => /^(Respirar|Burbujas|Luces|Dibujar|Sonidos)(\. El osito te sugiere esta)?$/.test(b.textContent ?? ''));

describe('¿Cómo me siento?', () => {
  it('es lo primero: seis emociones, cada una con su nombre, y se puede saltar', async () => {
    await abrir();
    for (const e of ['Enojado', 'Triste', 'Asustado', 'Cansado', 'Nervioso', 'Bien']) expect(screen.getByRole('button', { name: e })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Saltar' })).toBeInTheDocument();
    expect(opciones()).toHaveLength(0);
  });

  it.each([
    ['Enojado', 'Respirar', 'Está bien sentirse enojado. Vamos a calmarnos juntos.'],
    ['Nervioso', 'Respirar', 'Está bien sentirse nervioso.'],
    ['Triste', 'Dibujar', 'Está bien sentirse triste.'],
    ['Asustado', 'Sonidos', 'Está bien sentir miedo.'],
    ['Cansado', 'Luces', 'Está bien sentirse cansado.'],
  ])('«%s»: el osito lo valida por voz y destaca «%s»', async (emocion, sugerida, frase) => {
    const { usuario } = await abrir();
    await usuario.click(screen.getByRole('button', { name: emocion }));

    expect(hablar).toHaveBeenLastCalledWith(expect.stringContaining(frase));
    const marcadas = opciones().filter((b) => b.dataset.sugerida === '1');
    expect(marcadas.map((b) => b.textContent)).toEqual([expect.stringContaining(sugerida)]);
    expect(opciones()).toHaveLength(5);
  });

  it('«Bien» no sugiere nada', async () => {
    const { usuario } = await abrir();
    await usuario.click(screen.getByRole('button', { name: 'Bien' }));
    expect(opciones().filter((b) => b.dataset.sugerida === '1')).toHaveLength(0);
  });

  it('«Saltar» va directo al menú, sin sugerida', async () => {
    const { usuario } = await abrir();
    await usuario.click(screen.getByRole('button', { name: 'Saltar' }));
    expect(opciones()).toHaveLength(5);
    expect(opciones().filter((b) => b.dataset.sugerida === '1')).toHaveLength(0);
  });
});

describe('calma por niño', () => {
  it('el menú muestra solo las actividades permitidas', async () => {
    await db.alumnos.update(ALUMNO, { calma: { actividades: ['respirar', 'dibujar'], sugerida: null } });
    const { usuario } = await abrir();
    await waitFor(async () => {
      await usuario.click(screen.getByRole('button', { name: 'Saltar' }));
    });
    await waitFor(() => expect(opciones().map((b) => b.textContent)).toEqual(['Respirar', 'Dibujar']));
  });

  it('la sugerida de la docente manda sobre la de la emoción; y una sugerida no permitida se ignora', async () => {
    await db.alumnos.update(ALUMNO, { calma: { actividades: ['respirar', 'dibujar', 'sonidos'], sugerida: 'sonidos' } });
    const { usuario } = await abrir();
    // Espera a que Dexie entregue la configuración del niño
    await waitFor(() => expect(screen.getByRole('button', { name: 'Triste' })).toBeInTheDocument());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    await usuario.click(screen.getByRole('button', { name: 'Triste' }));
    expect(opciones().filter((b) => b.dataset.sugerida === '1').map((b) => b.textContent)).toEqual([expect.stringContaining('Sonidos')]);
  });

  it('una sugerida que no está entre las permitidas se ignora y vale la de la emoción', async () => {
    await db.alumnos.update(ALUMNO, { calma: { actividades: ['respirar', 'dibujar'], sugerida: 'sonidos' } });
    const { usuario } = await abrir();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    await usuario.click(screen.getByRole('button', { name: 'Triste' }));
    expect(opciones().filter((b) => b.dataset.sugerida === '1').map((b) => b.textContent)).toEqual([expect.stringContaining('Dibujar')]);
  });
});

describe('respiraciones y registro', () => {
  it('elegir una variante la anota como su actividad, y el registro lleva emoción, origen y ánimo', async () => {
    useCalmaStore.getState().abrir('descanso');
    const { usuario, onCerrar } = await abrir();
    await usuario.click(screen.getByRole('button', { name: 'Enojado' }));
    await usuario.click(screen.getByRole('button', { name: /^Respirar/ }));

    // Primero se elige la forma y cuántos respiros
    expect(screen.getByRole('radio', { name: '3 respiros' })).toBeInTheDocument();
    await usuario.click(screen.getByRole('radio', { name: '8 respiros' }));
    await usuario.click(screen.getByRole('button', { name: /Globo/ }));
    expect(screen.getByRole('list', { name: 'Respiro 1 de 8' })).toBeInTheDocument();
    expect(hablar).toHaveBeenCalledWith('Infla el globo', undefined);

    await usuario.click(screen.getByRole('button', { name: 'Mejor. Salir' }));
    expect(onCerrar).toHaveBeenCalled();
    expect(crearRegistro).toHaveBeenCalledTimes(1);
    const registro = crearRegistro.mock.calls[0][0];
    expect(registro).toMatchObject({ alumnoId: ALUMNO, tipo: 'calma', calma: { actividades: ['respirar-globo'], animo: 'mejor', emocion: 'enojado', origen: 'descanso' } });
    expect(typeof registro.calma.segundos).toBe('number');
  });

  it.each([
    ['Círculo', 'respirar', 'Inhala'],
    ['Flor y vela', 'respirar-flor', 'Huele la flor'],
    ['Cuadrado', 'respirar-cuadrada', 'Inhala'],
  ])('«%s» se anota como «%s» y la voz dice «%s»', async (boton, actividad, voz) => {
    const { usuario } = await abrir();
    await usuario.click(screen.getByRole('button', { name: 'Saltar' }));
    await usuario.click(screen.getByRole('button', { name: /^Respirar/ }));
    await usuario.click(screen.getByRole('button', { name: new RegExp(boton) }));
    expect(hablar).toHaveBeenCalledWith(voz, voz === 'Inhala' ? 'inhala' : undefined);
    expect(within(screen.getByRole('status')).getByText(voz)).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Igual. Salir' }));
    expect(crearRegistro.mock.calls[0][0].calma.actividades).toEqual([actividad]);
  });

  it('sin emoción ni cambios de origen, el registro lleva origen «menu»', async () => {
    const { usuario } = await abrir();
    await usuario.click(screen.getByRole('button', { name: 'Peor. Salir' }));
    const { calma } = crearRegistro.mock.calls[0][0];
    expect(calma).toMatchObject({ actividades: [], animo: 'peor', origen: 'menu' });
    expect(calma.emocion).toBeUndefined();
  });

  it('en supervisión de la docente no se registra nada', async () => {
    useAuthStore.setState({ supervision: true });
    const { usuario, onCerrar } = await abrir();
    await usuario.click(screen.getByRole('button', { name: 'Igual. Salir' }));
    expect(onCerrar).toHaveBeenCalled();
    expect(crearRegistro).not.toHaveBeenCalled();
  });
});

describe('abrir(origen)', () => {
  it('guarda el origen; sin él, «menu»; y un evento (onClick directo) no se toma por origen', () => {
    useCalmaStore.getState().abrir('boton');
    expect(useCalmaStore.getState()).toMatchObject({ abierta: true, origen: 'boton' });
    useCalmaStore.getState().abrir();
    expect(useCalmaStore.getState().origen).toBe('menu');
    (useCalmaStore.getState().abrir as unknown as (e: unknown) => void)({ type: 'click' });
    expect(useCalmaStore.getState().origen).toBe('menu');
    useCalmaStore.getState().abrir('x'.repeat(60));
    expect(useCalmaStore.getState().origen).toHaveLength(40);
  });
});
