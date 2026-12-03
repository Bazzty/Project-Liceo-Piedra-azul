import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LecturaView } from '@/features/aprender/pages/LecturaView';
import { useAuthStore } from '@/shared/store/useAuthStore';

const { registrarProgreso, crearRegistro, cuentoDePrueba, alumnoDePrueba } = vi.hoisted(() => ({
  registrarProgreso: vi.fn(),
  crearRegistro: vi.fn(),
  cuentoDePrueba: { paginas: [] as unknown[] },
  alumnoDePrueba: { valor: {} as Record<string, unknown> },
}));

// Sin base local: un cuento de dos páginas.
vi.mock('@/api', async (original) => ({
  ...(await original<typeof import('@/api')>()),
  useAlumno: () => alumnoDePrueba.valor,
  useCuento: () => ({ id: 'cuento-1', titulo: 'El sol', paginas: cuentoDePrueba.paginas }),
  usePictogramaPorPalabra: () => undefined,
  registrarProgreso,
  crearRegistro,
}));
vi.mock('@/features/estrellas/useColeccion', () => ({ useColeccion: () => ({ progresos: [], siguiente: null }) }));
vi.mock('@/shared/audio/sonidos', () => ({ sonarToque: vi.fn(), sonarAcierto: vi.fn() }));

const renderLectura = () =>
  render(
    <MemoryRouter initialEntries={['/leer/nivel-a/cuento-1']}>
      <Routes>
        <Route path="/leer/:nivelId/:cuentoId" element={<LecturaView />} />
      </Routes>
    </MemoryRouter>,
  );

