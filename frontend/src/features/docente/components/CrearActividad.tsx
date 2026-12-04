import React, { useRef, useState } from 'react';
import { Plus, Search, Wand2 } from 'lucide-react';
import { enviarCuento, guardarCuento, useNiveles } from '@/api';
import { ErrorDeServidor } from '@/api/servidor';
import { SelectorDeTemas } from '@/features/docente/components/SelectorDeTemas';
import { Hoja } from '@/features/docente/components/Hoja';
import { resolverImagenes } from '@/features/docente/components/resolverImagenes';
import { PalabraConDibujo } from '@/features/docente/components/PalabraConDibujo';
import { Button } from '@/shared/ui';
import type { Cuento } from '@/types';

const MIN_CON_IMAGEN = 3;
const MAXIMO_PALABRAS = 8;
const CAMPO = 'w-full min-h-12 rounded-control border border-borderStrong bg-surface px-3 text-sm text-primary';

/** Palabras sueltas del texto (una por línea o separadas por coma), sin repetir. */
const palabrasDe = (texto: string) =>
  [...new Set(texto.split(/[\n,;]+/).map((p) => p.trim().replace(/[.!?¡¿]/g, '')).filter(Boolean))].slice(0, MAXIMO_PALABRAS);

interface Props {
  alCrear: (cuentoId: string) => void;
  /** Una actividad propia que sigue en borrador en el servidor: el formulario se abre precargado y al guardar la actualiza. */
  cuento?: Cuento;
  alCerrar?: () => void;
}

type Dibujos = Record<string, string | undefined>;

const dibujosDe = (c?: Cuento): Dibujos => Object.fromEntries((c?.paginas ?? []).map((p) => [p.textoCompleto, p.palabras[0]?.pictogramaUrl]));

/**
 * Crear (o editar) una actividad propia: la docente escribe palabras, la app busca sus dibujos y de ahí salen solos los
 * juegos (escuchar, leer, sonido inicial, memoria). Cada dibujo se puede cambiar, quitar o reemplazar por una foto.
 * Se guarda en el servidor como borrador y pasa por la misma revisión que un cuento: los niños la ven solo ya aprobada.
 */
