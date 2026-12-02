import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Loader2 } from 'lucide-react';
import { aPictograma, mensajeDeError, useCrearPictograma, usePictogramasDelServidor } from '@/api/docenteServidor';
import { searchArasaacPictograms, type ArasaacOpcion } from '@/features/tablero/arasaac';
import { motivoDeRechazo, reducirImagen } from '@/features/tablero/imagenes';
import { Creditos } from '@/shared/components/Creditos';
import type { Pictograma } from '@/types';

const sinTildes = (texto: string) => texto.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const MAXIMO_DEL_CATALOGO = 12;
/** El servidor acepta fotos de hasta 300 KB; en base64 son unos 400 000 caracteres. */
const MAXIMO_DE_LA_FOTO = 400_000;

interface Props {
  /** La palabra que escribió la docente: con ella se busca el dibujo. */
  consulta: string;
  elegido?: Pictograma;
  alElegir: (pictograma: Pictograma) => void;
}

const Opcion: React.FC<{ url: string; etiqueta: string; elegida: boolean; alElegir: () => void; deshabilitada?: boolean }> = ({ url, etiqueta, elegida, alElegir, deshabilitada }) => (
  <li>
    <button
      type="button"
      onClick={alElegir}
      disabled={deshabilitada}
      aria-label={etiqueta}
      aria-pressed={elegida}
      className={`w-full aspect-square rounded-control border-4 bg-surface p-1 cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${elegida ? 'border-brand ring-4 ring-accent/60' : 'border-borderCustom hover:border-brand'}`}
    >
      <img src={url} alt="" className="w-full h-full object-contain" />
    </button>
  </li>
);

/**
 * Elige el dibujo de una palabra: a medida que se escribe, muestra los del catálogo del servidor y los que encuentra
 * en ARASAAC. Un dibujo de ARASAAC o una foto se guardan en el servidor como pictograma al elegirlos
 * (con su descripción para quien no la ve).
 */
