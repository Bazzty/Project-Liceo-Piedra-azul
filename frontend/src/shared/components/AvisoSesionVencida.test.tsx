import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { guardarSesionAlumno, leerSesionAlumno } from '@/api/alumno';
import { AvisoSesionVencida } from '@/shared/components/AvisoSesionVencida';
import { useAuthStore } from '@/shared/store/useAuthStore';

vi.mock('@/shared/components/OsoBurbuja', () => ({ OsoBurbuja: () => null }));

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('{}', { status: 503 }))));
  guardarSesionAlumno({ token: 'tok', ingresoId: 'ing', estudianteId: 'est-1', lugar: 'aula' });
  useAuthStore.setState({ activeStudentId: 'est-1', alumnoToken: 'tok', ingresoId: 'ing', supervision: false, isSessionExpiredModalOpen: true, sessionType: 'aula' });
});
afterEach(() => vi.unstubAllGlobals());

describe('AvisoSesionVencida', () => {
  it('al terminar cierra de verdad al niño: sin token guardado, una recarga no lo devuelve al menú', async () => {
    render(
      <MemoryRouter>
        <AvisoSesionVencida />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Terminar y descansar' }));

    expect(useAuthStore.getState()).toMatchObject({ activeStudentId: null, alumnoToken: null, isSessionExpiredModalOpen: false });
    expect(leerSesionAlumno()).toBeNull();
  });
});
