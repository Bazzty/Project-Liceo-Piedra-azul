import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CloudUpload, Pencil, Plus, Trash2 } from 'lucide-react';
import { actualizarCuento, aprobar, borrarCuento, devolver, eliminarCuento, reabrirEdicion, useCuentos, useNiveles } from '@/api';
import { ErrorDeServidor } from '@/api/servidor';
import { esCuentoLocal, esCuentoPorSubir, subirCuentoLocal, tipoDe } from '@/api/cuentosServidor';
import { useAuthStore } from '@/shared/store/useAuthStore';
import { CuentoForm } from '@/features/docente/components/CuentoForm';
import { BuscadorDeCuentos } from '@/features/docente/components/BuscadorDeCuentos';
import { EstadoCuento } from '@/features/docente/components/EstadoCuento';
import { filtrarCuentos, hayFiltro, SIN_FILTRO, temasDe, type FiltroDeCuentos } from '@/features/docente/components/filtrarCuentos';
import { EncabezadoPagina, Hoja } from '@/features/docente/components/Hoja';
import { NivelesPanel } from '@/features/docente/components/NivelesPanel';
import { PictoImg } from '@/features/docente/components/widgets';
import { formatearFecha } from '@/features/docente/components/format';
import { Button, confirmar } from '@/shared/ui';
import type { Cuento } from '@/types';

type Filtro = 'todos' | Cuento['estado'];

const FILTROS: { id: Filtro; etiqueta: string }[] = [
  { id: 'todos', etiqueta: 'Todos' },
  { id: 'borrador', etiqueta: 'Borrador' },
  { id: 'en_revision', etiqueta: 'En revisión' },
  { id: 'publicado', etiqueta: 'Validado' },
];

const PRIORIDAD: Record<Cuento['estado'], number> = { en_revision: 0, borrador: 1, publicado: 2 };

const LISTA_REVISION = [
  'Los pictogramas corresponden al texto',
  'Escuché el audio y se entiende bien',
  'Lenguaje simple y apropiado para el nivel',
];

const DEVOLUCION_POR_DEFECTO = 'Revisar y volver a enviar.';

