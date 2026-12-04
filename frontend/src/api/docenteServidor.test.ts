import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { borrarConducta, crearConducta, crearReconocimiento, deshacerReconocimiento, guardarPausas, listarConducta, listarReconocimientos, obtenerPausas, crearTarea, explicarErrorDeTablero, generarCodigo, guardarPlantillaDeTablero, guardarTableroDelNino, obtenerActividad, obtenerResumen, type TableroParaGuardar } from '@/api/docenteServidor';
import { olvidarSesionDelServidor } from '@/api/servidor';

const responder = (cuerpo: unknown, estado = 200) =>
  vi.fn().mockResolvedValue(new Response(JSON.stringify(cuerpo), { status: estado, headers: { 'Content-Type': 'application/json' } }));

const iniciarSesion = async () => {
  const { iniciarSesionEnServidor } = await import('@/api/servidor');
  vi.stubGlobal('fetch', responder({ token: '1|docente', usuario: { id: 1, nombre: 'Ana', email: 'a@l.cl', rol: 'docente' } }));
  await iniciarSesionEnServidor('a@l.cl', 'clave');
};

describe('docenteServidor', () => {
  beforeEach(async () => {
    olvidarSesionDelServidor();
    await iniciarSesion();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    olvidarSesionDelServidor();
  });

  it('generarCodigo pide el código del estudiante con el token de la docente', async () => {
    const pedir = responder({ codigo: '482130' });
    vi.stubGlobal('fetch', pedir);

    await expect(generarCodigo('est-1')).resolves.toBe('482130');

    const [url, opciones] = pedir.mock.calls[0];
    expect(url).toBe('/api/v1/estudiantes/est-1/codigo');
    expect(opciones.method).toBe('POST');
    expect(opciones.headers.Authorization).toBe('Bearer 1|docente');
  });

  it('generarCodigo explica que el servidor no tiene la clave configurada (503)', async () => {
    vi.stubGlobal('fetch', responder({ message: 'El servidor no tiene configurada la clave de las tarjetas.' }, 503));
    await expect(generarCodigo('est-1')).rejects.toMatchObject({ estado: 503, message: 'El servidor no tiene configurada la clave de las tarjetas.' });
  });

  it('crearTarea envía el cuento, a quién va y el límite al curso', async () => {
    const pedir = responder({ id: 't1', curso_id: 'c1', cuento: 'vocal-a', titulo: 'La vocal A', para_todo_el_curso: false, limite: '2026-12-10', nota: null, creada_at: '2026-12-02T10:00:00Z', estudiantes: [] }, 201);
    vi.stubGlobal('fetch', pedir);

    const tarea = await crearTarea('c1', { cuento: 'vocal-a', para_todo_el_curso: false, estudiante_ids: ['e1', 'e2'], limite: '2026-12-10', nota: 'Refuerzo' });

    expect(tarea.id).toBe('t1');
    const [url, opciones] = pedir.mock.calls[0];
    expect(url).toBe('/api/v1/cursos/c1/tareas');
    expect(opciones.method).toBe('POST');
    expect(JSON.parse(opciones.body)).toEqual({ cuento: 'vocal-a', para_todo_el_curso: false, estudiante_ids: ['e1', 'e2'], limite: '2026-12-10', nota: 'Refuerzo' });
  });

  it('obtenerActividad y obtenerResumen arman la dirección con sus parámetros', async () => {
    const pedir = responder({ desde: '2026-11-01', progresos: [], ingresos: [], lecturas: [], juegos: [], calma: [], tablero: [] });
    vi.stubGlobal('fetch', pedir);
    await obtenerActividad('e1', '2026-11-01');
    expect(pedir.mock.calls[0][0]).toBe('/api/v1/estudiantes/e1/actividad?desde=2026-11-01');

    const pedirResumen = responder({ dias: 7, desde: '2026-11-26', semana: [], estudiantes: [], cuentos_por_dia: [], pictogramas_mas_usados: [] });
    vi.stubGlobal('fetch', pedirResumen);
    await obtenerResumen('c1', 14);
    expect(pedirResumen.mock.calls[0][0]).toBe('/api/v1/cursos/c1/resumen?dias=14');
  });

  const tablero: TableroParaGuardar = {
    nombre: 'Tablero de Ana',
    volver_al_elegir: true,
    celdas: [
      { orden: 1, tipo: 'palabra', pictograma: 'yo', texto_mostrado: 'yo', categoria: 'personas', es_nucleo: true },
      {
        orden: 2,
        tipo: 'carpeta',
        texto_mostrado: 'Comida',
        categoria: 'objetos',
        carpeta: { nombre: 'Comida', volver_al_elegir: true, celdas: [{ orden: 1, tipo: 'palabra', pictograma: 'agua', texto_mostrado: 'agua', categoria: 'necesidades' }] },
      },
    ],
  };

  it('guardarTableroDelNino envía el árbol completo con PUT', async () => {
    const pedir = responder({ ...tablero, id: 9, es_plantilla: false });
    vi.stubGlobal('fetch', pedir);

    const guardado = await guardarTableroDelNino('e1', tablero);

    expect(guardado.es_plantilla).toBe(false);
    const [url, opciones] = pedir.mock.calls[0];
    expect(url).toBe('/api/v1/estudiantes/e1/tablero');
    expect(opciones.method).toBe('PUT');
    expect(JSON.parse(opciones.body)).toEqual(tablero);
  });

  it('guardarPlantillaDeTablero usa la ruta de la plantilla y avisa si la cuenta no es de administración', async () => {
    const pedir = responder({ message: 'This action is unauthorized.' }, 403);
    vi.stubGlobal('fetch', pedir);

    await expect(guardarPlantillaDeTablero(tablero)).rejects.toMatchObject({ estado: 403, message: expect.stringContaining('administración') });
    expect(pedir.mock.calls[0][0]).toBe('/api/v1/tableros/plantilla');
  });

  it('un 422 del tablero se explica con la palabra y la carpeta que hay que revisar', () => {
    const texto = explicarErrorDeTablero('The celdas.1.carpeta.celdas.0.es_nucleo field is prohibited.', tablero);
    expect(texto).toBe('No se pudo guardar el tablero: revisa la marca «siempre a la vista» (solo vale para palabras del tablero principal) de la palabra «agua» de la carpeta «Comida».');
    expect(explicarErrorDeTablero('The celdas.0.texto_mostrado field is required.', tablero)).toContain('el texto que se ve de «yo»');
    expect(explicarErrorDeTablero('Algo salió mal.', tablero)).toBe('Algo salió mal.');
  });

  describe('pausas, conducta y reconocimientos', () => {
    const docente = { Authorization: 'Bearer 1|docente' };

    it('guardarPausas hace PUT con solo las secciones indicadas y el token', async () => {
      const pedir = responder({ tienda: '2026-12-02T20:00:00Z', juegos: null });
      vi.stubGlobal('fetch', pedir);
      await expect(guardarPausas('e1', { tienda: 30 })).resolves.toEqual({ tienda: '2026-12-02T20:00:00Z', juegos: null });
      const [url, o] = pedir.mock.calls[0];
      expect(url).toBe('/api/v1/estudiantes/e1/pausas');
      expect(o.method).toBe('PUT');
      expect(JSON.parse(o.body)).toEqual({ tienda: 30 });
      expect(o.headers).toMatchObject(docente);
    });

    it('guardarPausas muestra el mensaje 422 y explica el 403', async () => {
      vi.stubGlobal('fetch', responder({ message: 'x', errors: { tienda: ['La pausa debe ser de 5 a 1440 minutos.'] } }, 422));
      await expect(guardarPausas('e1', { tienda: 1 })).rejects.toMatchObject({ estado: 422, message: 'La pausa debe ser de 5 a 1440 minutos.' });
      vi.stubGlobal('fetch', responder({ message: 'No' }, 403));
      await expect(guardarPausas('e1', { juegos: 15 })).rejects.toMatchObject({ estado: 403, message: expect.stringContaining('solo para docentes') });
    });

    it('obtenerPausas lee las pausas del listado de estudiantes', async () => {
      const lista = [{ id: 'e1', pausas: { tienda: '2026-12-02T20:00:00Z', juegos: null } }, { id: 'e2' }];
      const pedir = vi.fn().mockImplementation(async () => new Response(JSON.stringify(lista), { status: 200 }));
      vi.stubGlobal('fetch', pedir);
      await expect(obtenerPausas('e1')).resolves.toEqual({ tienda: '2026-12-02T20:00:00Z', juegos: null });
      await expect(obtenerPausas('e2')).resolves.toEqual({ tienda: null, juegos: null });
      await expect(obtenerPausas('e9')).rejects.toMatchObject({ estado: 404 });
    });

    it('listarConducta y crearConducta usan GET y POST con el token', async () => {
      const pedir = responder([{ id: 'c1' }]);
      vi.stubGlobal('fetch', pedir);
      await listarConducta('e1');
      expect(pedir.mock.calls[0][0]).toBe('/api/v1/estudiantes/e1/conducta');
      expect(pedir.mock.calls[0][1].method).toBe('GET');
      expect(pedir.mock.calls[0][1].headers).toMatchObject(docente);

      const crear = responder({ id: 'c2' }, 201);
      vi.stubGlobal('fetch', crear);
      await crearConducta('e1', { ocurrido_at: '2026-12-02T12:00:00.000Z', que_paso: 'Hecho', que_ayudo: null });
      expect(crear.mock.calls[0][1].method).toBe('POST');
      expect(JSON.parse(crear.mock.calls[0][1].body)).toEqual({ ocurrido_at: '2026-12-02T12:00:00.000Z', que_paso: 'Hecho', que_ayudo: null });
    });

    it('crearConducta muestra el 422 y borrarConducta explica el 403 de quien no es la autora', async () => {
      vi.stubGlobal('fetch', responder({ message: 'x', errors: { que_paso: ['Cuenta qué pasó con al menos 3 letras.'] } }, 422));
      await expect(crearConducta('e1', { ocurrido_at: 'x', que_paso: 'a' })).rejects.toMatchObject({ message: 'Cuenta qué pasó con al menos 3 letras.' });

      const prohibido = responder({ message: 'No' }, 403);
      vi.stubGlobal('fetch', prohibido);
      await expect(borrarConducta('c1')).rejects.toMatchObject({ estado: 403, message: expect.stringContaining('quien lo escribió') });
      expect(prohibido.mock.calls[0][0]).toBe('/api/v1/conducta/c1');
      expect(prohibido.mock.calls[0][1].method).toBe('DELETE');
    });

    it('borrarConducta acepta el 204', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
      await expect(borrarConducta('c1')).resolves.toBeUndefined();
    });

    it('listarReconocimientos y crearReconocimiento usan GET y POST', async () => {
      const pedir = responder([]);
      vi.stubGlobal('fetch', pedir);
      await listarReconocimientos('e1');
      expect(pedir.mock.calls[0][0]).toBe('/api/v1/estudiantes/e1/reconocimientos');
      expect(pedir.mock.calls[0][1].method).toBe('GET');

      const crear = responder({ id: 'r1' }, 201);
      vi.stubGlobal('fetch', crear);
      await crearReconocimiento('e1', { monedas: 3, motivo: 'Ayudó' });
      expect(crear.mock.calls[0][1].method).toBe('POST');
      expect(JSON.parse(crear.mock.calls[0][1].body)).toEqual({ monedas: 3, motivo: 'Ayudó' });
      expect(crear.mock.calls[0][1].headers).toMatchObject(docente);
    });

    it('crearReconocimiento muestra el 422 del tope diario y deshacerReconocimiento el de los 10 minutos', async () => {
      vi.stubGlobal('fetch', responder({ message: 'x', errors: { monedas: ['Hoy ya se dieron 10 monedas.'] } }, 422));
      await expect(crearReconocimiento('e1', { monedas: 5 })).rejects.toMatchObject({ estado: 422, message: 'Hoy ya se dieron 10 monedas.' });

      const tarde = responder({ message: 'Pasaron más de 10 minutos.' }, 422);
      vi.stubGlobal('fetch', tarde);
      await expect(deshacerReconocimiento('r1')).rejects.toMatchObject({ estado: 422, message: 'Pasaron más de 10 minutos.' });
      expect(tarde.mock.calls[0][0]).toBe('/api/v1/reconocimientos/r1');
      expect(tarde.mock.calls[0][1].method).toBe('DELETE');

      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
      await expect(deshacerReconocimiento('r1')).resolves.toBeUndefined();
    });
  });
});
