import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { guardarSesionAlumno } from '@/api/alumno';
import { db } from '@/db/db';
import { DibujarConLuz } from '@/shared/components/calma/DibujarConLuz';
import { enviarDibujosPendientes } from '@/shared/components/calma/dibujosServicio';
import { useAuthStore } from '@/shared/store/useAuthStore';

const hablar = vi.fn();
vi.mock('@/shared/hooks/useHablar', () => ({ useHablar: () => hablar }));
vi.mock('@/shared/components/calma/exportarImagen', () => ({ exportarWebp: () => 'data:image/webp;base64,QUJD' }));

const fetchFalso = vi.fn();
const json = (estado: number, cuerpo?: unknown) =>
  Promise.resolve(new Response(cuerpo === undefined ? null : JSON.stringify(cuerpo), { status: estado, headers: { 'Content-Type': 'application/json' } }));

const ctxFalso = new Proxy({}, { get: (o, k) => (k in o ? (o as Record<string | symbol, unknown>)[k] : vi.fn()), set: (o, k, v) => ((o as Record<string | symbol, unknown>)[k] = v) !== undefined });

beforeEach(async () => {
  hablar.mockClear();
  fetchFalso.mockReset();
  fetchFalso.mockImplementation(() => json(201, { id: 'x', creado: '2026-12-02T10:00:00Z', imagen: 'data:image/webp;base64,QUJD' }));
  vi.stubGlobal('fetch', fetchFalso);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctxFalso as unknown as CanvasRenderingContext2D);
  localStorage.clear();
  guardarSesionAlumno({ token: 'tok-nino', ingresoId: 'ing', estudianteId: 'est-1', lugar: 'casa' });
  await db.dibujosPendientes.clear();
  useAuthStore.setState({ activeStudentId: 'est-1', supervision: false, alumnoToken: 'tok-nino' });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const dibujarTrazo = () => {
  const lienzo = screen.getByRole('img', { name: /Lienzo/ });
  fireEvent.pointerDown(lienzo, { clientX: 10, clientY: 10, pointerId: 1 });
  fireEvent.pointerMove(lienzo, { clientX: 40, clientY: 30, pointerId: 1 });
  fireEvent.pointerMove(lienzo, { clientX: 80, clientY: 30, pointerId: 1 });
  fireEvent.pointerUp(lienzo, { clientX: 80, clientY: 30, pointerId: 1 });
};
/** La ruta sin la consulta (?limite=…&antes=…). */
const rutaDe = (url: unknown) => String(url).split('?')[0];
const llamadasA = (ruta: string, metodo: string) => fetchFalso.mock.calls.filter(([url, init]) => rutaDe(url).endsWith(ruta) && (init?.method ?? 'GET') === metodo);

describe('Dibujar: herramientas', () => {
  it('ofrece ocho colores, tres pinceles, goma, deshacer, borrar todo y cambio de fondo; todos de al menos 64 px', () => {
    render(<DibujarConLuz />);
    const colores = screen.getByRole('group', { name: 'Colores' });
    expect(colores.querySelectorAll('button')).toHaveLength(8);
    expect(screen.getByRole('group', { name: 'Grosor del pincel' }).querySelectorAll('button')).toHaveLength(3);
    for (const n of ['Goma', 'Deshacer', 'Borrar todo', 'Fondo oscuro', 'Guardar mi dibujo']) expect(screen.getByRole('button', { name: n })).toBeInTheDocument();
    // w-16 / h-16 = 4rem = 64 px
    for (const b of colores.querySelectorAll('button')) expect(b.className).toContain('w-16 h-16');
  });

  it('deshacer y borrar todo se habilitan al dibujar; borrar pide confirmar con íconos', async () => {
    const usuario = userEvent.setup();
    render(<DibujarConLuz />);
    expect(screen.getByRole('button', { name: 'Deshacer' })).toBeDisabled();
    dibujarTrazo();
    expect(screen.getByRole('button', { name: 'Deshacer' })).toBeEnabled();

    await usuario.click(screen.getByRole('button', { name: 'Borrar todo' }));
    expect(hablar).toHaveBeenCalledWith('¿Borramos todo?');
    await usuario.click(screen.getByRole('button', { name: 'No, no borrar' }));
    expect(screen.getByRole('button', { name: 'Deshacer' })).toBeEnabled();

    await usuario.click(screen.getByRole('button', { name: 'Borrar todo' }));
    await usuario.click(screen.getByRole('button', { name: 'Sí, borrar todo' }));
    expect(screen.getByRole('button', { name: 'Deshacer' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Borrar todo' })).toBeDisabled();
  });

  it('cambia el fondo entre blanco y oscuro', async () => {
    const usuario = userEvent.setup();
    render(<DibujarConLuz />);
    await usuario.click(screen.getByRole('button', { name: 'Fondo oscuro' }));
    expect(screen.getByRole('button', { name: 'Fondo blanco' })).toBeInTheDocument();
  });
});

describe('Dibujar: guardar', () => {
  it('sube el dibujo con el token del niño, un ULID y el webp, y el osito dice «¡Guardé tu dibujo!»', async () => {
    const usuario = userEvent.setup();
    render(<DibujarConLuz />);
    dibujarTrazo();
    await usuario.click(screen.getByRole('button', { name: 'Guardar mi dibujo' }));

    await waitFor(() => expect(llamadasA('/alumno/dibujos', 'POST')).toHaveLength(1));
    const [, init] = llamadasA('/alumno/dibujos', 'POST')[0];
    expect(init.headers.Authorization).toBe('Bearer tok-nino');
    const cuerpo = JSON.parse(init.body);
    expect(cuerpo.id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(cuerpo.imagen).toBe('data:image/webp;base64,QUJD');
    await waitFor(() => expect(hablar).toHaveBeenCalledWith('¡Guardé tu dibujo!'));
    expect(await db.dibujosPendientes.count()).toBe(0);
  });

  it('no guarda un lienzo vacío', async () => {
    const usuario = userEvent.setup();
    render(<DibujarConLuz />);
    await usuario.click(screen.getByRole('button', { name: 'Guardar mi dibujo' }));
    expect(llamadasA('/alumno/dibujos', 'POST')).toHaveLength(0);
  });

  it('sin conexión queda en Dexie, el osito igual lo guarda, y se reintenta después con el mismo id', async () => {
    fetchFalso.mockImplementation(() => Promise.reject(new TypeError('sin red')));
    const usuario = userEvent.setup();
    render(<DibujarConLuz />);
    dibujarTrazo();
    await usuario.click(screen.getByRole('button', { name: 'Guardar mi dibujo' }));

    await waitFor(async () => expect(await db.dibujosPendientes.count()).toBe(1));
    const pendiente = (await db.dibujosPendientes.toArray())[0];
    expect(pendiente).toMatchObject({ alumnoId: 'est-1', imagen: 'data:image/webp;base64,QUJD', token: 'tok-nino' });
    expect(hablar).toHaveBeenCalledWith('¡Guardé tu dibujo!');

    // Vuelve la red
    fetchFalso.mockClear();
    fetchFalso.mockImplementation(() => json(201, { id: pendiente.id, creado: pendiente.creado, imagen: pendiente.imagen }));
    expect(await enviarDibujosPendientes()).toBe(1);
    expect(JSON.parse(llamadasA('/alumno/dibujos', 'POST')[0][1].body).id).toBe(pendiente.id);
    expect(await db.dibujosPendientes.count()).toBe(0);
  });

  it('con un 5xx también queda en Dexie; con un rechazo definitivo (422) no se guarda ni se reintenta', async () => {
    fetchFalso.mockImplementation(() => json(503, {}));
    const usuario = userEvent.setup();
    const { unmount } = render(<DibujarConLuz />);
    dibujarTrazo();
    await usuario.click(screen.getByRole('button', { name: 'Guardar mi dibujo' }));
    await waitFor(async () => expect(await db.dibujosPendientes.count()).toBe(1));
    unmount();

    await db.dibujosPendientes.clear();
    fetchFalso.mockImplementation(() => json(422, { message: 'x' }));
    render(<DibujarConLuz />);
    dibujarTrazo();
    await usuario.click(screen.getByRole('button', { name: 'Guardar mi dibujo' }));
    await waitFor(() => expect(hablar).toHaveBeenCalledWith('No pude guardar tu dibujo.'));
    expect(await db.dibujosPendientes.count()).toBe(0);
  });

  it('en supervisión de la docente guardar está desactivado y no llama al servidor', async () => {
    useAuthStore.setState({ supervision: true });
    const usuario = userEvent.setup();
    render(<DibujarConLuz />);
    dibujarTrazo();
    const guardar = screen.getByRole('button', { name: 'Guardar mi dibujo' });
    expect(guardar).toHaveAttribute('aria-disabled', 'true');
    await usuario.click(guardar);
    expect(llamadasA('/alumno/dibujos', 'POST')).toHaveLength(0);
    expect(await db.dibujosPendientes.count()).toBe(0);
  });
});

describe('Mis dibujos', () => {
  const dibujos = [
    { id: 'd2', creado: '2026-12-02T10:00:00Z', imagen: 'data:image/webp;base64,Mg==' },
    { id: 'd1', creado: '2026-12-01T10:00:00Z', imagen: 'data:image/webp;base64,MQ==' },
  ];

  it('muestra la galería, abre uno a pantalla completa y lo borra con confirmación', async () => {
    fetchFalso.mockImplementation((url: string, init?: RequestInit) => {
      if (init?.method === 'DELETE') return json(204);
      if (rutaDe(url).endsWith('/alumno/dibujos')) return json(200, dibujos);
      return json(404, {});
    });
    const usuario = userEvent.setup();
    render(<DibujarConLuz />);
    await usuario.click(screen.getByRole('button', { name: 'Mis dibujos' }));

    const miniaturas = await screen.findAllByRole('button', { name: /Abrir mi dibujo/ });
    expect(miniaturas).toHaveLength(2);
    expect(screen.getAllByRole('img', { name: 'Mi dibujo' })).toHaveLength(2);

    await usuario.click(miniaturas[0]);
    const visor = screen.getByRole('dialog', { name: 'Mi dibujo' });
    expect(visor.querySelector('img')).toHaveAttribute('src', dibujos[0].imagen);

    await usuario.click(screen.getByRole('button', { name: 'Borrar este dibujo' }));
    // «No» deja todo como estaba
    await usuario.click(screen.getByRole('button', { name: 'No, no borrar' }));
    expect(llamadasA('/alumno/dibujos/d2', 'DELETE')).toHaveLength(0);
    await usuario.click(screen.getByRole('button', { name: 'Borrar este dibujo' }));
    await usuario.click(screen.getByRole('button', { name: 'Sí, borrar' }));

    await waitFor(() => expect(llamadasA('/alumno/dibujos/d2', 'DELETE')).toHaveLength(1));
    expect(llamadasA('/alumno/dibujos/d2', 'DELETE')[0][1].headers.Authorization).toBe('Bearer tok-nino');
    await waitFor(() => expect(screen.getAllByRole('button', { name: /Abrir mi dibujo/ })).toHaveLength(1));
  });

  it('un dibujo que espera conexión aparece en la galería y se borra solo de Dexie', async () => {
    await db.dibujosPendientes.add({ id: 'p1', alumnoId: 'est-1', imagen: 'data:image/webp;base64,UA==', creado: '2026-12-03T10:00:00Z', token: 'tok-nino' });
    fetchFalso.mockImplementation((url: string) => (rutaDe(url).endsWith('/alumno/dibujos') ? json(503, {}) : json(404, {})));
    const usuario = userEvent.setup();
    render(<DibujarConLuz />);
    await usuario.click(screen.getByRole('button', { name: 'Mis dibujos' }));
    const [unico] = await screen.findAllByRole('button', { name: /Abrir mi dibujo/ });
    await usuario.click(unico);
    await usuario.click(screen.getByRole('button', { name: 'Borrar este dibujo' }));
    await usuario.click(screen.getByRole('button', { name: 'Sí, borrar' }));
    await waitFor(async () => expect(await db.dibujosPendientes.count()).toBe(0));
    expect(llamadasA('/alumno/dibujos/p1', 'DELETE')).toHaveLength(0);
  });

  it('pide de a 12; con una página llena ofrece ver más y trae la siguiente desde el último', async () => {
    const pagina = (desde: number, n: number) =>
      Array.from({ length: n }, (_, i) => ({ id: `d${desde + i}`, creado: `2026-11-${String(28 - desde - i).padStart(2, '0')}T10:00:00Z`, imagen: 'data:image/webp;base64,MQ==' }));
    fetchFalso.mockImplementation((url: string) => {
      if (!rutaDe(url).endsWith('/alumno/dibujos')) return json(404, {});
      return json(200, String(url).includes('antes=d11') ? pagina(12, 3) : pagina(0, 12));
    });
    const usuario = userEvent.setup();
    render(<DibujarConLuz />);
    await usuario.click(screen.getByRole('button', { name: 'Mis dibujos' }));
    expect(await screen.findAllByRole('button', { name: /Abrir mi dibujo/ })).toHaveLength(12);
    expect(String(llamadasA('/alumno/dibujos', 'GET')[0][0])).toContain('limite=12');

    await usuario.click(screen.getByRole('button', { name: 'Ver más dibujos' }));
    await waitFor(() => expect(screen.getAllByRole('button', { name: /Abrir mi dibujo/ })).toHaveLength(15));
    // La última página vino incompleta: no hay más
    expect(screen.queryByRole('button', { name: 'Ver más dibujos' })).not.toBeInTheDocument();
  });

  it('en supervisión no se puede borrar', async () => {
    useAuthStore.setState({ supervision: true });
    fetchFalso.mockImplementation(() => json(200, dibujos));
    const usuario = userEvent.setup();
    render(<DibujarConLuz />);
    await usuario.click(screen.getByRole('button', { name: 'Mis dibujos' }));
    await usuario.click((await screen.findAllByRole('button', { name: /Abrir mi dibujo/ }))[0]);
    expect(screen.queryByRole('button', { name: 'Borrar este dibujo' })).not.toBeInTheDocument();
  });
});