/** Un cuento enviado a revisión: la revisora lo aprueba o lo devuelve con un comentario. */
export const TarjetaRevision: React.FC<{
  cuento: Cuento;
  puedeRevisar: boolean;
  /** La usuaria es la autora del cuento: nadie revisa su propio cuento. */
  esAutora?: boolean;
  abierta: boolean;
  onAbrir: () => void;
}> = ({ cuento, puedeRevisar, esAutora = false, abierta, onAbrir }) => {
  const [marcas, setMarcas] = useState<boolean[]>(LISTA_REVISION.map(() => false));
  const [comentario, setComentario] = useState('');
  // Qué botón está guardando (null = ninguno) y el error si no se pudo
  const [resolviendo, setResolviendo] = useState<'aprobar' | 'devolver' | null>(null);
  const [error, setError] = useState('');
  const listaCompleta = marcas.every(Boolean);

  if (!abierta) {
    return (
      <article className="flex items-center justify-between gap-3 rounded-control border border-borderCustom px-4 py-3">
        <div className="min-w-0">
          <p className="font-display text-lg font-semibold text-primary truncate">{cuento.titulo}</p>
          <p className="text-xs text-secondary">{cuento.paginas.length} {cuento.paginas.length === 1 ? 'página' : 'páginas'}{cuento.autor ? ` · de ${cuento.autor.nombre}` : ''} · enviado {formatearFecha(cuento.fechaCambio ?? cuento.fechaCreacion)}</p>
        </div>
        <Button variant="secondary" size="sm" onClick={onAbrir}>
          Abrir
        </Button>
      </article>
    );
  }

  const resolver = async (aprobando: boolean) => {
    if (!cuento.id || resolviendo || (aprobando && !listaCompleta)) return;
    setError('');
    setResolviendo(aprobando ? 'aprobar' : 'devolver');
    try {
      if (cuento.origen === 'servidor') {
        // El servidor decide si la usuaria puede revisar este cuento (nunca la autora)
        if (aprobando) await aprobar(cuento.id);
        else await devolver(cuento.id, comentario.trim() || DEVOLUCION_POR_DEFECTO);
      } else {
        await actualizarCuento(cuento.id, {
          estado: aprobando ? 'publicado' : 'borrador',
          comentarioRevision: aprobando ? undefined : comentario.trim() || DEVOLUCION_POR_DEFECTO,
          fechaCambio: new Date().toISOString(),
        });
      }
    } catch (e) {
      setError(e instanceof ErrorDeServidor ? e.message : `No se pudo ${aprobando ? 'aprobar' : 'devolver'} el cuento. Intenta de nuevo.`);
      setResolviendo(null);
    }
  };

  return (
    <article className="flex flex-col gap-3 rounded-control border-2 border-brand px-4 py-4">
      <div>
        <p className="font-display text-xl font-semibold text-primary">{cuento.titulo}</p>
        <p className="text-xs text-secondary">
          Enviado por {cuento.autor?.nombre ?? 'la docente'} · {formatearFecha(cuento.fechaCambio ?? cuento.fechaCreacion)} · {cuento.paginas.length}{' '}
          {cuento.paginas.length === 1 ? 'página' : 'páginas'}
        </p>
      </div>

      {/* La revisora ve y escucha todo el cuento antes de aprobarlo, tal como lo verán los niños */}
      <ol className="flex flex-col gap-2 list-none p-0 m-0" aria-label="Páginas del cuento">
        {cuento.paginas.map((pagina) => (
          <li key={pagina.numeroPagina} className="rounded-control bg-app border border-borderCustom px-3 py-2.5 flex flex-col gap-2">
            <p className="text-[0.7rem] font-semibold uppercase tracking-[0.05em] text-secondary">Página {pagina.numeroPagina}</p>
            <div className="flex flex-wrap gap-2">
              {pagina.palabras.map((w, i) => (
                <span key={i} className="flex flex-col items-center gap-1 w-16">
                  <PictoImg src={w.pictogramaUrl} alt={w.texto} className="w-12 h-12" />
                  <span className="text-xs font-bold text-primary text-center break-words max-w-full">{w.texto}</span>
                </span>
              ))}
            </div>
            <p className="text-sm leading-relaxed">{pagina.textoCompleto}</p>
            {pagina.audioPaginaUrl ? (
              // Es la lectura en voz alta del texto que se muestra justo arriba: ese texto es su transcripción
              // eslint-disable-next-line jsx-a11y/media-has-caption
              <audio controls preload="none" src={pagina.audioPaginaUrl} aria-label={`Audio de la página ${pagina.numeroPagina}`} className="w-full" />
            ) : (
              <p className="text-xs font-semibold text-statusWarn">Esta página no tiene audio: se leerá con la voz del navegador.</p>
            )}
          </li>
        ))}
      </ol>

      <fieldset className="border-0 p-0 m-0 flex flex-col gap-1.5">
        <legend className="mb-1 text-xs font-semibold text-secondary">Lista de revisión</legend>
        {LISTA_REVISION.map((texto, i) => (
          <label key={texto} className="flex items-center gap-2.5 min-h-8 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={marcas[i]}
              disabled={!puedeRevisar}
              onChange={() => setMarcas(marcas.map((m, j) => (j === i ? !m : m)))}
              className="w-4 h-4 accent-[var(--brand-primary)]"
            />
            {texto}
          </label>
        ))}
      </fieldset>

      <label className="flex flex-col gap-1 text-xs font-semibold text-secondary">
        Comentario para la docente (opcional)
        <textarea
          value={comentario}
          onChange={(e) => setComentario(e.target.value)}
          disabled={!puedeRevisar}
          rows={2}
          className="rounded-control border border-borderStrong bg-surface p-2.5 text-sm font-normal text-primary resize-none disabled:opacity-60"
        />
      </label>

      {puedeRevisar ? (
        <>
          <div role="alert" className="empty:absolute">
            {error && <p className="rounded-control bg-statusDanger-bg px-3 py-2 text-sm font-bold text-statusDanger">{error}</p>}
          </div>
          {!listaCompleta && (
            <p id={`pendiente-${cuento.id}`} className="text-xs font-semibold text-secondary">
              Para aprobar, marca los tres puntos de la lista de revisión.
            </p>
          )}
          <div className="flex gap-2">
            <Button variant="secondary" fullWidth onClick={() => resolver(false)} disabled={resolviendo !== null} loading={resolviendo === 'devolver'}>
              Devolver
            </Button>
            <Button
              fullWidth
              onClick={() => resolver(true)}
              disabled={!listaCompleta || resolviendo !== null}
              aria-describedby={listaCompleta ? undefined : `pendiente-${cuento.id}`}
              loading={resolviendo === 'aprobar'}
            >
              Aprobar
            </Button>
          </div>
        </>
      ) : (
        <p className="rounded-control bg-statusInfo-bg px-3 py-2 text-xs font-semibold text-statusInfo">
          {esAutora
            ? 'Lo revisa otra docente con permiso de revisión o el admin.'
            : 'Solo una docente con permiso de revisión o el admin puede aprobar o devolver.'}
        </p>
      )}
    </article>
  );
};

