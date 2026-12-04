import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FolderPlus, Play, Plus } from 'lucide-react';
import { guardarCategorias, useAlumnos, useCategorias } from '@/api';
import { aPictograma, usePictogramasDelServidor } from '@/api/docenteServidor';
import { generarAudio } from '@/api/servidor';
import { Cargando, ErrorDeCarga } from '@/features/docente/components/estadoDeCarga';
import { EncabezadoPagina, Hoja } from '@/features/docente/components/Hoja';
import { necesitaAudio, textoHablado } from '@/features/tablero/audioDeCeldas';
import { franjaDeColor } from '@/features/tablero/coloresTablero';
import { usoDeCategorias } from '@/features/tablero/edicionCategorias';
import {
  actualizarCelda,
  agregarCarpeta,
  agregarCelda,
  moverCelda,
  moverRelativo,
  nuevaCeldaPalabra,
  pasarCelda,
  quitarCelda,
  tablerosDelConjunto,
  type Conjunto,
} from '@/features/tablero/edicionTablero';
import { BarraDeTableros } from '@/features/tablero/editor/BarraDeTableros';
import { CeldaEditable } from '@/features/tablero/editor/CeldaEditable';
import { DialogoCategorias } from '@/features/tablero/editor/DialogoCategorias';
import { DialogoCelda, type DatosDeCelda } from '@/features/tablero/editor/DialogoCelda';
import { useTableroEditable, type Destino } from '@/features/tablero/editor/useTableroEditable';
import { useCursoStore } from '@/features/docente/useCursoStore';
import { conservarAudios } from '@/features/tablero/editor/conservarAudios';
import { Creditos } from '@/shared/components/Creditos';
import { useAuthStore } from '@/shared/store/useAuthStore';
import { useTableroStore } from '@/shared/store/useTableroStore';
import { Button, Modal } from '@/shared/ui';
import type { CategoriaTablero, CeldaTablero } from '@/types';

type Dialogo =
  | { tipo: 'palabra-nueva'; tableroId: string; nucleo: boolean }
  | { tipo: 'carpeta-nueva' }
  | { tipo: 'editar'; tableroId: string; celdaId: string }
  | { tipo: 'categorias' };

interface Arrastre {
  tableroId: string;
  celdaId: string;
}

const desdeClave = (clave: string): Destino => {
  const [tipo, ...resto] = clave.split(':');
  return tipo === 'alumno' ? { tipo: 'alumno', alumnoId: resto.join(':') } : { tipo: 'plantilla' };
};

const BOTON_AGREGAR =
  'min-h-12 flex items-center justify-center gap-2 rounded-card border-2 border-dashed border-borderStrong bg-app px-3 text-sm font-bold text-primary cursor-pointer hover:border-brand';

/**
 * Editor del tablero de comunicación. Se ve como lo ve el niño (palabras siempre a la vista, grilla y carpetas al
 * costado) y cada cambio se guarda al instante en el servidor, con «Deshacer». Un niño sin tablero propio recibe su
 * copia de la plantilla en su primer cambio. La plantilla solo la edita administración.
 */
