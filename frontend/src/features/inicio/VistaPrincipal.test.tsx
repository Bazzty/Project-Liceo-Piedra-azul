import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { VistaPrincipal } from '@/features/inicio/VistaPrincipal';
import { ROUTES } from '@/app/routes';
import { useAuthStore } from '@/shared/store/useAuthStore';
import { useReconocimientosDelServidor } from '@/sync/reconocimientosDelServidor';

const datos = vi.hoisted(() => ({ alumno: {} as Record<string, unknown>, hablar: vi.fn() }));

vi.mock('@/shared/hooks/useHablar', async (original) => ({
  ...(await original<typeof import('@/shared/hooks/useHablar')>()),
  useHablar: () => datos.hablar,
}));

// Sin base local: los datos del niño se simulan.
vi.mock('@/api', async (original) => ({
  ...(await original<typeof import('@/api')>()),
  useAlumno: () => datos.alumno,
  useCuentos: () => [],
  useRegistrosDeAlumno: () => [],
  useProgresosDeAlumno: () => [],
}));

const renderInicio = () =>
  render(
    <MemoryRouter initialEntries={[ROUTES.menu]}>
      <Routes>
        <Route path={ROUTES.menu} element={<VistaPrincipal />} />
        <Route path={ROUTES.aprender} element={<p>Pantalla de niveles</p>} />
        <Route path={ROUTES.miCuento} element={<p>Pantalla de Mi cuento</p>} />
        <Route path={ROUTES.inicio} element={<p>Pantalla de ingreso</p>} />
      </Routes>
    </MemoryRouter>,
  );

describe('VistaPrincipal', () => {
  beforeEach(() => {
    datos.alumno = { id: 'ana', nombre: 'Ana' };
    datos.hablar.mockClear();
    useReconocimientosDelServidor.setState({ porAlumno: {}, vistosPorAlumno: {} });
    useAuthStore.setState({ activeStudentId: 'ana', role: 'estudiante', sessionType: 'casa', supervision: false });
  });

  it('saluda al niño por su nombre y ofrece leer, hablar y estrellas', () => {
    renderInicio();

    expect(screen.getByRole('heading', { name: 'Menú de Ana' })).toBeInTheDocument();
    expect(screen.getByText('¡Hola, Ana!')).toBeInTheDocument();
    for (const opcion of [/leer/i, /hablar/i, /estrellas/i]) {
      expect(screen.getAllByRole('button', { name: opcion }).length).toBeGreaterThan(0);
    }
  });

  it('salir cierra la sesión y vuelve al ingreso', async () => {
    renderInicio();

    await userEvent.click(screen.getByRole('button', { name: 'Salir' }));

    expect(screen.getByText('Pantalla de ingreso')).toBeInTheDocument();
    expect(useAuthStore.getState().activeStudentId).toBeNull();
  });

  it('ofrece «Mi cuento» con su voz y lleva a armar el cuento', async () => {
    renderInicio();

    expect(screen.getByRole('button', { name: 'Escuchar: Mi cuento' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Mi cuento' }));

    expect(screen.getByText('Pantalla de Mi cuento')).toBeInTheDocument();
  });

  it('la agenda de arriba es la que dejó la docente, o Leer → Hablar si no dejó ninguna', () => {
    const { unmount } = renderInicio();
    expect(screen.getByRole('button', { name: 'Primero: Leer' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Después: Hablar' })).toBeInTheDocument();
    unmount();

    datos.alumno = { id: 'ana', nombre: 'Ana', agenda: ['estrellas', 'leer'] };
    renderInicio();
    expect(screen.getByRole('button', { name: 'Primero: Estrellas' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Después: Leer' })).toBeInTheDocument();
  });

  it('muestra la tienda del osito, y la oculta mientras está en pausa', () => {
    const { unmount } = renderInicio();
    expect(screen.getByRole('button', { name: /Tienda del osito/ })).toBeInTheDocument();
    unmount();

    datos.alumno = { id: 'ana', nombre: 'Ana', pausas: { tienda: new Date(Date.now() + 3_600_000).toISOString(), juegos: null } };
    renderInicio();
    expect(screen.queryByRole('button', { name: /Tienda del osito/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mi cuento' })).toBeInTheDocument();
  });

  it('con la pausa de la tienda vencida, la entrada vuelve a aparecer', () => {
    datos.alumno = { id: 'ana', nombre: 'Ana', pausas: { tienda: new Date(Date.now() - 1000).toISOString(), juegos: null } };
    renderInicio();
    expect(screen.getByRole('button', { name: /Tienda del osito/ })).toBeInTheDocument();
  });

  it('una pausa de los juegos no oculta la tienda', () => {
    datos.alumno = { id: 'ana', nombre: 'Ana', pausas: { tienda: null, juegos: new Date(Date.now() + 3_600_000).toISOString() } };
    renderInicio();
    expect(screen.getByRole('button', { name: /Tienda del osito/ })).toBeInTheDocument();
  });

  describe('monedas que regala la profesora', () => {
    const haceHoras = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
    const regalos = [
      { id: 'r1', monedas: 2, creado: haceHoras(2) },
      { id: 'r2', monedas: 3, creado: haceHoras(1) },
    ];

    it('el osito lo celebra con voz una sola vez y lo marca como visto', () => {
      useReconocimientosDelServidor.setState({ porAlumno: { ana: regalos } });
      const primera = renderInicio();

      expect(screen.getByText('¡Tu profesora te regaló 5 monedas!')).toBeInTheDocument();
      expect(datos.hablar).toHaveBeenCalledWith('¡Tu profesora te regaló 5 monedas!', undefined);
      expect(useReconocimientosDelServidor.getState().vistosPorAlumno['ana']).toEqual(['r1', 'r2']);
      primera.unmount();

      datos.hablar.mockClear();
      renderInicio();
      expect(screen.queryByText(/Tu profesora te regaló/)).not.toBeInTheDocument();
      expect(screen.getByText('¡Hola, Ana!')).toBeInTheDocument();
    });

    it('un regalo nuevo se celebra aparte, sin repetir los ya vistos', () => {
      useReconocimientosDelServidor.setState({ porAlumno: { ana: [...regalos, { id: 'r3', monedas: 1, creado: haceHoras(0) }] }, vistosPorAlumno: { ana: ['r1', 'r2'] } });
      renderInicio();
      expect(screen.getByText('¡Tu profesora te regaló 1 moneda!')).toBeInTheDocument();
    });

    it('en una tablet nueva no celebra de golpe los regalos antiguos', () => {
      useReconocimientosDelServidor.setState({ porAlumno: { ana: [{ id: 'viejo', monedas: 5, creado: haceHoras(24 * 10) }, regalos[1]] } });
      renderInicio();
      expect(screen.getByText('¡Tu profesora te regaló 3 monedas!')).toBeInTheDocument();
    });

    it('no celebra los regalos de otro niño', () => {
      useReconocimientosDelServidor.setState({ porAlumno: { beto: regalos } });
      renderInicio();
      expect(screen.queryByText(/Tu profesora te regaló/)).not.toBeInTheDocument();
      expect(useReconocimientosDelServidor.getState().vistosPorAlumno['beto']).toBeUndefined();
    });

    it('en supervisión de la docente no se muestra ni se marca como visto', () => {
      useAuthStore.setState({ supervision: true });
      useReconocimientosDelServidor.setState({ porAlumno: { ana: regalos } });
      renderInicio();
      expect(screen.queryByText(/Tu profesora te regaló/)).not.toBeInTheDocument();
      expect(useReconocimientosDelServidor.getState().vistosPorAlumno['ana']).toBeUndefined();
    });
  });
});