export const SelectorPictograma: React.FC<Props> = ({ consulta, elegido, alElegir }) => {
  const delServidor = usePictogramasDelServidor();
  const catalogo = useMemo(() => delServidor.data?.map(aPictograma), [delServidor.data]);
  const crearPictograma = useCrearPictograma();
  /** Lo último que devolvió ARASAAC y para qué palabra: si no coincide con la actual, todavía se está buscando. */
  const [respuesta, setRespuesta] = useState<{ para: string; opciones: ArasaacOpcion[] } | null>(null);
  const buscada = sinTildes(consulta);
  const buscaEnArasaac = buscada.length >= 2;
  const arasaac = respuesta?.para === buscada ? respuesta.opciones : [];
  const estado: 'quieto' | 'buscando' | 'listo' | 'sinResultados' = !buscaEnArasaac ? 'quieto' : respuesta?.para !== buscada ? 'buscando' : arasaac.length > 0 ? 'listo' : 'sinResultados';

  useEffect(() => {
    if (!buscaEnArasaac) return;
    let vigente = true;
    // Se espera un momento a que la docente termine de escribir, para no pedir una búsqueda por cada letra
    const espera = setTimeout(async () => {
      const opciones = await searchArasaacPictograms(buscada);
      if (vigente) setRespuesta({ para: buscada, opciones });
    }, 400);
    return () => {
      vigente = false;
      clearTimeout(espera);
    };
  }, [buscada, buscaEnArasaac]);

  const delCatalogo = buscada
    ? (catalogo ?? []).filter((p) => sinTildes(p.palabra).includes(buscada)).slice(0, MAXIMO_DEL_CATALOGO)
    : [];

  /** Aviso sobre lo último que se hizo (guardar un dibujo, subir una foto). */
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);
  /** Cómo se describe la foto a quien no la ve (el servidor lo exige). */
  const [descripcion, setDescripcion] = useState('');
  const entradaDeFoto = useRef<HTMLInputElement>(null);
  /** Guarda un dibujo o una foto a la vez: un segundo clic antes de terminar no crea otro pictograma. */
  const guardando = useRef(false);
  const misFotos = (catalogo ?? []).filter((p) => p.esFotoReal).slice(0, MAXIMO_DEL_CATALOGO);

  /** Un dibujo de ARASAAC se guarda en el servidor como pictograma de la app, con su descripción. */
  const elegirDeArasaac = async (opcion: ArasaacOpcion) => {
    const yaGuardado = (catalogo ?? []).find((p) => p.id === `arasaac-${opcion.id}`);
    if (yaGuardado) {
      alElegir(yaGuardado);
      return;
    }
    if (guardando.current) return;
    guardando.current = true;
    const palabra = consulta.trim();
    setOcupado(true);
    setAviso('Guardando el dibujo…');
    try {
      const creado = await crearPictograma.mutateAsync({
        palabra,
        categoria: 'basicas',
        imagen: opcion.url,
        alt_text: `Pictograma de «${palabra}»`,
        origen: 'arasaac',
        arasaac_id: opcion.id,
      });
      setAviso('Dibujo guardado.');
      alElegir(aPictograma(creado));
    } catch (error) {
      setAviso(mensajeDeError(error, 'No se pudo guardar el dibujo.'));
    } finally {
      guardando.current = false;
      setOcupado(false);
    }
  };

  /** Una foto propia se reduce (y pierde sus metadatos) antes de guardarse como pictograma en el servidor. */
  const subirFoto = async (archivo: File | undefined) => {
    if (!archivo) return;
    const rechazo = motivoDeRechazo(archivo);
    if (rechazo) {
      setAviso(rechazo);
      return;
    }
    if (guardando.current) return;
    guardando.current = true;
    setOcupado(true);
    setAviso('Preparando la foto…');
    try {
      const imagen = await reducirImagen(archivo);
      if (imagen.length > MAXIMO_DE_LA_FOTO) {
        setAviso('La foto sigue siendo muy pesada (máximo 300 KB). Prueba con otra.');
        return;
      }
      const creado = await crearPictograma.mutateAsync({ palabra: consulta.trim(), categoria: 'propias', imagen, alt_text: descripcion.trim(), origen: 'foto' });
      setAviso('Foto guardada.');
      // La descripción era de esta foto: la siguiente necesita la suya
      setDescripcion('');
      alElegir(aPictograma(creado));
    } catch (error) {
      setAviso(error instanceof Error && error.message ? error.message : 'No se pudo usar esa foto. Prueba con otra.');
    } finally {
      guardando.current = false;
      setOcupado(false);
      if (entradaDeFoto.current) entradaDeFoto.current.value = '';
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3 min-h-16">
        <span className="w-16 h-16 shrink-0 rounded-control border-2 border-borderStrong bg-app flex items-center justify-center overflow-hidden">
          {elegido ? <img src={elegido.imagenUrl} alt="" className="w-full h-full object-contain" /> : <span className="text-xs text-secondary px-1 text-center">Sin dibujo</span>}
        </span>
        <p className="text-sm text-secondary" role="status">
          {elegido ? `Dibujo elegido para «${elegido.palabra}».` : 'Escribe la palabra y elige un dibujo de la lista.'}
        </p>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="descripcion-foto" className="text-sm font-semibold text-primary">
          Descripción de la foto (obligatoria)
        </label>
        <input
          id="descripcion-foto"
          value={descripcion}
          onChange={(e) => setDescripcion(e.target.value)}
          maxLength={120}
          placeholder="Ej.: Vaso azul con agua"
          className="w-full min-h-11 rounded-control border border-borderStrong bg-surface px-3 text-sm text-primary"
        />
        <p className="text-xs text-secondary">Sirve para quien no ve la foto: se lee en voz alta con un lector de pantalla.</p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <input ref={entradaDeFoto} type="file" accept="image/*" aria-label="Elegir una foto de este equipo" tabIndex={-1} className="sr-only" onChange={(e) => void subirFoto(e.target.files?.[0])} />
        <button
          type="button"
          onClick={() => entradaDeFoto.current?.click()}
          disabled={ocupado || !consulta.trim() || !descripcion.trim()}
          className="min-h-11 inline-flex items-center gap-2 rounded-control border border-borderStrong bg-surface px-3 text-sm font-bold text-primary cursor-pointer hover:border-brand disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Camera className="w-4 h-4" aria-hidden /> Subir una foto
        </button>
        <p className="text-xs text-secondary grow min-w-48">
          {!consulta.trim()
            ? 'Escribe primero la palabra para poder subir su foto.'
            : !descripcion.trim()
              ? 'Escribe la descripción de la foto para poder subirla. No subas fotos de niños.'
              : 'Sirve una foto de un objeto o lugar del liceo. No subas fotos de niños.'}
        </p>
      </div>
      <p role="status" aria-live="polite" className={aviso ? 'text-sm text-primary' : 'sr-only'}>
        {aviso}
      </p>

      {misFotos.length > 0 && (
        <section aria-label="Mis fotos">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-secondary mb-1">Mis fotos</h4>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-2">
            {misFotos.map((p) => (
              <Opcion key={p.id} url={p.imagenUrl} etiqueta={`Usar mi foto de «${p.palabra}»`} elegida={elegido?.id === p.id} alElegir={() => alElegir(p)} />
            ))}
          </ul>
        </section>
      )}

      {delCatalogo.length > 0 && (
        <section aria-label="Dibujos de la app">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-secondary mb-1">De la app</h4>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-2">
            {delCatalogo.map((p) => (
              <Opcion key={p.id} url={p.imagenUrl} etiqueta={`Usar el dibujo de «${p.palabra}»`} elegida={elegido?.id === p.id} alElegir={() => alElegir(p)} />
            ))}
          </ul>
        </section>
      )}

      {buscada.length >= 2 && (
        <section aria-label="Dibujos de ARASAAC" aria-busy={estado === 'buscando'}>
          <h4 className="text-xs font-semibold uppercase tracking-wide text-secondary mb-1">De ARASAAC</h4>
          {estado === 'buscando' && (
            <p className="flex items-center gap-2 text-sm text-secondary">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Buscando…
            </p>
          )}
          {estado === 'sinResultados' && <p className="text-sm text-secondary">No encontré dibujos en ARASAAC. Prueba con otra palabra o revisa la conexión a internet.</p>}
          {estado === 'listo' && (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-2">
              {arasaac.map((o, i) => (
                <Opcion key={o.id} url={o.url} etiqueta={`Usar la opción ${i + 1} de ARASAAC para «${consulta.trim()}»`} elegida={elegido?.id === `arasaac-${o.id}`} alElegir={() => void elegirDeArasaac(o)} deshabilitada={ocupado} />
              ))}
            </ul>
          )}
          <Creditos className="mt-2 text-xs text-secondary" />
        </section>
      )}
    </div>
  );
};
