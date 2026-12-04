import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/db/db';

const guardarDibujo = vi.fn();
vi.mock('@/api/alumno', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/alumno')>()),
  guardarDibujo: (...a: unknown[]) => guardarDibujo(...a),
  leerSesionAlumno: () => ({ token: 'tok-B', ingresoId: 'i', estudianteId: 'B', lugar: 'casa' }),
}));

import { enviarDibujosPendientes } from './dibujosServicio';

const base = { imagen: 'data:image/webp;base64,QQ==', creado: new Date().toISOString() };

describe('enviarDibujosPendientes', () => {
  beforeEach(async () => {
    guardarDibujo.mockReset();
    await db.dibujosPendientes.clear();
  });

  it('un dibujo sin token de otro niño no se sube con la sesión activa', async () => {
    await db.dibujosPendientes.add({ id: 'A1', alumnoId: 'A', token: '', ...base });
    expect(await enviarDibujosPendientes()).toBe(0);
    expect(guardarDibujo).not.toHaveBeenCalled();
    expect(await db.dibujosPendientes.count()).toBe(1);
  });

  it('un token vencido no frena los dibujos de otros niños', async () => {
    await db.dibujosPendientes.bulkAdd([
      { id: 'A1', alumnoId: 'A', token: 'tok-A', ...base, creado: new Date(Date.now() - 2000).toISOString() },
      { id: 'B1', alumnoId: 'B', token: 'tok-B', ...base, creado: new Date(Date.now() - 1000).toISOString() },
    ]);
    guardarDibujo.mockImplementation(async (_id: string, _img: string, token: string) =>
      token === 'tok-A' ? { ok: false, definitivo: false, sinSesion: true } : { ok: true, dibujo: { id: 'B1', creado: '', imagen: '' } },
    );
    expect(await enviarDibujosPendientes()).toBe(1);
    expect((await db.dibujosPendientes.toArray()).map((d) => d.id)).toEqual(['A1']);
  });
});