export const EditorTablero: React.FC = () => {
  const alumnos = useAlumnos();
  const categorias = useCategorias();
  const delServidor = usePictogramasDelServidor();
  const pictogramas = useMemo(() => delServidor.data?.map(aPictograma), [delServidor.data]);
  const esAdmin = useAuthStore((s) => s.user?.role === 'admin');
  const abrirTablero = useTableroStore((s) => s.abrir);

  const cursoId = useCursoStore((s) => s.cursoId);
  const [elegido, setElegido] = useState<Destino | null>(null);
  // Administración parte por la plantilla; una docente, por el primer niño del curso.
  const primero = alumnos?.find((a) => a.id)?.id;
  // Un niño elegido que ya no es de este curso no se mantiene: se vuelve al destino por defecto.
  const elegidoVigente = elegido && (elegido.tipo === 'plantilla' || !alumnos || alumnos.some((a) => a.id === elegido.alumnoId)) ? elegido : null;
  const destino: Destino | null = elegidoVigente ?? (esAdmin ? { tipo: 'plantilla' } : primero ? { tipo: 'alumno', alumnoId: primero } : null);
  const { editable, cargando, error: errorDeCarga, reintentar, fijar, guardar, restablecer: restablecerEnServidor } = useTableroEditable(destino);
  const [tableroId, setTableroId] = useState<string | null>(null);
  const [dialogo, setDialogo] = useState<Dialogo | null>(null);
  const [aviso, setAviso] = useState('');
  /** Cuando el servidor no pudo guardar: se dice en claro y el cambio se deshace en pantalla. */
  const [errorAlGuardar, setErrorAlGuardar] = useState('');
  /** Aparte del aviso de lo que se guardó: el audio se genera en segundo plano y puede tardar o fallar. */
  const [avisoAudio, setAvisoAudio] = useState('');
  const [generando, setGenerando] = useState(false);
  const [deshacer, setDeshacer] = useState<(() => Promise<void>) | null>(null);
  const [confirmandoRestablecer, setConfirmandoRestablecer] = useState(false);
  // Al cambiar de curso se olvida al niño elegido y todo lo que dependía de él (se ajusta durante el dibujo).
  const [cursoVisto, setCursoVisto] = useState(cursoId);
  if (cursoVisto !== cursoId) {
    setCursoVisto(cursoId);
    setElegido(null);
    setTableroId(null);
    setDeshacer(null);
    setAviso('');
    setAvisoAudio('');
    setErrorAlGuardar('');
    setConfirmandoRestablecer(false);
  }
  const arrastre = useRef<Arrastre | null>(null);
  /** El conjunto más reciente: así dos cambios seguidos no parten de una versión vieja. */
  const ultimo = useRef<Conjunto | undefined>(undefined);
  /** Si el niño ya tiene copia propia guardada. Se actualiza al guardar, para no depender de que la pantalla ya se haya vuelto a dibujar. */
  const copiaGuardada = useRef(false);
  /** Lo último que el servidor tiene guardado: a eso se vuelve si un guardado falla (no a una foto vieja tomada antes). */
  const guardado = useRef<Conjunto | undefined>(undefined);
  /** Cuántos guardados van en camino: mientras haya alguno, lo que se ve en pantalla aún no es lo guardado. */
  const pendientes = useRef(0);
  /** Qué se está editando ahora (plantilla o un niño): lo que termina tarde, para otro destino, se descarta. */
  const claveActual = useRef('plantilla');
  const claveDestino = destino?.tipo === 'alumno' ? `alumno:${destino.alumnoId}` : 'plantilla';
  useEffect(() => {
    claveActual.current = claveDestino;
  }, [claveDestino]);
  useEffect(() => {
    ultimo.current = editable?.conjunto;
    if (pendientes.current === 0) {
      guardado.current = editable?.conjunto;
      copiaGuardada.current = editable?.copiaPropia ?? false;
    }
  }, [editable]);

  const alumno = destino?.tipo === 'alumno' ? alumnos?.find((a) => a.id === destino.alumnoId) : undefined;
  const nombreAlumno = alumno ? `${alumno.nombre} ${alumno.apellido}`.trim() : '';
  const alumnoId = destino?.tipo === 'alumno' ? destino.alumnoId : undefined;

  const cambiarDestino = (clave: string) => {
    claveActual.current = clave;
    setElegido(desdeClave(clave));
    setTableroId(null);
    setDeshacer(null);
    setAviso('');
    setErrorAlGuardar('');
  };

  /** Guarda en el servidor lo que se dejó en pantalla; si no se puede, dice por qué. Devuelve si salió bien. */
  const persistir = async (conjunto: Conjunto): Promise<boolean> => {
    const clave = claveActual.current;
    pendientes.current += 1;
    try {
      await guardar(conjunto);
      if (claveActual.current === clave) {
        setErrorAlGuardar('');
        guardado.current = conjunto;
        if (alumnoId !== undefined) copiaGuardada.current = true;
      }
      return true;
    } catch (error) {
      if (claveActual.current === clave) setErrorAlGuardar(error instanceof Error ? error.message : 'No se pudo guardar el tablero.');
      return false;
    } finally {
      pendientes.current -= 1;
    }
  };

  /** Aplica un cambio: lo muestra y lo guarda al instante, y deja a mano «Deshacer». */
  const aplicar = async (descripcion: string, cambiar: (c: Conjunto) => Conjunto) => {
    const antes = ultimo.current;
    if (!antes) return;
    const despues = cambiar(antes);
    if (despues === antes) return;
    // Un niño que todavía usaba la plantilla (copia virtual) no tenía nada guardado: este cambio crea su tablero propio
    const eraVirtual = alumnoId !== undefined && !copiaGuardada.current;
    const clave = claveActual.current;
    ultimo.current = despues;
    fijar(despues, alumnoId !== undefined ? true : undefined);
    if (!(await persistir(despues))) {
      // Se cambió de estudiante mientras se guardaba: la pantalla ya es de otro tablero y no se toca
      if (claveActual.current !== clave) return;
      // El servidor no lo aceptó: la pantalla vuelve a lo último que sí está guardado (si hubo otro cambio después, ese
      // viaja con su propio guardado y se resuelve solo)
      if (ultimo.current === despues) {
        const vuelta = guardado.current ?? antes;
        ultimo.current = vuelta;
        fijar(vuelta, alumnoId !== undefined ? copiaGuardada.current : undefined);
      }
      setAviso('');
      return;
    }
    if (claveActual.current !== clave) return;
    setDeshacer(() => async () => {
      // Deshacer ese primer cambio es volver a no tener copia, no guardar una copia idéntica a la plantilla:
      // así el niño sigue recibiendo las mejoras de la plantilla.
      if (eraVirtual && alumnoId !== undefined) {
        try {
          await restablecerEnServidor();
        } catch (error) {
          setErrorAlGuardar(error instanceof Error ? error.message : 'No se pudo deshacer el cambio.');
          return;
        }
        copiaGuardada.current = false;
      } else {
        // Los audios generados después de ese cambio se conservan: deshacer no los pierde
        const objetivo = conservarAudios(antes, ultimo.current ?? antes);
        if (!(await persistir(objetivo))) return;
        ultimo.current = objetivo;
        fijar(objetivo, undefined);
        setAviso('Cambio deshecho.');
        setDeshacer(null);
        return;
      }
      ultimo.current = antes;
      fijar(antes, eraVirtual ? false : undefined);
      setAviso('Cambio deshecho.');
      setDeshacer(null);
    });
    setAviso(`${descripcion}. Guardado.`);
  };

  /** El niño deja su tablero propio y vuelve a la plantilla. */
  const restablecer = async () => {
    if (alumnoId === undefined || !editable?.copiaPropia) return;
    const antes = editable.conjunto;
    try {
      await restablecerEnServidor();
    } catch (error) {
      setErrorAlGuardar(error instanceof Error ? error.message : 'No se pudo volver a la plantilla.');
      return;
    }
    setErrorAlGuardar('');
    setDeshacer(() => async () => {
      if (!(await persistir(antes))) return;
      ultimo.current = antes;
      fijar(antes, true);
      setAviso('Tablero propio recuperado.');
      setDeshacer(null);
    });
    setTableroId(null);
    setAviso(`El tablero de ${nombreAlumno} volvió a la plantilla general.`);
  };

  const uso = useMemo(() => usoDeCategorias(editable ? tablerosDelConjunto(editable.conjunto) : []), [editable]);

  const colores = useMemo(() => new Map((categorias ?? []).map((c) => [c.id, c.color])), [categorias]);
  const franja = (celda: CeldaTablero) => franjaDeColor(colores.get(celda.categoriaId) ?? 'aprender');
  const dibujo = (celda: CeldaTablero) => pictogramas?.find((p) => p.id === celda.pictogramaId);

  /** Guarda el audio recién generado en la celda, si ella sigue diciendo lo mismo (la docente pudo cambiarla mientras tanto). */
  const guardarAudio = async (clave: string, tableroId: string, celdaId: string, texto: string, url: string): Promise<boolean> => {
    // Si mientras se generaba se pasó a otro estudiante, el audio no se escribe en el tablero equivocado
    if (claveActual.current !== clave) return false;
    const antes = ultimo.current;
    const celda = antes && tablerosDelConjunto(antes).find((t) => t.id === tableroId)?.celdas.find((c) => c.id === celdaId);
    if (!antes || !celda || textoHablado(celda) !== texto) return true;
    const despues = actualizarCelda(antes, tableroId, celdaId, { audioUrl: url, audioTexto: texto });
    ultimo.current = despues;
    fijar(despues, alumnoId !== undefined ? true : undefined);
    await persistir(despues);
    return true;
  };

  /**
   * Genera con la voz del proyecto el audio de lo que dice una celda. Si no se puede (sin sesión con el servidor, sin
   * internet…), la celda sigue funcionando con la voz del navegador y se le dice a la docente. Devuelve si salió bien.
   */
  const generarAudioDe = async (tableroId: string, celda: CeldaTablero, clave = claveActual.current): Promise<boolean> => {
    const texto = textoHablado(celda);
    setAvisoAudio(`Generando el audio de «${texto}»…`);
    try {
      const audio = await generarAudio(texto);
      if (!(await guardarAudio(clave, tableroId, celda.id, texto, audio.url))) {
        setAvisoAudio(`Cambiaste de estudiante antes de que terminara: el audio de «${texto}» no se guardó. Vuelve a generar los audios que faltan.`);
        return false;
      }
      setAvisoAudio(audio.respaldo ? `Audio de «${texto}» listo, con la voz de respaldo del servidor.` : `Audio de «${texto}» listo.`);
      return true;
    } catch (error) {
      setAvisoAudio(`${error instanceof Error ? error.message : 'No se pudo generar el audio.'} «${texto}» sonará con la voz del navegador.`);
      return false;
    }
  };

  /** Genera el audio de todas las celdas que no lo tienen, una a la vez; se detiene en el primer error para no repetirlo. */
  const generarFaltantes = async () => {
    const conjunto = ultimo.current;
    if (!conjunto || generando) return;
    setGenerando(true);
    const clave = claveActual.current;
    const porGenerar = tablerosDelConjunto(conjunto).flatMap((t) => t.celdas.filter((c) => necesitaAudio(c, dibujo(c))).map((c) => ({ tableroId: t.id, celda: c })));
    let hechas = 0;
    for (const { tableroId, celda } of porGenerar) {
      if (claveActual.current !== clave || !(await generarAudioDe(tableroId, celda, clave))) break;
      hechas += 1;
    }
    if (hechas === porGenerar.length && hechas > 0) setAvisoAudio(`${hechas === 1 ? 'Se generó 1 audio' : `Se generaron ${hechas} audios`}.`);
    setGenerando(false);
  };

  const cambiarCategorias = (nuevas: CategoriaTablero[]) =>
    void guardarCategorias(nuevas, (categorias ?? []).filter((c) => !nuevas.some((n) => n.id === c.id)).map((c) => c.id));

  if (alumnos && !destino) {
    return (
      <p className="rounded-card bg-tinte-azul px-5 py-4 text-sm font-medium text-primary">
        Aún no hay estudiantes en el curso: agrégalos en Estudiantes para editar su tablero de comunicación.
      </p>
    );
  }
  if (errorDeCarga) {
    return (
      <ErrorDeCarga
        mensaje={errorDeCarga}
        onReintentar={() => {
          reintentar();
          if (delServidor.error) void delServidor.refetch();
        }}
      />
    );
  }
  if (delServidor.error) {
    return <ErrorDeCarga mensaje={delServidor.error.message || 'No se pudieron cargar los pictogramas.'} onReintentar={() => void delServidor.refetch()} />;
  }
  if (!destino || cargando || !editable || !categorias || !pictogramas) return <Cargando>Cargando el tablero…</Cargando>;

  const { conjunto, copiaPropia } = editable;
  const actual = (tableroId ? conjunto.carpetas.find((t) => t.id === tableroId) : undefined) ?? conjunto.principal;
  const enPrincipal = actual.id === conjunto.principal.id;
  const nucleo = conjunto.principal.celdas.filter((c) => c.tipo === 'palabra' && c.esNucleo);
  const carpetas = conjunto.principal.celdas.filter((c) => c.tipo === 'carpeta');
  const grilla = enPrincipal ? conjunto.principal.celdas.filter((c) => c.tipo === 'palabra' && !c.esNucleo) : actual.celdas;
  const carpetaAbierta = carpetas.find((c) => c.destinoTableroId === actual.id);
  const idEnEdicion = dialogo?.tipo === 'editar' ? dialogo.celdaId : undefined;
  const celdaEnEdicion = idEnEdicion ? [...conjunto.principal.celdas, ...conjunto.carpetas.flatMap((t) => t.celdas)].find((c) => c.id === idEnEdicion) : undefined;

  const faltanAudios = tablerosDelConjunto(conjunto).reduce((suma, t) => suma + t.celdas.filter((c) => necesitaAudio(c, dibujo(c))).length, 0);

  const mover = (tablero: string, lista: CeldaTablero[], celda: CeldaTablero, paso: -1 | 1) =>
    aplicar(`«${celda.textoMostrado}» ${paso < 0 ? 'se movió antes' : 'se movió después'}`, (c) =>
      moverRelativo(c, tablero, celda.id, lista.map((x) => x.id), paso),
    );

  /** Soltar una celda sobre otra: si es una palabra sobre una carpeta, entra a ella; si no, toma su lugar. */
  const soltar = (objetivo: CeldaTablero, tableroDelObjetivo: string) => {
    const origen = arrastre.current;
    arrastre.current = null;
    if (!origen || origen.celdaId === objetivo.id) return;
    const arrastrada = [...conjunto.principal.celdas, ...conjunto.carpetas.flatMap((t) => t.celdas)].find((c) => c.id === origen.celdaId);
    if (!arrastrada) return;
    if (objetivo.tipo === 'carpeta' && arrastrada.tipo === 'palabra' && objetivo.destinoTableroId && origen.tableroId !== objetivo.destinoTableroId) {
      void aplicar(`«${arrastrada.textoMostrado}» pasó a la carpeta «${objetivo.textoMostrado}»`, (c) => pasarCelda(c, origen.tableroId, arrastrada.id, objetivo.destinoTableroId as string));
      return;
    }
    if (origen.tableroId !== tableroDelObjetivo) return;
    const lugar = (tableroDelObjetivo === conjunto.principal.id ? conjunto.principal : conjunto.carpetas.find((t) => t.id === tableroDelObjetivo))?.celdas.findIndex((c) => c.id === objetivo.id) ?? -1;
    if (lugar >= 0) void aplicar(`«${arrastrada.textoMostrado}» cambió de lugar`, (c) => moverCelda(c, tableroDelObjetivo, arrastrada.id, lugar));
  };

  const guardarDialogo = (datos: DatosDeCelda) => {
    if (!dialogo) return;
    setDialogo(null);
    if (dialogo.tipo === 'carpeta-nueva') {
      void aplicar(`Carpeta «${datos.textoMostrado}» agregada`, (c) => agregarCarpeta(c, { nombre: datos.textoMostrado, categoriaId: datos.categoriaId, pictogramaId: datos.pictogramaId })).then(() => {
        const nueva = ultimo.current?.principal.celdas.at(-1);
        if (nueva && necesitaAudio(nueva, dibujo(nueva))) void generarAudioDe(ultimo.current?.principal.id ?? '', nueva);
      });
    } else if (dialogo.tipo === 'palabra-nueva') {
      const { tableroId: enTablero } = dialogo;
      const celda = nuevaCeldaPalabra({ pictogramaId: datos.pictogramaId as string, textoMostrado: datos.textoMostrado, textoHablado: datos.textoHablado, categoriaId: datos.categoriaId, esNucleo: datos.esNucleo });
      void aplicar(`«${datos.textoMostrado}» agregada`, (c) => agregarCelda(c, enTablero, celda)).then(() => {
        if (necesitaAudio(celda, pictogramas?.find((p) => p.id === celda.pictogramaId))) void generarAudioDe(enTablero, celda);
      });
    } else if (dialogo.tipo === 'editar') {
      const { tableroId: enTablero, celdaId } = dialogo;
      const { esNucleo, ...resto } = datos;
      void aplicar(`«${datos.textoMostrado}» guardada`, (c) => actualizarCelda(c, enTablero, celdaId, { ...resto, esNucleo: esNucleo || undefined })).then(() => {
        const editada = ultimo.current && tablerosDelConjunto(ultimo.current).find((t) => t.id === enTablero)?.celdas.find((c) => c.id === celdaId);
        if (editada && necesitaAudio(editada, dibujo(editada))) void generarAudioDe(enTablero, editada);
      });
    }
  };

  const quitar = (tablero: string, celda: CeldaTablero) =>
    aplicar(`${celda.tipo === 'carpeta' ? 'Carpeta' : 'Palabra'} «${celda.textoMostrado}» quitada`, (c) => quitarCelda(c, tablero, celda.id));

  const lista = (celdas: CeldaTablero[], tablero: string, orientacion: 'horizontal' | 'vertical') =>
    celdas.map((celda, i) => (
      <CeldaEditable
        key={celda.id}
        celda={celda}
        pic={dibujo(celda)}
        franja={franja(celda)}
        esPrimera={i === 0}
        esUltima={i === celdas.length - 1}
        orientacion={orientacion}
        seleccionada={celda.tipo === 'carpeta' && celda.destinoTableroId === actual.id}
        alAbrir={() => setTableroId(celda.destinoTableroId === actual.id ? null : (celda.destinoTableroId ?? null))}
        alEditar={() => setDialogo({ tipo: 'editar', tableroId: tablero, celdaId: celda.id })}
        alQuitar={() => void quitar(tablero, celda)}
        alMover={(paso) => void mover(tablero, celdas, celda, paso)}
        alEmpezarArrastre={() => {
          arrastre.current = { tableroId: tablero, celdaId: celda.id };
        }}
        alSoltarAqui={() => soltar(celda, tablero)}
      />
    ));

  return (
    <div className="flex flex-col gap-5">
      <EncabezadoPagina
        etiqueta="Panel docente"
        titulo="Tablero de comunicaciones"
        descripcion="Cambia lo que el niño ve al hablar: agrega palabras con su dibujo, ordénalas y agrúpalas en carpetas. Cada cambio se guarda solo."
        acciones={
          <Button variant="secondary" onClick={abrirTablero}>
            <Play className="w-4 h-4" aria-hidden /> Probar el tablero
          </Button>
        }
      />

      <BarraDeTableros
        destino={destino}
        puedeEditarPlantilla={esAdmin}
        alumnos={alumnos ?? []}
        nombreAlumno={nombreAlumno}
        copiaPropia={copiaPropia}
        hayDeshacer={Boolean(deshacer)}
        alCambiarDestino={cambiarDestino}
        alRestablecerNino={() => setConfirmandoRestablecer(true)}
        alCategorias={() => setDialogo({ tipo: 'categorias' })}
        alDeshacer={() => void deshacer?.()}
        faltanAudios={faltanAudios}
        generandoAudios={generando}
        alGenerarAudios={() => void generarFaltantes()}
      />

      <p role="status" aria-live="polite" className={`text-sm ${aviso ? 'text-secondary' : 'sr-only'}`}>
        {aviso}
      </p>

      <p role="status" aria-live="polite" className={`text-sm ${avisoAudio ? 'text-secondary' : 'sr-only'}`}>
        {avisoAudio}
      </p>

      {errorAlGuardar && <ErrorDeCarga mensaje={errorAlGuardar} />}

      <Hoja aria-label="Vista del tablero" className="flex flex-col gap-4">
        <section aria-label="Palabras siempre a la vista">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-secondary mb-2">Siempre a la vista (fila de arriba)</h2>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-3">
            {lista(nucleo, conjunto.principal.id, 'horizontal')}
            <li>
              <button type="button" onClick={() => setDialogo({ tipo: 'palabra-nueva', tableroId: conjunto.principal.id, nucleo: true })} className={`${BOTON_AGREGAR} w-full h-full`}>
                <Plus className="w-4 h-4" aria-hidden /> Agregar palabra siempre a la vista
              </button>
            </li>
          </ul>
        </section>

        <div className="flex flex-col lg:flex-row gap-5 border-t border-borderCustom pt-4">
          <section aria-label={enPrincipal ? 'Tablero principal' : `Carpeta ${actual.nombre}`} className="flex-1 min-w-0">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-secondary mb-2">{enPrincipal ? 'Tablero principal' : `Carpeta «${carpetaAbierta?.textoMostrado ?? actual.nombre}»`}</h2>
            {!enPrincipal && (
              <Button variant="ghost" size="sm" onClick={() => setTableroId(null)} className="mb-2">
                Volver al tablero principal
              </Button>
            )}
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-3">
              {lista(grilla, actual.id, 'horizontal')}
              <li>
                <button type="button" onClick={() => setDialogo({ tipo: 'palabra-nueva', tableroId: actual.id, nucleo: false })} className={`${BOTON_AGREGAR} w-full h-full min-h-40`}>
                  <Plus className="w-4 h-4" aria-hidden /> Agregar palabra
                </button>
              </li>
            </ul>
            {grilla.length === 0 && <p className="mt-3 text-sm text-secondary">Aún no hay palabras aquí.</p>}
          </section>

          <nav aria-label="Carpetas" className="lg:w-56 shrink-0 lg:border-l lg:border-borderCustom lg:pl-5">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-secondary mb-2">Carpetas</h2>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] lg:grid-cols-1 gap-3">
              {lista(carpetas, conjunto.principal.id, 'vertical')}
              <li>
                <button type="button" onClick={() => setDialogo({ tipo: 'carpeta-nueva' })} className={`${BOTON_AGREGAR} w-full`}>
                  <FolderPlus className="w-4 h-4" aria-hidden /> Agregar carpeta
                </button>
              </li>
            </ul>
          </nav>
        </div>
      </Hoja>

      <Creditos className="text-xs text-secondary" />

      <Modal isOpen={confirmandoRestablecer} onClose={() => setConfirmandoRestablecer(false)} title="Volver a la plantilla" size="sm">
        <p className="text-sm text-primary">
          El tablero propio de {nombreAlumno || 'este estudiante'} se reemplaza por la plantilla general. Podrás recuperarlo con «Deshacer» mientras no hagas otro cambio.
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-3">
          <Button variant="ghost" data-autofoco onClick={() => setConfirmandoRestablecer(false)}>
            Cancelar
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              setConfirmandoRestablecer(false);
              void restablecer();
            }}
          >
            Volver a la plantilla
          </Button>
        </div>
      </Modal>

      {dialogo?.tipo === 'categorias' && <DialogoCategorias categorias={categorias} uso={uso} alCambiar={cambiarCategorias} alCerrar={() => setDialogo(null)} />}

      {dialogo && (dialogo.tipo === 'palabra-nueva' || dialogo.tipo === 'carpeta-nueva' || dialogo.tipo === 'editar') && (
        <DialogoCelda
          key={dialogo.tipo === 'editar' ? dialogo.celdaId : dialogo.tipo}
          tipo={dialogo.tipo === 'carpeta-nueva' || celdaEnEdicion?.tipo === 'carpeta' ? 'carpeta' : 'palabra'}
          celda={celdaEnEdicion}
          categorias={categorias}
          pictogramas={pictogramas}
          puedeSerNucleo={dialogo.tipo === 'palabra-nueva' ? dialogo.tableroId === conjunto.principal.id : dialogo.tipo === 'editar' && dialogo.tableroId === conjunto.principal.id}
          inicial={dialogo.tipo === 'palabra-nueva' ? { esNucleo: dialogo.nucleo } : undefined}
          alGuardar={guardarDialogo}
          alCerrar={() => setDialogo(null)}
        />
      )}
    </div>
  );
};