describe('LecturaView', () => {
  beforeEach(() => {
    registrarProgreso.mockClear();
    crearRegistro.mockClear();
    alumnoDePrueba.valor = { id: 'ana', nombre: 'Ana' };
    cuentoDePrueba.paginas = [{ palabras: [{ texto: 'sol', clave: 'sol' }] }, { palabras: [{ texto: 'luna', clave: 'luna' }] }];
    useAuthStore.setState({ activeStudentId: 'ana', role: 'estudiante', sessionType: 'casa', supervision: false });
  });

  it('en la primera página no se puede retroceder y la flecha avanza', async () => {
    renderLectura();

    expect(screen.getByRole('button', { name: 'Página anterior' })).toBeDisabled();
    expect(screen.getByText('sol')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Página siguiente' }));

    expect(screen.getByText('luna')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Página anterior' })).toBeEnabled();
  });

  it('antes de la última página no hay elogio ni se guarda como terminado', () => {
    renderLectura();

    expect(screen.queryByRole('button', { name: 'Terminar' })).not.toBeInTheDocument();
    expect(screen.queryByText('¡Muy bien!')).not.toBeInTheDocument();
    expect(registrarProgreso).not.toHaveBeenCalled();
    expect(crearRegistro).not.toHaveBeenCalled();
  });

  /** Simula que el niño se queda mirando cada página: el reloj avanza 5 s cada vez que se consulta. */
  const conCalma = () => {
    let ahora = 1_000_000;
    return vi.spyOn(Date, 'now').mockImplementation(() => (ahora += 5000));
  };

  it('en la última página la flecha termina el cuento y guarda el avance', async () => {
    const reloj = conCalma();
    renderLectura();

    await userEvent.click(screen.getByRole('button', { name: 'Página siguiente' }));
    await userEvent.click(screen.getByRole('button', { name: 'Terminar' }));

    expect(await screen.findByText('¡Muy bien!')).toBeInTheDocument();
    expect(registrarProgreso).toHaveBeenCalledWith(expect.objectContaining({ alumnoId: 'ana', cuentoId: 'cuento-1', completado: true }));
    reloj.mockRestore();
  });

  it('con los juegos en pausa, al terminar el cuento no se ofrece «Jugar»', async () => {
    const reloj = conCalma();
    alumnoDePrueba.valor = { id: 'ana', nombre: 'Ana', pausas: { tienda: null, juegos: new Date(Date.now() + 3_600_000).toISOString() } };
    renderLectura();
    await userEvent.click(screen.getByRole('button', { name: 'Página siguiente' }));
    await userEvent.click(screen.getByRole('button', { name: 'Terminar' }));

    expect(await screen.findByText('¡Muy bien!')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Jugar/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Otro cuento/ })).toBeInTheDocument();
    reloj.mockRestore();
  });

  it('con la pausa de juegos ya vencida, al terminar el cuento se puede jugar', async () => {
    const reloj = conCalma();
    alumnoDePrueba.valor = { id: 'ana', nombre: 'Ana', pausas: { tienda: null, juegos: new Date(Date.now() - 1000).toISOString() } };
    renderLectura();
    await userEvent.click(screen.getByRole('button', { name: 'Página siguiente' }));
    await userEvent.click(screen.getByRole('button', { name: 'Terminar' }));

    expect(await screen.findByRole('button', { name: /Jugar/ })).toBeInTheDocument();
    reloj.mockRestore();
  });

  it('si pasa las páginas de corrido no hay elogio, no se completa y puede leerlo otra vez', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    renderLectura();

    await userEvent.click(screen.getByRole('button', { name: 'Página siguiente' }));
    await userEvent.click(screen.getByRole('button', { name: 'Terminar' }));

    expect((await screen.findAllByText(/Llegaste al final/)).length).toBeGreaterThan(0);
    expect(screen.queryByText('¡Muy bien!')).not.toBeInTheDocument();
    expect(registrarProgreso).not.toHaveBeenCalled();
    expect(crearRegistro).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'lectura', detalle: expect.stringContaining('sin detenerse') }));

    await userEvent.click(screen.getByRole('button', { name: /Leer otra vez/ }));
    expect(screen.getByText('sol')).toBeInTheDocument();
    vi.restoreAllMocks();
  });

  it('el registro de lectura guarda el lugar real de la sesión', async () => {
    const reloj = conCalma();
    useAuthStore.setState({ sessionType: 'aula' });
    renderLectura();

    await userEvent.click(screen.getByRole('button', { name: 'Página siguiente' }));
    await userEvent.click(screen.getByRole('button', { name: 'Terminar' }));

    await screen.findByText('¡Muy bien!');
    expect(crearRegistro).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'lectura', lugar: 'liceo' }));
    reloj.mockRestore();
  });

  it('si el MP3 de la página falla, lee la página con la voz de respaldo en vez de quedar en silencio', async () => {
    cuentoDePrueba.paginas = [{ audioPaginaUrl: '/audio-generado/no-existe.mp3', palabras: [{ texto: 'sol', clave: 'sol' }] }];
    const hablada: string[] = [];
    vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(texto: string) { hablada.push(texto); } });
    vi.stubGlobal('speechSynthesis', { cancel: vi.fn(), speak: vi.fn() });
    // El archivo no se puede reproducir: el audio avisa del error
    vi.stubGlobal('Audio', class { onerror: (() => void) | null = null; play() { queueMicrotask(() => this.onerror?.()); return Promise.resolve(); } pause() {} });
    renderLectura();

    await userEvent.click(screen.getByRole('button', { name: /escuchar/i }));

    await vi.waitFor(() => expect(hablada).toContain('sol'));
    vi.unstubAllGlobals();
  });
  it('si el MP3 falla a mitad de la página, la voz de respaldo sigue desde la última palabra resaltada', async () => {
    cuentoDePrueba.paginas = [
      { audioPaginaUrl: '/audio-generado/corto.mp3', palabras: [{ texto: 'uno', clave: 'uno' }, { texto: 'dos', clave: 'dos' }, { texto: 'tres', clave: 'tres' }] },
    ];
    const hablada: string[] = [];
    vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(texto: string) { hablada.push(texto); } });
    vi.stubGlobal('speechSynthesis', { cancel: vi.fn(), speak: vi.fn() });
    // Dura 120 ms (40 ms por palabra) y falla a los 100 ms: el resaltado ya llegó a la tercera palabra.
    vi.stubGlobal(
      'Audio',
      class {
        duration = 0.12;
        playbackRate = 1;
        onloadedmetadata: (() => void) | null = null;
        onerror: (() => void) | null = null;
        play() {
          queueMicrotask(() => this.onloadedmetadata?.());
          setTimeout(() => this.onerror?.(), 100);
          return Promise.resolve();
        }
        pause() {}
      },
    );
    renderLectura();

    await userEvent.click(screen.getByRole('button', { name: /escuchar/i }));

    await vi.waitFor(() => expect(hablada).toContain('tres'));
    expect(hablada).not.toContain('uno');
    expect(hablada).not.toContain('dos');
    vi.unstubAllGlobals();
  });
});
