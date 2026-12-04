import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CeldaDelServidor, TableroDelServidor } from '@/api/docenteServidor';
import { catalogo } from '@/features/tablero/catalogoDePrueba';
import { armarConjunto } from '@/features/tablero/edicionTablero';
import { arbolDeConjunto } from '@/features/tablero/editor/arbolDelServidor';
import { EditorTablero } from '@/features/tablero/editor/EditorTablero';
import { generarAudio } from '@/api/servidor';
import { reducirImagen } from '@/features/tablero/imagenes';
import { CATEGORIAS_INICIALES, construirPlantillaGeneral } from '@/features/tablero/plantillaGeneral';
import { useCursoStore } from '@/features/docente/useCursoStore';
import { useAuthStore } from '@/shared/store/useAuthStore';

type Arbol = TableroDelServidor & { celdas: CeldaDelServidor[] };

// El servidor de mentira: guarda en memoria lo que el editor pide y anota cada petición.
const { srv, oyentes, categoriasGuardadas } = vi.hoisted(() => ({
  srv: {
    plantilla: null as unknown as Record<string, unknown>,
    ninos: new Map<string, Record<string, unknown>>(),
    pictogramas: [] as Record<string, unknown>[],
    peticiones: [] as { metodo: string; ruta: string; cuerpo?: unknown }[],
    /** Si hay texto, el próximo PUT del tablero lo rechaza con un 422. */
    rechazo: null as string | null,
    /** Si es cierto, el servidor no responde. */
    caido: false,
    /** Si hay texto, el próximo pictograma nuevo se rechaza con un 422. */
    rechazoPictograma: null as string | null,
  },
  oyentes: new Set<() => void>(),
  categoriasGuardadas: { lista: [] as unknown[] },
}));
const avisar = () => oyentes.forEach((f) => f());

vi.mock('@/api/servidor', () => {
  class ErrorDeServidor extends Error {
    estado: number;
    constructor(mensaje: string, estado: number) {
      super(mensaje);
      this.estado = estado;
    }
  }
  const pedirConSesion = async (ruta: string, cuerpo: unknown, _accion: unknown, _valida: unknown, _senal: unknown, metodo = 'POST') => {
    srv.peticiones.push({ metodo, ruta, cuerpo });
    if (srv.caido) throw new ErrorDeServidor('No hay conexión con el servidor.', 0);
    const id = ruta.match(/^\/estudiantes\/([^/]+)\/tablero$/)?.[1];
    if (id) {
      if (metodo === 'GET') return structuredClone(srv.ninos.get(id) ?? { ...srv.plantilla, es_plantilla: true });
      if (metodo === 'DELETE') {
        srv.ninos.delete(id);
        return undefined;
      }
      if (srv.rechazo) throw new ErrorDeServidor(srv.rechazo, 422);
      srv.ninos.set(id, { ...structuredClone(cuerpo as object), es_plantilla: false });
      return structuredClone(srv.ninos.get(id));
    }
    if (ruta === '/tableros/plantilla') {
      if (metodo === 'GET') return structuredClone(srv.plantilla);
      if (srv.rechazo) throw new ErrorDeServidor(srv.rechazo, 422);
      srv.plantilla = { ...structuredClone(cuerpo as object), es_plantilla: true };
      return structuredClone(srv.plantilla);
    }
    if (ruta.startsWith('/pictogramas')) {
      if (metodo === 'GET') return structuredClone(srv.pictogramas);
      if (srv.rechazoPictograma) throw new ErrorDeServidor(srv.rechazoPictograma, 422);
      const datos = cuerpo as { palabra: string; categoria: string; imagen: string; alt_text: string; origen: string; arasaac_id?: number };
      const creado = { ref: datos.origen === 'arasaac' ? `arasaac-${datos.arasaac_id}` : `foto-${srv.pictogramas.length}`, palabra: datos.palabra, categoria: datos.categoria, imagen: datos.imagen, alt_text: datos.alt_text, audio: null, origen: datos.origen };
      srv.pictogramas.push(creado);
      return structuredClone(creado);
    }
    throw new Error(`Ruta sin simular: ${metodo} ${ruta}`);
  };
  return { ErrorDeServidor, pedirConSesion, generarAudio: vi.fn() };
});