/** Cuentos: tabla por estado y bandeja de revisión; los niveles se administran en la otra pestaña. */
export const GestionCuentos: React.FC = () => {
  const cuentos = useCuentos();
  const niveles = useNiveles();
  const user = useAuthStore((s) => s.user);
  const tienePermisoDeRevision = user?.role === 'admin' || !!user?.revisaCuentos;
  const [errorDeAccion, setErrorDeAccion] = useState('');
  const [pestana, setPestana] = useState<'cuentos' | 'niveles'>('cuentos');
  const [filtro, setFiltro] = useState<Filtro>('todos');
  // Búsqueda, tema y tipo: se combinan con el estado
  const [busqueda, setBusqueda] = useState<FiltroDeCuentos>(SIN_FILTRO);
  // La ficha de un estudiante puede traer palabras para practicar: se abre el formulario con ellas cargadas
  const location = useLocation();
  const navigate = useNavigate();
  const palabrasDeLaFicha = (location.state as { palabrasParaCuento?: string[] } | null)?.palabrasParaCuento;
  const [palabrasIniciales] = useState(palabrasDeLaFicha);
  const [formulario, setFormulario] = useState<'nuevo' | Cuento | null>(palabrasDeLaFicha?.length ? 'nuevo' : null);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [avisoDeSubida, setAvisoDeSubida] = useState('');

  // Ya leídas, las palabras se sacan del historial para que recargar o volver atrás no reabra el formulario.
  const hayPalabrasEnLaNavegacion = palabrasDeLaFicha !== undefined;
  useEffect(() => {
    if (hayPalabrasEnLaNavegacion) navigate(location.pathname + location.search, { replace: true, state: null });
    // Solo al llegar con palabras: después el estado queda en null y el efecto no vuelve a actuar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hayPalabrasEnLaNavegacion]);

  if (!cuentos || !niveles) return <p className="text-secondary font-semibold">Cargando cuentos…</p>;

  const codigoNivel = (id: string) => niveles.find((n) => n.id === id)?.codigo ?? '–';
  // Lo que cumple la búsqueda, el tema y el tipo: de ahí salen las cuentas de cada estado y la bandeja
  const coinciden = filtrarCuentos(cuentos, busqueda);
  const temasConocidos = temasDe(cuentos);
  const cuenta = (f: Filtro) => (f === 'todos' ? coinciden.length : coinciden.filter((c) => c.estado === f).length);
  const visibles = coinciden
    .filter((c) => filtro === 'todos' || c.estado === filtro)
    // Primero lo que espera revisión, luego borradores y al final lo validado (lo más reciente arriba)
    .sort(
      (a, b) =>
        PRIORIDAD[a.estado] - PRIORIDAD[b.estado] ||
        (b.fechaCambio ?? b.fechaCreacion).localeCompare(a.fechaCambio ?? a.fechaCreacion),
    );
  // Un cuento local en revisión no se puede revisar desde otro equipo: la bandeja muestra solo los del servidor.
  const enRevisionTodos = cuentos.filter((c) => c.estado === 'en_revision' && c.origen === 'servidor');
  const enRevision = filtrarCuentos(enRevisionTodos, busqueda);
  const abiertoId = abierto ?? enRevision[0]?.id ?? null;

  const esAutora = (c: Cuento) => !!user && c.autor?.id === user.id;
  // Nadie revisa su propio cuento, aunque tenga el permiso de revisión
  const puedeRevisar = (c: Cuento) => tienePermisoDeRevision && !esAutora(c);
  const mensajeDeError = (e: unknown, porDefecto: string) => (e instanceof ErrorDeServidor ? e.message : porDefecto);

  const eliminar = async (c: Cuento) => {
    if (!c.id) return;
    setErrorDeAccion('');
    if (c.origen === 'servidor') {
      if (!(await confirmar(`¿Eliminar «${c.titulo}»? No se puede deshacer.`, { aceptar: 'Eliminar', peligro: true }))) return;
      try {
        await borrarCuento(c.id);
      } catch (e) {
        setErrorDeAccion(mensajeDeError(e, 'No se pudo eliminar el cuento. Intenta de nuevo.'));
      }
      return;
    }
    if (!(await confirmar(`¿Eliminar «${c.titulo}»? También se borrará el avance de los alumnos en este cuento.`, { aceptar: 'Eliminar', peligro: true }))) return;
    await eliminarCuento(c.id);
  };

  const porSubir = cuentos.filter(esCuentoPorSubir);

  /** Sube uno o varios cuentos de este navegador; sigue con el resto si uno falla y resume lo que pasó. */
  const subir = async (lista: Cuento[]) => {
    if (lista.length === 0 || subiendo) return;
    setErrorDeAccion('');
    setAvisoDeSubida('');
    setSubiendo(true);
    const avisos: string[] = [];
    let subidos = 0;
    for (const c of lista) {
      try {
        const { aviso } = await subirCuentoLocal(c);
        subidos += 1;
        if (aviso) avisos.push(aviso);
      } catch (e) {
        avisos.push(`«${c.titulo}»: ${mensajeDeError(e, 'no se pudo subir. Intenta de nuevo.')}`);
      }
    }
    setSubiendo(false);
    if (subidos > 0) setAvisoDeSubida(subidos === 1 ? 'Se subió 1 cuento al servidor.' : `Se subieron ${subidos} cuentos al servidor.`);
    if (avisos.length > 0) setErrorDeAccion(avisos.join(' '));
  };

  const volverAEditar = async (c: Cuento) => {
    if (!c.id || !(await confirmar('Dejará de verse para los niños hasta que se apruebe de nuevo. ¿Continuar?'))) return;
    setErrorDeAccion('');
    try {
      await reabrirEdicion(c.id);
    } catch (e) {
      setErrorDeAccion(mensajeDeError(e, 'No se pudo volver a editar el cuento. Intenta de nuevo.'));
    }
  };

  /** Qué puede hacer la usuaria con un cuento según de dónde viene y en qué estado está. */
  const accionesDe = (c: Cuento): { editar: boolean; eliminar: boolean; volverAEditar: boolean; incluido: boolean } => {
    if (c.origen === 'servidor') {
      const puedeEnBorrador = c.estado === 'borrador' && (esAutora(c) || user?.role === 'admin');
      return { editar: puedeEnBorrador, eliminar: puedeEnBorrador, volverAEditar: c.estado === 'publicado' && esAutora(c), incluido: false };
    }
    if (esCuentoLocal(c)) return { editar: true, eliminar: true, volverAEditar: false, incluido: false };
    return { editar: false, eliminar: false, volverAEditar: false, incluido: true };
  };

  return (
    <>
      <EncabezadoPagina
        etiqueta="Contenidos"
        titulo="Cuentos"
        descripcion="Crea, edita y envía a revisión. Un cuento llega a los niños solo cuando está validado."
        acciones={
          pestana === 'cuentos' && !formulario ? (
            <Button size="lg" onClick={() => setFormulario('nuevo')}>
              <Plus className="w-5 h-5" aria-hidden /> Nuevo cuento
            </Button>
          ) : undefined
        }
      />

      <div role="tablist" aria-label="Sección de contenidos" className="flex gap-2 border-b border-borderCustom">
        {(['cuentos', 'niveles'] as const).map((p) => (
          <button
            key={p}
            type="button"
            role="tab"
            aria-selected={pestana === p}
            onClick={() => setPestana(p)}
            className={`min-h-12 px-4 -mb-px text-sm font-semibold cursor-pointer border-b-[3px] ${
              pestana === p ? 'border-brand text-primary' : 'border-transparent text-secondary hover:text-primary'
            }`}
          >
            {p === 'cuentos' ? 'Cuentos y revisión' : 'Niveles'}
          </button>
        ))}
      </div>

      {pestana === 'niveles' && (
        <Hoja className="p-6">
          <NivelesPanel />
        </Hoja>
      )}

      {pestana === 'cuentos' && formulario && (
        <Hoja className="p-5">
          <CuentoForm
            key={formulario === 'nuevo' ? 'nuevo' : formulario.id}
            cuento={formulario === 'nuevo' ? undefined : formulario}
            palabrasIniciales={formulario === 'nuevo' ? palabrasIniciales : undefined}
            onGuardado={() => setFormulario(null)}
            onCancelar={() => setFormulario(null)}
          />
        </Hoja>
      )}

      {pestana === 'cuentos' && !formulario && (
        <div className="grid gap-5 2xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
          <Hoja className="overflow-x-auto">
            <div role="tablist" aria-label="Filtrar por estado" className="flex flex-wrap gap-1.5 mb-3">
              {FILTROS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  role="tab"
                  aria-selected={filtro === f.id}
                  onClick={() => setFiltro(f.id)}
                  className={`min-h-10 px-3.5 rounded-control text-sm font-semibold cursor-pointer border ${
                    filtro === f.id ? 'bg-brand text-onBrand border-brand' : 'bg-surface text-primary border-borderStrong hover:border-brand'
                  }`}
                >
                  {f.etiqueta} · {cuenta(f.id)}
                </button>
              ))}
            </div>

            <BuscadorDeCuentos
              idBase="gestion"
              etiquetaBusqueda="Buscar cuentos y actividades"
              filtro={busqueda}
              onChange={setBusqueda}
              conocidos={temasConocidos}
              conTipo
              resultados={coinciden.length}
            />

            {porSubir.length > 0 && (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-control border border-statusWarn bg-statusWarn-bg px-4 py-3">
                <p className="text-sm leading-relaxed text-statusWarn">
                  <strong>{porSubir.length === 1 ? `Hay 1 ${porSubir.some((c) => tipoDe(c) === 'actividad') ? 'actividad' : 'cuento'}` : `Hay ${porSubir.length} ${porSubir.some((c) => tipoDe(c) === 'actividad') ? 'cuentos o actividades' : 'cuentos'}`} solo en este navegador.</strong>{' '}
                  Súbelos al servidor para no perderlos y para que otra docente pueda revisarlos. Quedarán a tu nombre, como borrador: tú los envías a revisión.
                </p>
                <Button size="sm" onClick={() => void subir(porSubir)} disabled={subiendo}>
                  <CloudUpload className="w-4 h-4" aria-hidden /> {subiendo ? 'Subiendo…' : porSubir.length === 1 ? 'Subir al servidor' : `Subir los ${porSubir.length}`}
                </Button>
              </div>
            )}
            <p role="status" className="empty:hidden mb-3 text-sm font-semibold text-statusOk">
              {avisoDeSubida}
            </p>

            <div role="alert" className="empty:absolute">
              {errorDeAccion && <p className="mb-3 rounded-control bg-statusDanger-bg px-3 py-2 text-sm font-bold text-statusDanger">{errorDeAccion}</p>}
            </div>
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="text-[0.7rem] font-semibold uppercase tracking-[0.08em] text-secondary">
                  <th className="py-2 pr-3 font-semibold">Título</th>
                  <th className="py-2 pr-3 font-semibold">Nivel</th>
                  <th className="hidden xl:table-cell py-2 pr-3 font-semibold">Páginas</th>
                  <th className="py-2 pr-3 font-semibold">Estado</th>
                  <th className="hidden xl:table-cell py-2 pr-3 font-semibold">Cambio</th>
                  <th className="py-2 font-semibold">
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((c) => (
                  <tr key={c.id} className={`border-t border-borderCustom ${c.id === abiertoId && c.estado === 'en_revision' ? 'bg-brand/5' : ''}`}>
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-3">
                        <PictoImg src={c.portadaUrl} alt="" className="w-10 h-10" />
                        <div className="min-w-0">
                          <p className="font-display text-lg font-semibold text-primary leading-tight">{c.titulo}</p>
                          {c.origen === 'servidor' && c.autor && <p className="text-xs text-secondary">Por {c.autor.nombre}</p>}
                          {(tipoDe(c) === 'actividad' || (c.temas ?? []).length > 0) && (
                            <p className="text-xs text-secondary">
                              {[tipoDe(c) === 'actividad' ? 'Actividad' : null, ...(c.temas ?? []).map((t) => t.nombre)].filter(Boolean).join(' · ')}
                            </p>
                          )}
                          {esCuentoPorSubir(c) && <p className="text-xs text-statusWarn">Solo en este navegador</p>}
                          {c.comentarioRevision && (
                            <p className="text-xs text-statusWarn">Devuelto: {c.comentarioRevision}</p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 pr-3 text-sm font-semibold">{codigoNivel(c.nivelId)}</td>
                    <td className="hidden xl:table-cell py-3 pr-3 text-sm">{c.paginas.length}</td>
                    <td className="py-3 pr-3">
                      <EstadoCuento estado={c.estado} />
                    </td>
                    <td className="hidden xl:table-cell py-3 pr-3 text-xs text-secondary whitespace-nowrap">{formatearFecha(c.fechaCambio ?? c.fechaCreacion)}</td>
                    <td className="py-3">
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        {accionesDe(c).incluido && <span className="text-xs text-secondary">Incluido en la app</span>}
                        {esCuentoPorSubir(c) && (
                          <Button variant="secondary" size="sm" onClick={() => void subir([c])} disabled={subiendo} aria-label={`Subir ${c.titulo} al servidor`}>
                            <CloudUpload className="w-4 h-4" aria-hidden /> Subir
                          </Button>
                        )}
                        {accionesDe(c).volverAEditar && (
                          <Button variant="secondary" size="sm" onClick={() => volverAEditar(c)} aria-label={`Volver a editar ${c.titulo}`}>
                            Volver a editar
                          </Button>
                        )}
                        {accionesDe(c).editar && (
                          <button
                            type="button"
                            onClick={() => setFormulario(c)}
                            aria-label={`Editar ${c.titulo}`}
                            className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-control border border-borderStrong text-primary cursor-pointer hover:border-brand"
                          >
                            <Pencil className="w-4 h-4" aria-hidden />
                          </button>
                        )}
                        {accionesDe(c).eliminar && (
                          <button
                            type="button"
                            onClick={() => eliminar(c)}
                            aria-label={`Eliminar ${c.titulo}`}
                            className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-control border border-borderStrong text-statusDanger cursor-pointer hover:border-statusDanger"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {visibles.length === 0 && (
              <p className="py-6 text-sm text-secondary">
                {hayFiltro(busqueda) ? 'Ningún cuento ni actividad coincide con la búsqueda.' : 'No hay cuentos en este estado.'}
              </p>
            )}
            <p className="mt-3 text-xs leading-relaxed text-secondary">
              El audio no se crea al guardar: se genera con el botón «Generar audio» del formulario. Las páginas sin audio se leen con la voz del navegador.
            </p>
          </Hoja>

          <Hoja aria-label="Bandeja de revisión" className="flex flex-col gap-3 self-start">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-semibold text-primary">Bandeja de revisión</h2>
              <span className="px-2.5 py-0.5 rounded-sm bg-statusWarn text-onStatus text-xs font-bold">{enRevision.length}</span>
            </div>
            {enRevision.length === 0 ? (
              <p className="text-sm text-secondary">
                {enRevisionTodos.length > 0 ? 'Ningún cuento en revisión coincide con la búsqueda.' : 'No hay cuentos esperando revisión.'}
              </p>
            ) : (
              enRevision.map((c) => (
                <TarjetaRevision key={c.id} cuento={c} puedeRevisar={puedeRevisar(c)} esAutora={esAutora(c)} abierta={c.id === abiertoId} onAbrir={() => setAbierto(c.id ?? null)} />
              ))
            )}
          </Hoja>
        </div>
      )}
    </>
  );
};
