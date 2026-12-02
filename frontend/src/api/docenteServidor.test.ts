import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearTarea, explicarErrorDeTablero, generarCodigo, guardarPlantillaDeTablero, guardarTableroDelNino, obtenerActividad, obtenerResumen, type TableroParaGuardar } from '@/api/docenteServidor';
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
});
