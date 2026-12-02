import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Sonidos } from '@/shared/components/calma/Sonidos';
import { CalmaOverlay } from '@/shared/components/CalmaOverlay';
import { useAjustesStore } from '@/shared/store/useAjustesStore';
import { useCalmaStore } from '@/shared/store/useCalmaStore';

vi.mock('@/shared/hooks/useHablar', () => ({ useHablar: () => vi.fn() }));

const param = () => ({ value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn(), cancelScheduledValues: vi.fn() });
const nodo = () => ({ connect: vi.fn((n: unknown) => n), disconnect: vi.fn() });

let contextos: ReturnType<typeof crearContexto>[] = [];
function crearContexto() {
  const fuentes: { start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; loop: boolean }[] = [];
  const ctx = {
    currentTime: 0,
    sampleRate: 8000,
    state: 'running',
    destination: {},
    fuentes,
    close: vi.fn(() => Promise.resolve()),
    resume: vi.fn(() => Promise.resolve()),
    createBuffer: vi.fn((_c: number, largo: number) => ({ getChannelData: () => new Float32Array(largo) })),
    createBufferSource: vi.fn(() => {
      const f = { ...nodo(), start: vi.fn(), stop: vi.fn(), loop: false, buffer: null };
      fuentes.push(f);
      return f;
    }),
    createBiquadFilter: vi.fn(() => ({ ...nodo(), type: '', frequency: param(), Q: param() })),
    createGain: vi.fn(() => ({ ...nodo(), gain: param() })),
    createOscillator: vi.fn(() => ({ ...nodo(), type: '', frequency: param(), start: vi.fn(), stop: vi.fn() })),
  };
  return ctx;
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  contextos = [];
  vi.stubGlobal(
    'AudioContext',
    vi.fn(function () {
      const c = crearContexto();
      contextos.push(c);
      return c;
    }),
  );
  useAjustesStore.setState({ sonido: true });
  useCalmaStore.setState({ abierta: true, ambiente: null, volumen: 2 });
});
afterEach(() => {
  useCalmaStore.getState().parar();
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Sonidos de calma', () => {
  it('tocar «Lluvia» genera ruido en bucle con Web Audio; «Parar» lo corta', async () => {
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<Sonidos />);
    expect(screen.getByRole('button', { name: 'Parar el sonido' })).toBeDisabled();

    await usuario.click(screen.getByRole('button', { name: /Lluvia/ }));
    expect(contextos).toHaveLength(1);
    const ctx = contextos[0];
    expect(ctx.fuentes).toHaveLength(1);
    expect(ctx.fuentes[0].loop).toBe(true);
    expect(ctx.fuentes[0].start).toHaveBeenCalled();
    expect(useCalmaStore.getState().ambiente).toBe('lluvia');
    expect(screen.getByRole('button', { name: /Lluvia/ })).toHaveAttribute('aria-pressed', 'true');

    await usuario.click(screen.getByRole('button', { name: 'Parar el sonido' }));
    expect(ctx.fuentes[0].stop).toHaveBeenCalled();
    expect(useCalmaStore.getState().ambiente).toBeNull();
    act(() => void vi.advanceTimersByTime(1000));
    expect(ctx.close).toHaveBeenCalled();
  });

  it.each(['Mar', 'Bosque', 'Suave'])('«%s» también suena', async (nombre) => {
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<Sonidos />);
    await usuario.click(screen.getByRole('button', { name: new RegExp(nombre) }));
    expect(contextos[0].fuentes[0].start).toHaveBeenCalled();
  });

  it('cambiar de sonido corta el anterior; tocar el que suena lo apaga', async () => {
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<Sonidos />);
    await usuario.click(screen.getByRole('button', { name: /Lluvia/ }));
    await usuario.click(screen.getByRole('button', { name: /Mar/ }));
    expect(contextos).toHaveLength(2);
    expect(contextos[0].fuentes[0].stop).toHaveBeenCalled();
    expect(useCalmaStore.getState().ambiente).toBe('mar');
    await usuario.click(screen.getByRole('button', { name: /Mar/ }));
    expect(contextos[1].fuentes[0].stop).toHaveBeenCalled();
    expect(useCalmaStore.getState().ambiente).toBeNull();
  });

  it('el volumen tiene tres pasos grandes y cambia la ganancia', async () => {
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<Sonidos />);
    await usuario.click(screen.getByRole('button', { name: /Lluvia/ }));
    const maestro = contextos[0].createGain.mock.results[0].value;
    await usuario.click(screen.getByRole('radio', { name: 'Volumen Bajito' }));
    expect(useCalmaStore.getState().volumen).toBe(1);
    expect(maestro.gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(0.12, expect.any(Number));
    await usuario.click(screen.getByRole('radio', { name: 'Volumen Más fuerte' }));
    expect(useCalmaStore.getState().volumen).toBe(3);
    expect(maestro.gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(0.45, expect.any(Number));
    expect(screen.getAllByRole('radio')).toHaveLength(3);
  });

  it('con el sonido apagado en los ajustes no suena nada', async () => {
    useAjustesStore.setState({ sonido: false });
    render(<Sonidos />);
    expect(screen.queryByRole('button', { name: /Lluvia/ })).not.toBeInTheDocument();
    useCalmaStore.getState().sonar('lluvia');
    expect(contextos).toHaveLength(0);
    expect(useCalmaStore.getState().ambiente).toBeNull();
  });

  it('sigue sonando al cambiar de actividad y se corta al cerrar la calma', async () => {
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    useCalmaStore.getState().sonar('bosque');
    const { rerender, unmount } = render(<CalmaOverlay abierto onCerrar={() => {}} />);
    await usuario.click(screen.getByRole('button', { name: 'Saltar' }));
    await usuario.click(screen.getByRole('button', { name: 'Burbujas' }));
    expect(useCalmaStore.getState().ambiente).toBe('bosque');
    expect(contextos[0].fuentes[0].stop).not.toHaveBeenCalled();

    rerender(<CalmaOverlay abierto={false} onCerrar={() => {}} />);
    expect(useCalmaStore.getState().ambiente).toBeNull();
    expect(contextos[0].fuentes[0].stop).toHaveBeenCalled();
    unmount();
  });

  it('cerrar con el store corta el sonido', () => {
    useCalmaStore.getState().sonar('mar');
    useCalmaStore.getState().cerrar();
    expect(contextos[0].fuentes[0].stop).toHaveBeenCalled();
    expect(useCalmaStore.getState()).toMatchObject({ abierta: false, ambiente: null });
  });
});