vi.mock('@/api', async () => {
  const { useEffect, useState } = await import('react');
  const alumnos = [
    { id: 'ana', nombre: 'Ana', apellido: 'Pérez' },
    { id: 'luis', nombre: 'Luis', apellido: 'Soto' },
  ];
  /** Una lectura que se vuelve a hacer cada vez que el almacén avisa de un cambio, como las consultas en vivo. */
  const useReactivo = <T,>(leer: () => T): T => {
    const [valor, setValor] = useState(leer);
    useEffect(() => {
      const volver = () => setValor(leer());
      oyentes.add(volver);
      return () => {
        oyentes.delete(volver);
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return valor;
  };
  return {
    useAlumnos: () => alumnos,
    useCategorias: () => useReactivo(() => [...categoriasGuardadas.lista]),
    guardarCategorias: async (guardar: { id: string }[], borrar: string[] = []) => {
      const mapa = new Map((categoriasGuardadas.lista as { id: string }[]).map((c) => [c.id, c]));
      borrar.forEach((id) => mapa.delete(id));
      guardar.forEach((c) => mapa.set(c.id, c));
      categoriasGuardadas.lista = [...mapa.values()].sort((a, b) => (a as unknown as { orden: number }).orden - (b as unknown as { orden: number }).orden);
      avisar();
    },
  };
});

vi.mock('@/features/tablero/imagenes', async (original) => ({
  ...(await original<typeof import('@/features/tablero/imagenes')>()),
  reducirImagen: vi.fn(),
}));

vi.mock('@/features/tablero/arasaac', () => ({
  searchArasaacPictograms: vi.fn(async (palabra: string) => (palabra === 'galleta' ? [{ id: 123, url: 'https://arasaac.test/123.png' }] : [])),
}));

const usuario = (role: 'admin' | 'docente') =>
  useAuthStore.setState({ user: { id: 'u', nombre: 'N', email: 'n@l.cl', role, debeCambiarClave: false, revisaCuentos: false }, role });

/** La plantilla general como la entrega el servidor. */
const plantillaDelServidor = (): Arbol => {
  const [principal, ...carpetas] = construirPlantillaGeneral(catalogo);
  return { ...arbolDeConjunto(armarConjunto(principal, carpetas)), es_plantilla: true, id: 1 } as Arbol;
};

const general = () => srv.plantilla as unknown as Arbol;
const delNino = (id: string) => srv.ninos.get(id) as unknown as Arbol | undefined;
const carpeta = (nombre: string, arbol: Arbol = general()) => arbol.celdas.find((c) => c.tipo === 'carpeta' && c.texto_mostrado === nombre)?.carpeta ?? undefined;
const nombresDe = (celdas?: { texto_mostrado: string }[]) => (celdas ?? []).map((c) => c.texto_mostrado);
const peticiones = (metodo: string, patron: RegExp) => srv.peticiones.filter((p) => p.metodo === metodo && patron.test(p.ruta));

const abrir = async () => {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={cliente}>
      <EditorTablero />
    </QueryClientProvider>,
  );
  await screen.findByRole('button', { name: 'Agregar palabra' });
};
const tablaGrande = () => screen.getByRole('region', { name: /Tablero principal|Carpeta/ });
const carpetas = () => screen.getByRole('navigation', { name: 'Carpetas' });
const abrirCarpeta = (nombre: string) => userEvent.click(within(carpetas()).getByRole('button', { name: new RegExp(`Abrir la carpeta «${nombre}»`) }));
const elegirDestino = (valor: string) => userEvent.selectOptions(screen.getByLabelText('¿Qué tablero quieres editar?'), valor);

beforeEach(() => {
  oyentes.clear();
  srv.plantilla = plantillaDelServidor() as unknown as Record<string, unknown>;
  srv.ninos.clear();
  srv.peticiones.length = 0;
  srv.rechazo = null;
  srv.caido = false;
  srv.rechazoPictograma = null;
  srv.pictogramas = catalogo.map((p) => ({ ref: p.id, palabra: p.palabra, categoria: p.categoria, imagen: p.imagenUrl, alt_text: p.palabra, audio: null, origen: 'app' }));
  categoriasGuardadas.lista = structuredClone(CATEGORIAS_INICIALES);
  usuario('admin');
  vi.mocked(generarAudio).mockResolvedValue({ url: '/audio-generado/x.mp3', voz: 'elevenlabs', enCache: false, respaldo: false });
  vi.mocked(reducirImagen).mockResolvedValue('data:image/webp;base64,Rk9UTw==');
});

describe('Editor del tablero: lo que se ve', () => {
  it('pide la plantilla al servidor al abrir y muestra las palabras siempre a la vista, la grilla y las carpetas', async () => {
    await abrir();
    expect(peticiones('GET', /^\/tableros\/plantilla$/)).toHaveLength(1);
    const arriba = screen.getByRole('region', { name: 'Palabras siempre a la vista' });
    expect(within(arriba).getAllByRole('button', { name: /^Editar «/ })).toHaveLength(8);
    expect(within(tablaGrande()).getByRole('button', { name: 'Editar «hola»' })).toBeInTheDocument();
    expect(within(carpetas()).getAllByRole('button', { name: /^Abrir la carpeta/ })).toHaveLength(5);
  });

  it('al abrir una carpeta muestra sus palabras y permite volver', async () => {
    await abrir();
    await abrirCarpeta('Necesidades');
    expect(within(tablaGrande()).getByRole('button', { name: 'Editar «agua»' })).toBeInTheDocument();
    expect(within(tablaGrande()).queryByRole('button', { name: 'Editar «hola»' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Volver al tablero principal' }));
    expect(within(tablaGrande()).getByRole('button', { name: 'Editar «hola»' })).toBeInTheDocument();
  });

  it('si el servidor no responde lo dice y deja reintentar', async () => {
    srv.caido = true;
    const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={cliente}>
        <EditorTablero />
      </QueryClientProvider>,
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('No hay conexión con el servidor.');

    srv.caido = false;
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('button', { name: 'Agregar palabra' })).toBeInTheDocument();
  });
});

describe('Editor del tablero: quién edita qué', () => {
  it('administración parte por la plantilla; una docente no la ve y parte por el primer niño', async () => {
    usuario('docente');
    await abrir();
    expect(screen.queryByRole('group', { name: 'Plantilla' })).toBeNull();
    expect(screen.getByLabelText('¿Qué tablero quieres editar?')).toHaveDisplayValue('Ana Pérez');
    expect(peticiones('GET', /^\/estudiantes\/ana\/tablero$/)).toHaveLength(1);
    expect(peticiones('GET', /^\/tableros\/plantilla$/)).toHaveLength(0);
  });

  it('en administración la plantilla está en la lista y se guarda con PUT a la plantilla', async () => {
    await abrir();
    expect(within(screen.getByRole('group', { name: 'Plantilla' })).getAllByRole('option')).toHaveLength(1);
    await userEvent.click(within(tablaGrande()).getByRole('button', { name: 'Quitar «hola»' }));
    await waitFor(() => expect(peticiones('PUT', /^\/tableros\/plantilla$/)).toHaveLength(1));
  });
});

describe('Editor del tablero: agregar', () => {
  it('agrega una palabra con un dibujo del servidor y queda guardada al instante', async () => {
    await abrir();
    await userEvent.click(screen.getByRole('button', { name: 'Agregar palabra' }));
    const agregar = screen.getByRole('button', { name: 'Agregar' });
    expect(agregar).toBeDisabled(); // sin dibujo no se puede agregar
    await userEvent.type(screen.getByLabelText('Palabra'), 'agua');
    await userEvent.click(await screen.findByRole('button', { name: 'Usar el dibujo de «agua»' }));
    await userEvent.click(screen.getByRole('button', { name: 'Agregar' }));
    expect(await within(tablaGrande()).findByRole('button', { name: 'Editar «agua»' })).toBeInTheDocument();
    expect(nombresDe(general().celdas)).toContain('agua');
    expect(await screen.findByText('«agua» agregada. Guardado.')).toBeInTheDocument();
  });

  it('busca en ARASAAC, guarda el dibujo en el servidor con su descripción y lo usa', async () => {
    await abrir();
    await userEvent.click(screen.getByRole('button', { name: 'Agregar palabra' }));
    await userEvent.type(screen.getByLabelText('Palabra'), 'galleta');
    await userEvent.click(await screen.findByRole('button', { name: 'Usar la opción 1 de ARASAAC para «galleta»' }, { timeout: 2000 }));
    expect(await screen.findByText('Dibujo guardado.')).toBeInTheDocument();
    const creacion = peticiones('POST', /^\/pictogramas$/)[0];
    expect(creacion.cuerpo).toEqual({ palabra: 'galleta', categoria: 'basicas', imagen: 'https://arasaac.test/123.png', alt_text: 'Pictograma de «galleta»', origen: 'arasaac', arasaac_id: 123 });
    await userEvent.click(screen.getByRole('button', { name: 'Agregar' }));
    expect(await within(tablaGrande()).findByRole('button', { name: 'Editar «galleta»' })).toBeInTheDocument();
    expect(general().celdas.at(-1)).toMatchObject({ tipo: 'palabra', pictograma: 'arasaac-123', texto_mostrado: 'galleta' });
  });

  it('avisa cuando no encuentra dibujos', async () => {
    await abrir();
    await userEvent.click(screen.getByRole('button', { name: 'Agregar palabra' }));
    await userEvent.type(screen.getByLabelText('Palabra'), 'xyzzy');
    expect(await screen.findByText(/No encontré dibujos en ARASAAC/, {}, { timeout: 2000 })).toBeInTheDocument();
  });

  it('agrega una palabra que queda siempre a la vista', async () => {
    await abrir();
    await userEvent.click(screen.getByRole('button', { name: 'Agregar palabra siempre a la vista' }));
    expect(screen.getByRole('checkbox', { name: /Siempre a la vista/ })).toBeChecked();
    await userEvent.type(screen.getByLabelText('Palabra'), 'agua');
    await userEvent.click(await screen.findByRole('button', { name: 'Usar el dibujo de «agua»' }));
    await userEvent.click(screen.getByRole('button', { name: 'Agregar' }));
    const arriba = screen.getByRole('region', { name: 'Palabras siempre a la vista' });
    expect(await within(arriba).findByRole('button', { name: 'Editar «agua»' })).toBeInTheDocument();
    await waitFor(() => expect(general().celdas.at(-1)).toMatchObject({ texto_mostrado: 'agua', es_nucleo: true }));
  });

  it('dentro de una carpeta no ofrece «siempre a la vista»', async () => {
    await abrir();
    await abrirCarpeta('Necesidades');
    await userEvent.click(screen.getByRole('button', { name: 'Agregar palabra' }));
    expect(screen.queryByRole('checkbox', { name: /Siempre a la vista/ })).toBeNull();
  });

  it('agrega una carpeta nueva, vacía, que se puede abrir', async () => {
    await abrir();
    await userEvent.click(screen.getByRole('button', { name: 'Agregar carpeta' }));
    expect(screen.getByRole('button', { name: 'Agregar' })).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Nombre de la carpeta'), 'Comida');
    await userEvent.click(screen.getByRole('button', { name: 'Agregar' }));
    await within(carpetas()).findByRole('button', { name: /Abrir la carpeta «Comida»/ });
    await abrirCarpeta('Comida');
    expect(await screen.findByText('Aún no hay palabras aquí.')).toBeInTheDocument();
    await waitFor(() => expect(carpeta('Comida')).toEqual({ nombre: 'Comida', volver_al_elegir: true, celdas: [] }));
  });
});

describe('Editor del tablero: editar, mover y quitar', () => {
  it('cambia lo que se muestra y lo que dice, y lo muestra en la tarjeta', async () => {
    await abrir();
    await userEvent.click(within(tablaGrande()).getByRole('button', { name: 'Editar «hola»' }));
    const texto = screen.getByLabelText('Palabra');
    expect(texto).toHaveValue('hola');
    await userEvent.clear(texto);
    await userEvent.type(texto, 'Hola amigo');
    await userEvent.type(screen.getByLabelText(/Lo que dice el tablero/), 'Hola, ¿cómo estás?');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await within(tablaGrande()).findByRole('button', { name: 'Editar «Hola amigo»' })).toBeInTheDocument();
    expect(screen.getByText('Dice: «Hola, ¿cómo estás?»')).toBeInTheDocument();
    await waitFor(() => expect(general().celdas.find((c) => c.pictograma === 'pic-hola')).toMatchObject({ texto_mostrado: 'Hola amigo', texto_hablado: 'Hola, ¿cómo estás?' }));
  });

  it('marcar una palabra como «siempre a la vista» la sube a la fila de arriba', async () => {
    await abrir();
    await userEvent.click(within(tablaGrande()).getByRole('button', { name: 'Editar «hola»' }));
    await userEvent.click(screen.getByRole('checkbox', { name: /Siempre a la vista/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    const arriba = screen.getByRole('region', { name: 'Palabras siempre a la vista' });
    expect(await within(arriba).findByRole('button', { name: 'Editar «hola»' })).toBeInTheDocument();
  });

  it('mueve una palabra un lugar con los botones, y no ofrece mover más allá de los extremos', async () => {
    await abrir();
    await abrirCarpeta('Necesidades');
    expect(screen.getByRole('button', { name: 'Mover «agua» antes' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Mover «agua» después' }));
    await waitFor(() => expect(nombresDe(carpeta('Necesidades')?.celdas)).toEqual(['comer', 'agua']));
    expect(screen.getByRole('button', { name: 'Mover «agua» después' })).toBeDisabled();
  });

  it('anuncia lo que hizo y se puede deshacer', async () => {
    await abrir();
    await abrirCarpeta('Necesidades');
    expect(screen.getByRole('button', { name: 'Deshacer' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Quitar «comer»' }));
    expect(await screen.findByText('Palabra «comer» quitada. Guardado.')).toBeInTheDocument();
    expect(nombresDe(carpeta('Necesidades')?.celdas)).toEqual(['agua']);
    await userEvent.click(screen.getByRole('button', { name: 'Deshacer' }));
    await waitFor(() => expect(nombresDe(carpeta('Necesidades')?.celdas)).toEqual(['agua', 'comer']));
    expect(screen.getByText('Cambio deshecho.')).toBeInTheDocument();
  });

  it('quitar una carpeta con palabras la quita con todo su contenido, y deshacer la devuelve completa', async () => {
    await abrir();
    await userEvent.click(within(carpetas()).getByRole('button', { name: 'Quitar «Acciones»' }));
    await waitFor(() => expect(carpeta('Acciones')).toBeUndefined());
    expect(within(carpetas()).queryByRole('button', { name: /Abrir la carpeta «Acciones»/ })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Deshacer' }));
    await waitFor(() => expect(nombresDe(carpeta('Acciones')?.celdas)).toEqual(['abrazo', 'jugar']));
  });

  it('arrastrar una palabra sobre una carpeta la pasa a esa carpeta', async () => {
    await abrir();
    const origen = within(tablaGrande()).getByRole('button', { name: 'Editar «hola»' }).closest('li') as HTMLElement;
    const destino = within(carpetas()).getByRole('button', { name: /Abrir la carpeta «Personas»/ }).closest('li') as HTMLElement;
    const dataTransfer = { setData: vi.fn(), effectAllowed: '' };
    fireEvent.dragStart(origen, { dataTransfer });
    fireEvent.dragOver(destino, { dataTransfer });
    fireEvent.drop(destino, { dataTransfer });
    await waitFor(() => expect(nombresDe(carpeta('Personas')?.celdas)).toContain('hola'));
    expect(general().celdas.some((c) => c.pictograma === 'pic-hola')).toBe(false);
  });

  it('arrastrar una palabra sobre otra de la misma carpeta toma su lugar', async () => {
    await abrir();
    await abrirCarpeta('Necesidades');
    const lista = within(tablaGrande());
    const agua = lista.getByRole('button', { name: 'Editar «agua»' }).closest('li') as HTMLElement;
    const comer = lista.getByRole('button', { name: 'Editar «comer»' }).closest('li') as HTMLElement;
    const dataTransfer = { setData: vi.fn(), effectAllowed: '' };
    fireEvent.dragStart(agua, { dataTransfer });
    fireEvent.drop(comer, { dataTransfer });
    await waitFor(() => expect(nombresDe(carpeta('Necesidades')?.celdas)).toEqual(['comer', 'agua']));
  });
});

describe('Editor del tablero: el tablero de un niño', () => {
  const elegirAna = async () => {
    await elegirDestino('alumno:ana');
    await screen.findByText(/usa la plantilla general/);
  };

  it('un niño sin tablero propio usa la plantilla y no se guarda nada al mirarlo', async () => {
    await abrir();
    await elegirAna();
    expect(peticiones('GET', /^\/estudiantes\/ana\/tablero$/)).toHaveLength(1);
    expect(srv.peticiones.filter((p) => p.metodo === 'PUT' || p.metodo === 'DELETE')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /Volver a la plantilla/ })).toBeNull();
  });

  it('el primer cambio le crea su tablero propio con PUT, sin tocar la plantilla', async () => {
    await abrir();
    await elegirAna();
    const plantillaAntes = JSON.stringify(general());
    await userEvent.click(within(tablaGrande()).getByRole('button', { name: 'Quitar «hola»' }));
    await screen.findByText(/tiene su propio tablero/);
    const puts = peticiones('PUT', /^\/estudiantes\/ana\/tablero$/);
    expect(puts).toHaveLength(1);
    expect(nombresDe(delNino('ana')?.celdas)).not.toContain('hola');
    expect(JSON.stringify(general())).toBe(plantillaAntes);
    expect(within(tablaGrande()).queryByRole('button', { name: 'Editar «hola»' })).toBeNull();
  });

  it('deshacer el primer cambio de un niño con plantilla no le deja una copia propia idéntica (DELETE)', async () => {
    await abrir();
    await elegirAna();
    await userEvent.click(within(tablaGrande()).getByRole('button', { name: 'Quitar «hola»' }));
    await screen.findByText(/tiene su propio tablero/);
    await userEvent.click(screen.getByRole('button', { name: 'Deshacer' }));
    await screen.findByText(/usa la plantilla general/);
    expect(delNino('ana')).toBeUndefined();
    expect(peticiones('DELETE', /^\/estudiantes\/ana\/tablero$/)).toHaveLength(1);
    expect(within(tablaGrande()).getByRole('button', { name: 'Editar «hola»' })).toBeInTheDocument();
  });

  it('si ya tenía copia propia, deshacer un cambio solo revierte ese cambio y la copia se queda', async () => {
    await abrir();
    await elegirAna();
    await userEvent.click(within(tablaGrande()).getByRole('button', { name: 'Quitar «hola»' }));
    await screen.findByText(/tiene su propio tablero/);
    await userEvent.click(within(carpetas()).getByRole('button', { name: 'Quitar «Acciones»' }));
    await waitFor(() => expect(carpeta('Acciones', delNino('ana') as Arbol)).toBeUndefined());
    await userEvent.click(screen.getByRole('button', { name: 'Deshacer' }));
    await waitFor(() => expect(screen.getByText('Cambio deshecho.')).toBeInTheDocument());
    expect(carpeta('Acciones', delNino('ana') as Arbol)).toBeDefined();
    expect(screen.getByText(/tiene su propio tablero/)).toBeInTheDocument();
    expect(peticiones('DELETE', /tablero$/)).toHaveLength(0);
  });

  it('«Volver a la plantilla» borra su tablero propio (DELETE) y se puede deshacer', async () => {
    await abrir();
    await elegirAna();
    await userEvent.click(within(tablaGrande()).getByRole('button', { name: 'Quitar «hola»' }));
    await userEvent.click(await screen.findByRole('button', { name: /Volver a la plantilla/ }));
    // Pide confirmación antes de borrar nada
    const dialogo = await screen.findByRole('dialog', { name: 'Volver a la plantilla' });
    expect(peticiones('DELETE', /tablero$/)).toHaveLength(0);
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Volver a la plantilla' }));
    await screen.findByText(/usa la plantilla general/);
    expect(delNino('ana')).toBeUndefined();
    expect(within(tablaGrande()).getByRole('button', { name: 'Editar «hola»' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Deshacer' }));
    await screen.findByText(/tiene su propio tablero/);
    expect(nombresDe(delNino('ana')?.celdas)).not.toContain('hola');
  });

  it('al cambiar de tablero se limpia lo que se estaba haciendo', async () => {
    await abrir();
    await abrirCarpeta('Necesidades');
    await userEvent.click(screen.getByRole('button', { name: 'Quitar «comer»' }));
    await elegirAna();
    expect(screen.getByRole('button', { name: 'Deshacer' })).toBeDisabled();
    expect(within(tablaGrande()).getByRole('button', { name: 'Editar «hola»' })).toBeInTheDocument();
  });
});

describe('Editor del tablero: cuando el servidor no acepta el cambio', () => {
  it('un 422 se explica con la palabra y la carpeta a revisar, y la pantalla vuelve a lo guardado', async () => {
    await abrir();
    await elegirDestino('alumno:ana');
    await screen.findByText(/usa la plantilla general/);
    srv.rechazo = 'The celdas.8.carpeta.celdas.0.es_nucleo field is prohibited.';
    await userEvent.click(within(tablaGrande()).getByRole('button', { name: 'Quitar «hola»' }));

    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent(/revisa/);
    expect(delNino('ana')).toBeUndefined();
    expect(await within(tablaGrande()).findByRole('button', { name: 'Editar «hola»' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Deshacer' })).toBeDisabled();
    expect(screen.getByText(/usa la plantilla general/)).toBeInTheDocument();
  });
});

describe('Editor del tablero: casos de borde al guardar', () => {
  it('si un guardado falla, vuelve a lo último que sí se guardó y no a una foto vieja', async () => {
    await abrir();
    await elegirDestino('alumno:ana');
    await screen.findByText(/usa la plantilla general/);
    const quitables = () => screen.getAllByRole('button', { name: /^Quitar «/ });
    const primero = quitables()[0].getAttribute('aria-label') as string;
    const nombre1 = primero.replace(/^Quitar «|»$/g, '');
    await userEvent.click(quitables()[0]);
    await screen.findByText(/Guardado\./);
    const segundo = quitables()[0].getAttribute('aria-label') as string;
    const nombre2 = segundo.replace(/^Quitar «|»$/g, '');
    srv.rechazo = 'The celdas field is invalid.';
    await userEvent.click(quitables()[0]);
    await screen.findByRole('alert');
    // Lo primero quedó guardado y sigue quitado; lo segundo vuelve
    expect(await screen.findByRole('button', { name: `Editar «${nombre2}»` })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: `Editar «${nombre1}»` })).toBeNull();
  });

  it('«Deshacer» no pierde los audios generados después del cambio', async () => {
    await abrir();
    await userEvent.click(within(tablaGrande()).getByRole('button', { name: 'Quitar «hola»' }));
    await screen.findByText(/Guardado\./);
    await userEvent.click(screen.getByRole('button', { name: /Generar audios que faltan \(\d+\)/ }));
    await waitFor(() => expect(general().celdas.some((c) => c.audio_path === '/audio-generado/x.mp3')).toBe(true));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Generar audios que faltan (0)' })).toBeDisabled());
    await userEvent.click(screen.getByRole('button', { name: 'Deshacer' }));
    await screen.findByText('Cambio deshecho.');
    expect(nombresDe(general().celdas)).toContain('hola');
    expect(general().celdas.some((c) => c.audio_path === '/audio-generado/x.mp3')).toBe(true);
  });

  it('un audio que termina de generarse después de cambiar de estudiante no se escribe en el otro tablero', async () => {
    let terminar: (a: Awaited<ReturnType<typeof generarAudio>>) => void = () => undefined;
    vi.mocked(generarAudio).mockImplementation(() => new Promise((resolver) => (terminar = resolver)));
    await abrir();
    await elegirDestino('alumno:ana');
    await screen.findByText(/usa la plantilla general/);
    await userEvent.click(screen.getByRole('button', { name: 'Agregar palabra' }));
    await userEvent.type(screen.getByLabelText('Palabra'), 'agua');
    await userEvent.type(screen.getByLabelText(/Lo que dice el tablero/), 'Quiero un zapallito');
    await userEvent.click(await screen.findByRole('button', { name: 'Usar el dibujo de «agua»' }));
    await userEvent.click(screen.getByRole('button', { name: 'Agregar' }));
    await waitFor(() => expect(delNino('ana')).toBeDefined());
    await elegirDestino('alumno:luis');
    await screen.findByText(/usa la plantilla general/);
    const antes = peticiones('PUT', /tablero$/).length;
    await act(async () => terminar({ url: '/audio-generado/tarde.mp3', voz: 'piper' as const, enCache: false, respaldo: false }));
    expect(await screen.findByText(/Cambiaste de estudiante/)).toBeInTheDocument();
    expect(peticiones('PUT', /tablero$/)).toHaveLength(antes);
    expect(delNino('luis')).toBeUndefined();
    expect(delNino('ana')?.celdas.some((c) => c.audio_path === '/audio-generado/tarde.mp3')).toBe(false);
  });

  it('al cambiar de curso se olvida al estudiante elegido', async () => {
    act(() => useCursoStore.setState({ cursoId: 'c1' }));
    await abrir();
    await elegirDestino('alumno:ana');
    await screen.findByText(/usa la plantilla general/);
    act(() => useCursoStore.setState({ cursoId: 'c2' }));
    await waitFor(() => expect(screen.getByLabelText('¿Qué tablero quieres editar?')).toHaveValue('plantilla'));
    act(() => useCursoStore.setState({ cursoId: null }));
  });

  it('«Volver a la plantilla» pide confirmación y, si se cancela, no borra nada', async () => {
    await abrir();
    await elegirDestino('alumno:ana');
    await screen.findByText(/usa la plantilla general/);
    await userEvent.click(within(tablaGrande()).getByRole('button', { name: 'Quitar «hola»' }));
    await userEvent.click(await screen.findByRole('button', { name: /Volver a la plantilla/ }));
    const dialogo = await screen.findByRole('dialog', { name: 'Volver a la plantilla' });
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(peticiones('DELETE', /tablero$/)).toHaveLength(0);
    expect(delNino('ana')).toBeDefined();
  });
});

describe('Editor del tablero: probar', () => {
  it('«Probar el tablero» abre el tablero real', async () => {
    const { useTableroStore } = await import('@/shared/store/useTableroStore');
    useTableroStore.setState({ abierto: false });
    await abrir();
    await userEvent.click(screen.getByRole('button', { name: /Probar el tablero/ }));
    expect(useTableroStore.getState().abierto).toBe(true);
    act(() => useTableroStore.setState({ abierto: false }));
  });
});

describe('Editor del tablero: categorías', () => {
  const abrirCategorias = async () => {
    await abrir();
    await userEvent.click(screen.getByRole('button', { name: 'Categorías' }));
    return screen.getByRole('dialog', { name: 'Categorías' });
  };

  it('lista las categorías con su color', async () => {
    const dialogo = await abrirCategorias();
    expect(within(dialogo).getAllByRole('listitem')).toHaveLength(6);
    expect(within(dialogo).getByLabelText('Color de Necesidades')).toHaveDisplayValue('Rojo');
  });

  it('crea una categoría, que luego se puede usar al agregar una palabra', async () => {
    const dialogo = await abrirCategorias();
    await userEvent.type(within(dialogo).getByLabelText('Nueva categoría'), 'Comida');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Agregar' }));
    await within(dialogo).findByLabelText('Nombre de la categoría Comida');
    expect(categoriasGuardadas.lista).toHaveLength(7);
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Listo' }));
    await userEvent.click(screen.getByRole('button', { name: 'Agregar palabra' }));
    expect(within(screen.getByLabelText(/Categoría/)).getByRole('option', { name: 'Comida' })).toBeInTheDocument();
  });

  it('renombra al salir del campo y no guarda un nombre vacío', async () => {
    const dialogo = await abrirCategorias();
    const campo = within(dialogo).getByLabelText('Nombre de la categoría Acciones');
    await userEvent.clear(campo);
    await userEvent.type(campo, 'Qué hago');
    await userEvent.tab();
    await waitFor(() => expect((categoriasGuardadas.lista as { nombre: string }[]).some((c) => c.nombre === 'Qué hago')).toBe(true));
    const otro = within(dialogo).getByLabelText('Nombre de la categoría Objetos');
    await userEvent.clear(otro);
    await userEvent.tab();
    expect(otro).toHaveValue('Objetos');
  });

  it('cambia el color de una categoría y las celdas lo toman', async () => {
    const dialogo = await abrirCategorias();
    await userEvent.selectOptions(within(dialogo).getByLabelText('Color de Objetos'), 'alerta');
    await waitFor(() => expect((categoriasGuardadas.lista as { id: string; color: string }[]).find((c) => c.id === 'objetos')?.color).toBe('alerta'));
  });

  it('ordena las categorías con los botones', async () => {
    const dialogo = await abrirCategorias();
    expect(within(dialogo).getByRole('button', { name: 'Subir la categoría Necesidades' })).toBeDisabled();
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Bajar la categoría Necesidades' }));
    await waitFor(() => expect((categoriasGuardadas.lista as { nombre: string }[])[0].nombre).toBe('Emociones'));
  });

  it('no deja quitar una categoría en uso, y explica por qué; una sin uso sí se quita', async () => {
    const dialogo = await abrirCategorias();
    const enUso = within(dialogo).getByRole('button', { name: 'Quitar la categoría Acciones' });
    expect(enUso).toBeDisabled();
    expect(within(dialogo).getAllByText(/En uso en \d+ celdas: no se puede quitar/).length).toBeGreaterThan(0);

    await userEvent.type(within(dialogo).getByLabelText('Nueva categoría'), 'Vacía');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Agregar' }));
    await userEvent.click(await within(dialogo).findByRole('button', { name: 'Quitar la categoría Vacía' }));
    await waitFor(() => expect(categoriasGuardadas.lista).toHaveLength(6));
  });
});

describe('Editor del tablero: selector de dibujos', () => {
  const abrirDialogoDePalabra = async (palabra: string) => {
    await abrir();
    await userEvent.click(screen.getByRole('button', { name: 'Agregar palabra' }));
    if (palabra) await userEvent.type(screen.getByLabelText('Palabra'), palabra);
  };
  const entradaDeFoto = () => screen.getByLabelText('Elegir una foto de este equipo');
  const foto = (nombre = 'liceo.jpg', tipo = 'image/jpeg') => new File(['x'], nombre, { type: tipo });
  const elegirOpcionDeArasaac = () => screen.findByRole('button', { name: 'Usar la opción 1 de ARASAAC para «galleta»' }, { timeout: 2000 });
  const describirFoto = (texto = 'Fachada del liceo') => userEvent.type(screen.getByLabelText(/Descripción de la foto/), texto);

  it('un dibujo de ARASAAC se guarda en el servidor y avisa', async () => {
    await abrirDialogoDePalabra('galleta');
    await userEvent.click(await elegirOpcionDeArasaac());
    expect(await screen.findByText('Dibujo guardado.')).toBeInTheDocument();
    expect(peticiones('POST', /^\/pictogramas$/)).toHaveLength(1);
  });

  it('si el servidor no guarda el dibujo, lo dice y no lo elige', async () => {
    srv.rechazoPictograma = 'El texto alternativo es obligatorio.';
    await abrirDialogoDePalabra('galleta');
    await userEvent.click(await elegirOpcionDeArasaac());
    expect(await screen.findByText('El texto alternativo es obligatorio.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Agregar' })).toBeDisabled();
  });

  it('un dibujo ya guardado se reutiliza sin volver a crearlo', async () => {
    await abrirDialogoDePalabra('galleta');
    await userEvent.click(await elegirOpcionDeArasaac());
    await screen.findByText('Dibujo guardado.');
    await userEvent.click(screen.getByRole('button', { name: 'Usar la opción 1 de ARASAAC para «galleta»' }));
    expect(peticiones('POST', /^\/pictogramas$/)).toHaveLength(1);
  });

  it('muestra la atribución de ARASAAC junto a sus dibujos y al pie de la página', async () => {
    await abrirDialogoDePalabra('galleta');
    await elegirOpcionDeArasaac();
    const creditos = screen.getAllByText(/Pictogramas:/);
    expect(creditos.length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByRole('link', { name: 'ARASAAC' })[0]).toHaveAttribute('href', 'https://arasaac.org');
  });

  it('sube una foto propia con su descripción: se reduce, se guarda en el servidor y queda elegida', async () => {
    await abrirDialogoDePalabra('liceo');
    await describirFoto();
    const archivo = foto();
    await userEvent.upload(entradaDeFoto(), archivo);
    expect(reducirImagen).toHaveBeenCalledWith(archivo);
    expect(await screen.findByText('Foto guardada.')).toBeInTheDocument();
    expect(peticiones('POST', /^\/pictogramas$/)[0].cuerpo).toEqual({ palabra: 'liceo', categoria: 'propias', imagen: 'data:image/webp;base64,Rk9UTw==', alt_text: 'Fachada del liceo', origen: 'foto' });
    await userEvent.click(screen.getByRole('button', { name: 'Agregar' }));
    expect(await within(tablaGrande()).findByRole('button', { name: 'Editar «liceo»' })).toBeInTheDocument();
    expect(general().celdas.at(-1)?.pictograma).toMatch(/^foto-/);
  });

  it('sin palabra no se puede subir una foto, y lo explica', async () => {
    await abrirDialogoDePalabra('');
    expect(screen.getByRole('button', { name: 'Subir una foto' })).toBeDisabled();
    expect(screen.getByText('Escribe primero la palabra para poder subir su foto.')).toBeInTheDocument();
  });

  it('sin descripción tampoco: el texto alternativo es obligatorio', async () => {
    await abrirDialogoDePalabra('liceo');
    expect(screen.getByRole('button', { name: 'Subir una foto' })).toBeDisabled();
    expect(screen.getByText(/Escribe la descripción de la foto/)).toBeInTheDocument();
    await describirFoto('Patio');
    expect(screen.getByRole('button', { name: 'Subir una foto' })).toBeEnabled();
  });

  it('avisa que no se suban fotos de niños', async () => {
    await abrirDialogoDePalabra('liceo');
    await describirFoto();
    expect(screen.getByText(/No subas fotos de niños/)).toBeInTheDocument();
  });

  it('rechaza lo que no es una imagen y las fotos demasiado pesadas, sin guardar nada', async () => {
    await abrirDialogoDePalabra('liceo');
    fireEvent.change(entradaDeFoto(), { target: { files: [foto('lista.pdf', 'application/pdf')] } });
    expect(await screen.findByText(/no es una imagen/)).toBeInTheDocument();
    const pesada = foto();
    Object.defineProperty(pesada, 'size', { value: 11 * 1024 * 1024 });
    fireEvent.change(entradaDeFoto(), { target: { files: [pesada] } });
    expect(await screen.findByText(/más de 10 MB/)).toBeInTheDocument();
    expect(reducirImagen).not.toHaveBeenCalled();
    expect(peticiones('POST', /^\/pictogramas$/)).toHaveLength(0);
  });

  it('si la foto reducida pasa los 300 KB del servidor, avisa y no la envía', async () => {
    vi.mocked(reducirImagen).mockResolvedValue(`data:image/webp;base64,${'A'.repeat(400_100)}`);
    await abrirDialogoDePalabra('liceo');
    await describirFoto();
    await userEvent.upload(entradaDeFoto(), foto());
    expect(await screen.findByText(/máximo 300 KB/)).toBeInTheDocument();
    expect(peticiones('POST', /^\/pictogramas$/)).toHaveLength(0);
  });

  it('si la foto no se puede preparar, avisa y no guarda nada', async () => {
    vi.mocked(reducirImagen).mockRejectedValue(new Error('imagen rota'));
    await abrirDialogoDePalabra('liceo');
    await describirFoto();
    await userEvent.upload(entradaDeFoto(), foto());
    expect(await screen.findByText('imagen rota')).toBeInTheDocument();
    expect(peticiones('POST', /^\/pictogramas$/)).toHaveLength(0);
  });

  it('las fotos ya subidas quedan en «Mis fotos» para volver a usarlas', async () => {
    await abrirDialogoDePalabra('liceo');
    await describirFoto();
    await userEvent.upload(entradaDeFoto(), foto());
    await screen.findByText('Foto guardada.');
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Agregar palabra' }));
    const mis = await screen.findByRole('region', { name: 'Mis fotos' });
    await userEvent.click(within(mis).getByRole('button', { name: 'Usar mi foto de «liceo»' }));
    expect(screen.getByText('Dibujo elegido para «liceo».')).toBeInTheDocument();
  });
});

describe('Editor del tablero: audio de las palabras nuevas', () => {
  const frase = 'Quiero un zapallito';
  /** Agrega «agua» con dibujo del catálogo pero diciendo algo que no tiene grabación en la app. */
  const agregarConLoQueDice = async () => {
    await abrir();
    await userEvent.click(screen.getByRole('button', { name: 'Agregar palabra' }));
    await userEvent.type(screen.getByLabelText('Palabra'), 'agua');
    await userEvent.type(screen.getByLabelText(/Lo que dice el tablero/), frase);
    await userEvent.click(await screen.findByRole('button', { name: 'Usar el dibujo de «agua»' }));
    await userEvent.click(screen.getByRole('button', { name: 'Agregar' }));
  };
  const celdaAgregada = () => general().celdas.at(-1);

  it('al guardar una palabra nueva genera su audio y lo guarda en la celda', async () => {
    await agregarConLoQueDice();
    expect(await screen.findByText(`Audio de «${frase}» listo.`)).toBeInTheDocument();
    expect(generarAudio).toHaveBeenCalledWith(frase);
    expect(celdaAgregada()).toMatchObject({ texto_mostrado: 'agua', audio_path: '/audio-generado/x.mp3', audio_texto: frase });
  });

  it('si el servidor falla, la palabra se guarda igual y se avisa que sonará con la voz del navegador', async () => {
    vi.mocked(generarAudio).mockRejectedValue(new Error('Para generar audio, vuelve a ingresar con tu cuenta de docente.'));
    await agregarConLoQueDice();
    expect(await screen.findByText(/vuelve a ingresar con tu cuenta de docente.*voz del navegador/)).toBeInTheDocument();
    expect(celdaAgregada()).toMatchObject({ texto_mostrado: 'agua' });
    expect(celdaAgregada()?.audio_path).toBeUndefined();
  });

  it('el botón «Generar audios que faltan» reintenta lo que no se pudo y se apaga al terminar', async () => {
    vi.mocked(generarAudio).mockRejectedValue(new Error('No se pudo generar el audio.'));
    await agregarConLoQueDice();
    await screen.findByText(/voz del navegador/);
    vi.mocked(generarAudio).mockResolvedValue({ url: '/audio-generado/y.mp3', voz: 'piper', enCache: false, respaldo: true });
    await userEvent.click(screen.getByRole('button', { name: /Generar audios que faltan \(\d+\)/ }));
    await waitFor(() => expect(celdaAgregada()).toMatchObject({ audio_path: '/audio-generado/y.mp3', audio_texto: frase }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Generar audios que faltan (0)' })).toBeDisabled());
  });

  it('cambiar lo que dice una palabra con audio genera uno nuevo y no usa el viejo', async () => {
    await agregarConLoQueDice();
    await screen.findByText(`Audio de «${frase}» listo.`);
    await userEvent.click(within(tablaGrande()).getByRole('button', { name: 'Editar «agua»' }));
    const campo = screen.getByLabelText(/Lo que dice el tablero/);
    await userEvent.clear(campo);
    await userEvent.type(campo, 'Quiero un zapallo');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(celdaAgregada()).toMatchObject({ audio_texto: 'Quiero un zapallo' }));
    expect(generarAudio).toHaveBeenLastCalledWith('Quiero un zapallo');
  });
});
