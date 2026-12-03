import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROUTES } from '@/app/routes';
import { TiendaView } from '@/features/tienda/TiendaView';
import { useAuthStore } from '@/shared/store/useAuthStore';
import { useTareasDelServidor } from '@/sync/tareasDelServidor';
import type { Alumno, Progreso } from '@/types';

const datos = vi.hoisted(() => ({
  alumno: { id: 'ana', nombre: 'Ana' } as Alumno,
  progresos: [] as Progreso[],
  actualizar: vi.fn(),
  guardarOsito: vi.fn(),
  hablar: vi.fn(),
}));

vi.mock('@/api/alumno', async (original) => ({
  ...(await original<typeof import('@/api/alumno')>()),
  guardarOsito: (...args: unknown[]) => datos.guardarOsito(...args),
}));

vi.mock('@/shared/hooks/useHablar', () => ({ useHablar: () => datos.hablar }));

// Sin base local: 4 cuentos leídos = 12 monedas.
vi.mock('@/api', async (original) => ({
  ...(await original<typeof import('@/api')>()),
  useAlumno: () => datos.alumno,
  useProgresosDeAlumno: () => datos.progresos,
  useRegistrosDeAlumno: () => [],
  actualizarAlumno: (id: string, cambios: Partial<Alumno>) => {
    datos.actualizar(id, cambios);
    return Promise.resolve(1);
  },
}));

const renderTienda = () =>
  render(
    <MemoryRouter initialEntries={[ROUTES.tienda]}>
      <Routes>
        <Route path={ROUTES.tienda} element={<TiendaView />} />
        <Route path={ROUTES.menu} element={<p>Menú</p>} />
      </Routes>
    </MemoryRouter>,
  );

describe('TiendaView', () => {
  beforeEach(() => {
    datos.alumno = { id: 'ana', nombre: 'Ana' } as Alumno;
    datos.progresos = ['c1', 'c2', 'c3', 'c4'].map((cuentoId) => ({ alumnoId: 'ana', cuentoId, completado: true, fechaUltimoAcceso: '' }));
    datos.actualizar.mockClear();
    datos.guardarOsito.mockReset().mockResolvedValue(true);
    datos.hablar.mockClear();
    useTareasDelServidor.setState({ porAlumno: {} });
    useAuthStore.setState({ activeStudentId: 'ana', role: 'estudiante', sessionType: 'casa', supervision: false, alumnoToken: 'tok-ana' });
  });

  it('muestra las monedas ganadas y compra un color, que queda puesto en el osito', async () => {
    renderTienda();
    expect(screen.getByRole('status', { name: 'Tienes 12 monedas' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Comprar Café por 10 monedas' }));

    expect(datos.actualizar).toHaveBeenCalledWith('ana', { osito: { look: { color: 'cafe' }, compradas: ['color-cafe'] } });
    expect(datos.guardarOsito).toHaveBeenCalledWith('tok-ana', { look: { color: 'cafe' }, compradas: ['color-cafe'] });
  });

  it('si el servidor no guarda la compra, la devuelve a como estaba y avisa con voz', async () => {
    datos.guardarOsito.mockResolvedValue(false);
    renderTienda();

    await userEvent.click(screen.getByRole('button', { name: 'Comprar Café por 10 monedas' }));

    await vi.waitFor(() => expect(datos.actualizar).toHaveBeenCalledTimes(2));
    expect(datos.actualizar).toHaveBeenLastCalledWith('ana', { osito: { look: { color: 'celeste' }, compradas: [] } });
    expect(datos.hablar).toHaveBeenCalledWith('No pude guardar. Intenta otra vez.');
  });

  it('si no le alcanza, no compra: solo le dice cuánto le falta', async () => {
    datos.progresos = datos.progresos.slice(0, 1); // 3 monedas
    renderTienda();
    await userEvent.click(screen.getByRole('button', { name: 'Gorros' }));
    await userEvent.click(screen.getByRole('button', { name: 'Gorro de lana: te faltan 5 monedas' }));
    expect(datos.actualizar).not.toHaveBeenCalled();
  });

  it('lo ya comprado se pone y se saca sin gastar monedas', async () => {
    datos.alumno = { ...datos.alumno, osito: { look: { color: 'celeste', lentes: 'redondos' }, compradas: ['lentes-redondos', 'lentes-estrella'] } };
    renderTienda();
    expect(screen.getByRole('status', { name: 'Tienes 0 monedas' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Lentes' }));

    await userEvent.click(screen.getByRole('button', { name: /Ponerle Lentes de estrella/i }));
    expect(datos.actualizar).toHaveBeenLastCalledWith('ana', {
      osito: { look: { color: 'celeste', lentes: 'estrella' }, compradas: ['lentes-redondos', 'lentes-estrella'] },
    });

    await userEvent.click(screen.getByRole('button', { name: /Sacar Lentes redondos/i }));
    expect(datos.actualizar).toHaveBeenLastCalledWith('ana', {
      osito: { look: { color: 'celeste' }, compradas: ['lentes-redondos', 'lentes-estrella'] },
    });
  });

  it('en modo supervisión la docente no puede gastar las monedas del niño', () => {
    useAuthStore.setState({ supervision: true });
    renderTienda();
    expect(screen.getByRole('button', { name: 'Comprar Café por 10 monedas' })).toBeDisabled();
  });

  it('con la tienda en pausa vuelve al menú, y con la pausa vencida se ve normal', () => {
    datos.alumno = { ...datos.alumno, pausas: { tienda: new Date(Date.now() + 3_600_000).toISOString(), juegos: null } } as Alumno;
    const { unmount } = renderTienda();
    expect(screen.getByText('Menú')).toBeInTheDocument();
    unmount();

    datos.alumno = { ...datos.alumno, pausas: { tienda: new Date(Date.now() - 1000).toISOString(), juegos: null } } as Alumno;
    renderTienda();
    expect(screen.queryByText('Menú')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Comprar Café por 10 monedas' })).toBeInTheDocument();
  });

  it('una pausa de los juegos no cierra la tienda', () => {
    datos.alumno = { ...datos.alumno, pausas: { tienda: null, juegos: new Date(Date.now() + 3_600_000).toISOString() } } as Alumno;
    renderTienda();
    expect(screen.queryByText('Menú')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Comprar Café por 10 monedas' })).toBeInTheDocument();
  });

  it('con el apoyo «Sin tienda» vuelve al menú', () => {
    datos.alumno = { ...datos.alumno, apoyos: { sinTienda: { activo: true } } } as Alumno;
    renderTienda();
    expect(screen.getByText('Menú')).toBeInTheDocument();
  });
});