export const CrearActividad: React.FC<Props> = ({ alCrear, cuento, alCerrar }) => {
  const niveles = useNiveles();
  const edita = !!cuento?.id;
  const [abierto, setAbierto] = useState(edita);
  const [titulo, setTitulo] = useState(cuento?.titulo ?? '');
  const [texto, setTexto] = useState(cuento ? cuento.paginas.map((p) => p.textoCompleto).join('\n') : '');
  const [nivel, setNivel] = useState(cuento?.nivelId ?? 'nivel-c');
  /** Dibujo de cada palabra ya buscada; se conserva al cambiar el texto para no volver a buscar todo. */
  const [dibujos, setDibujos] = useState<Dibujos | null>(cuento ? dibujosDe(cuento) : null);
  const [buscando, setBuscando] = useState(false);
  const [temaIds, setTemaIds] = useState<string[]>((cuento?.temas ?? []).map((t) => t.id));
  // Qué botón está guardando (null = ninguno). El ref bloquea el doble clic antes de que React deshabilite los botones.
  const [guardando, setGuardando] = useState<'borrador' | 'en_revision' | null>(null);
  const guardandoRef = useRef(false);
  // Id en el servidor: si el envío falla tras guardar, el reintento edita la misma actividad en vez de crear otra.
  const idEnServidor = useRef<string | null>(cuento?.origen === 'servidor' ? (cuento.id ?? null) : null);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');

  const palabras = palabrasDe(texto);
  const pendientes = dibujos ? palabras.filter((p) => !(p in dibujos)) : palabras;
  const buscadas = dibujos ? palabras.filter((p) => p in dibujos) : [];
  const conImagen = buscadas.filter((p) => dibujos?.[p]);
  const sinImagen = buscadas.filter((p) => !dibujos?.[p]);
  const motivoSinGuardar =
    pendientes.length > 0
      ? `Toca «Buscar dibujos» para ${pendientes.length === 1 ? 'la palabra nueva' : 'las palabras nuevas'}.`
      : conImagen.length < MIN_CON_IMAGEN
        ? `Hacen falta al menos ${MIN_CON_IMAGEN} palabras con dibujo (ahora hay ${conImagen.length}). Toca una palabra para buscar o subir su dibujo.`
        : '';

  const buscar = async () => {
    setError('');
    if (palabras.length < MIN_CON_IMAGEN) return setError(`Escribe al menos ${MIN_CON_IMAGEN} palabras.`);
    setBuscando(true);
    try {
      const nuevas = await resolverImagenes(pendientes);
      setDibujos((previos) => ({ ...(previos ?? {}), ...Object.fromEntries(nuevas) }));
    } finally {
      setBuscando(false);
    }
  };

  const cambiarDibujo = (palabra: string, url: string | undefined) => setDibujos((d) => ({ ...(d ?? {}), [palabra]: url }));

  const limpiar = () => {
    setTitulo('');
    setTexto('');
    setTemaIds([]);
    setDibujos(null);
    setAbierto(false);
    alCerrar?.();
  };

  const guardar = async (destino: 'borrador' | 'en_revision') => {
    if (guardandoRef.current) return;
    setError('');
    if (!titulo.trim()) return setError('Ponle un nombre a la actividad.');
    if (motivoSinGuardar) return setError(motivoSinGuardar);
    let id: string;
    guardandoRef.current = true;
    setGuardando(destino);
    try {
      const paginas = conImagen.map((p, i) => ({
        numeroPagina: i + 1,
        textoCompleto: p,
        palabras: [{ texto: p, pictogramaUrl: dibujos?.[p] }],
      }));
      const portadaUrl = dibujos?.[conImagen[0]];
      const guardada = await guardarCuento(
        { nivelId: nivel, titulo: titulo.trim(), descripcion: 'Actividad creada por la docente', paginas, portadaUrl, tipo: 'actividad', temaIds },
        idEnServidor.current ?? undefined,
      );
      if (!guardada.id) throw new Error('El servidor no devolvió la actividad.');
      id = guardada.id;
      idEnServidor.current = id;
      if (destino === 'en_revision') await enviarCuento(id);
      setAviso(
        destino === 'en_revision'
          ? `«${titulo.trim()}» se envió a revisión. Cuando otra docente la apruebe podrás asignarla como tarea.`
          : `«${titulo.trim()}» se guardó como borrador. Envíala a revisión cuando esté lista: solo una actividad aprobada se puede asignar.`,
      );
    } catch (e) {
      setError(
        e instanceof ErrorDeServidor
          ? `${e.message} Tu actividad sigue aquí: intenta de nuevo.`
          : 'No se pudo guardar la actividad. Tu actividad sigue aquí: intenta de nuevo.',
      );
      return;
    } finally {
      guardandoRef.current = false;
      setGuardando(null);
    }
    setTimeout(() => setAviso(''), 6000);
    idEnServidor.current = null;
    limpiar();
    alCrear(id);
  };

  return (
    <Hoja aria-label={edita ? 'Editar actividad propia' : 'Crear actividad propia'}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold text-primary inline-flex items-center gap-2">
            <Wand2 className="w-5 h-5 text-brand" aria-hidden /> {edita ? 'Editar actividad propia' : 'Crear actividad propia'}
          </h2>
          <p className="text-xs text-secondary">Escribe palabras y se arman solos los juegos con sus dibujos.</p>
        </div>
        {!abierto && (
          <Button variant="secondary" size="md" onClick={() => setAbierto(true)}>
            <Plus className="w-5 h-5" aria-hidden /> Nueva actividad
          </Button>
        )}
      </div>
      {aviso && (
        <p role="status" className="mt-2 text-sm font-semibold text-statusOk">
          ✓ {aviso}
        </p>
      )}

      {abierto && (
        <div className="mt-3 flex flex-col gap-4">
          {error && <p className="rounded-control border border-statusDanger bg-statusDanger-bg px-3 py-2 text-sm font-semibold text-statusDanger">{error}</p>}
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,14rem)]">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="act-titulo" className="text-sm font-semibold text-primary">Nombre de la actividad</label>
              <input id="act-titulo" value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ej.: Animales de la granja" className={CAMPO} />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="act-nivel" className="text-sm font-semibold text-primary">Nivel</label>
              <select id="act-nivel" value={nivel} onChange={(e) => setNivel(e.target.value)} className={CAMPO}>
                {(niveles ?? []).map((n) => (
                  <option key={n.id} value={n.id}>Nivel {n.codigo} · {n.nombre}</option>
                ))}
              </select>
            </div>
          </div>

          <SelectorDeTemas value={temaIds} onChange={setTemaIds} conocidos={cuento?.temas} idBase="act-tema" disabled={guardando !== null} />

          <div className="flex flex-col gap-1.5">
            <label htmlFor="act-palabras" className="text-sm font-semibold text-primary">Palabras (de {MIN_CON_IMAGEN} a {MAXIMO_PALABRAS}, una por línea o separadas por coma)</label>
            <textarea
              id="act-palabras"
              value={texto}
              onChange={(e) => {
                setTexto(e.target.value);
              }}
              rows={3}
              placeholder={'vaca\ngallina\ncaballo'}
              className="w-full rounded-control border border-borderStrong bg-surface p-3 text-sm text-primary resize-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" size="md" onClick={buscar} loading={buscando}>
              <Search className="w-5 h-5" aria-hidden /> Buscar dibujos
            </Button>
            <span className="text-xs text-secondary">Usa los dibujos del proyecto y, con internet, busca en ARASAAC.</span>
          </div>

          {dibujos && buscadas.length > 0 && (
            <div>
              <ul className="flex flex-wrap gap-3" aria-label="Vista previa">
                {buscadas.map((p) => (
                  <PalabraConDibujo key={p} palabra={p} url={dibujos[p]} alCambiar={(url) => cambiarDibujo(p, url)} />
                ))}
              </ul>
              {sinImagen.length > 0 && (
                <p className="mt-2 text-xs text-statusWarn font-semibold">
                  {sinImagen.length === 1 ? '1 palabra quedará fuera' : `${sinImagen.length} palabras quedarán fuera`} porque no tienen dibujo: {sinImagen.join(', ')}. Toca la palabra para buscar o subir uno.
                </p>
              )}
              <p className="mt-2 text-xs text-secondary">
                Con estas {conImagen.length} palabras se arman juegos de escuchar y elegir, leer, sonido inicial y memoria. Antes de que los niños la vean, otra docente la revisa.
              </p>
            </div>
          )}

          {motivoSinGuardar && (
            <p id="act-motivo" className="text-xs text-secondary text-right">{motivoSinGuardar}</p>
          )}
          <div className="flex flex-wrap justify-end gap-3">
            <Button variant="ghost" size="md" onClick={limpiar}>Cancelar</Button>
            <Button
              variant="secondary"
              size="md"
              onClick={() => void guardar('borrador')}
              disabled={!!motivoSinGuardar || guardando !== null}
              loading={guardando === 'borrador'}
              aria-describedby={motivoSinGuardar ? 'act-motivo' : undefined}
            >
              Guardar borrador
            </Button>
            <Button
              size="md"
              onClick={() => void guardar('en_revision')}
              disabled={!!motivoSinGuardar || guardando !== null}
              loading={guardando === 'en_revision'}
              aria-describedby={motivoSinGuardar ? 'act-motivo' : undefined}
            >
              Enviar a revisión
            </Button>
          </div>
        </div>
      )}
    </Hoja>
  );
};
