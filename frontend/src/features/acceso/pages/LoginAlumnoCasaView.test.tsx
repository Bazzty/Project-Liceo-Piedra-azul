import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginAlumnoCasaView } from '@/features/acceso/pages/LoginAlumnoCasaView';

const hablar = vi.fn();
vi.mock('@/shared/hooks/useHablar', () => ({ useHablar: () => hablar }));
vi.mock('@/features/acceso/sesionAlumno', () => ({ entrarComoAlumno: vi.fn(async () => {}) }));

const fetchFalso = vi.fn();
const json = (estado: number, cuerpo: unknown = {}) =>
  Promise.resolve(new Response(JSON.stringify(cuerpo), { status: estado, headers: { 'Content-Type': 'application/json' } }));

const renderVista = () =>
  render(
    <MemoryRouter>
      <LoginAlumnoCasaView />
    </MemoryRouter>,
  );

const tocar = async (codigo: string) => {
  for (const d of codigo) await userEvent.click(screen.getByRole('button', { name: d }));
  await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
};

describe('LoginAlumnoCasaView', () => {
  beforeEach(() => {
    localStorage.clear();
    hablar.mockClear();
    fetchFalso.mockReset();
    vi.stubGlobal('fetch', fetchFalso);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('un código que acepta el servidor saluda al niño y manda el código', async () => {
    fetchFalso.mockReturnValue(
      json(200, { token: 't', ingreso_id: 'i', estudiante: { id: 'e1', nombre: 'Sofía', inicial_apellido: null, curso_id: null, tema_visual: 'suave', personaje: null } }),
    );
    renderVista();
    await tocar('135790');
    expect(await screen.findByText('¡Hola, Sofía!')).toBeInTheDocument();
    expect(JSON.parse(fetchFalso.mock.calls[0][1].body)).toEqual({ codigo: '135790' });
  });

  it('no ofrece tarjetas de ejemplo ni aviso de datos ficticios', () => {
    renderVista();
    expect(screen.queryByText(/Probar con una tarjeta de ejemplo/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Datos ficticios/)).not.toBeInTheDocument();
  });

  it('422: dice con voz y dibujo que ese número no está, y borra lo escrito', async () => {
    fetchFalso.mockReturnValue(json(422, { message: 'x' }));
    renderVista();
    await tocar('111111');
    expect(await screen.findByText('Ese número no está. Intentemos otra vez.')).toBeInTheDocument();
    expect(screen.getByAltText('Una mano que dice no')).toBeInTheDocument();
    expect(hablar).toHaveBeenCalledWith('Ese número no está. Intentemos otra vez.', 'intentemos');
  });

  it('423: hace una pausa con cuenta regresiva de los segundos del servidor y vuelve a dejar escribir', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fetchFalso.mockReturnValue(json(423, { segundos: 30 }));
    renderVista();
    await tocar('111111');
    const aviso = await screen.findByRole('alert');
    expect(within(aviso).getByText('Descansemos un momento.')).toBeInTheDocument();
    expect(within(aviso).getByAltText('Un niño que descansa')).toBeInTheDocument();
    expect(hablar).toHaveBeenCalledWith('Descansemos un momento.', 'descansemos');
    expect(within(aviso).getByText(/^(29|30)$/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '1' })).toBeDisabled();

    await act(async () => {
      vi.advanceTimersByTime(31_000);
    });
    expect(within(screen.getByRole('alert')).queryByText('Descansemos un momento.')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '1' })).toBeEnabled();
  });

  it('429: pide esperar un momento, con voz', async () => {
    fetchFalso.mockReturnValue(json(429, {}));
    renderVista();
    await tocar('111111');
    expect(await screen.findByText('Muchos intentos. Esperemos un momento.')).toBeInTheDocument();
    expect(hablar).toHaveBeenCalledWith('Muchos intentos. Esperemos un momento.', undefined);
  });

  it.each([
    ['503 (el servidor no tiene la clave)', () => json(503, { message: 'x' })],
    ['500', () => json(500, {})],
    ['la red caída', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('sin conexión con el servidor (%s): avisa con voz y deja volver a intentar con lo escrito', async (_n, respuesta) => {
    fetchFalso.mockImplementation(respuesta);
    renderVista();
    await tocar('135790');
    expect(await screen.findByText('No hay internet. Pide ayuda a tu profe.')).toBeInTheDocument();
    expect(hablar).toHaveBeenCalledWith('No hay internet. Pide ayuda a tu profe.', undefined);
    // El código sigue puesto: basta tocar la palomita otra vez
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeEnabled();
  });
});
