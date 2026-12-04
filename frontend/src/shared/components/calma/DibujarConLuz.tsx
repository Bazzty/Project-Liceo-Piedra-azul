import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Eraser, Images, Moon, Save, Sun, Trash2, Undo2, X } from 'lucide-react';
import { COLORES, FONDOS, TAMANOS, factorDePresion, pintarCola, pintarTramo, pintarTrazo, type Fondo, type Trazo } from '@/shared/components/calma/lienzo';
import { exportarWebp } from '@/shared/components/calma/exportarImagen';
import { enviarDibujosPendientes, guardarDibujoDelNino } from '@/shared/components/calma/dibujosServicio';
import { MisDibujos } from '@/shared/components/calma/MisDibujos';
import { OsoCabeza } from '@/shared/components/OsoCabeza';
import { useHablar } from '@/shared/hooks/useHablar';
import { useAuthStore } from '@/shared/store/useAuthStore';

const BOTON = 'flex items-center justify-center w-16 h-16 rounded-full border-4 cursor-pointer active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100';
const NORMAL = 'bg-white/15 border-white/60 hover:bg-white/25';
const ACTIVO = 'bg-white text-[#23506b] border-white';

type Aviso = 'guardado' | 'pendiente' | 'error' | null;

/**
 * Dibujar bonito: ocho colores suaves, tres pinceles, goma, deshacer, borrar todo (con confirmación por íconos) y fondo blanco u oscuro.
 * Los trazos son suaves y siguen la presión del lápiz si hay. «Guardar» sube el dibujo al servidor (o lo deja para después si no hay red);
 * «Mis dibujos» abre la galería. En supervisión de la docente no se guarda nada.
 */
export const DibujarConLuz: React.FC = () => {
  const hablar = useHablar();
  const alumnoId = useAuthStore((s) => s.activeStudentId);
  const supervision = useAuthStore((s) => s.supervision);
  const lienzo = useRef<HTMLCanvasElement>(null);
  const trazos = useRef<Trazo[]>([]);
  const actual = useRef<Trazo | null>(null);
  const [color, setColor] = useState(COLORES[0].valor);
  const [tamano, setTamano] = useState(TAMANOS[1].valor);
  const [goma, setGoma] = useState(false);
  const [fondo, setFondo] = useState<Fondo>('blanco');
  const [hayTrazos, setHayTrazos] = useState(false);
  const [confirmandoBorrar, setConfirmandoBorrar] = useState(false);
  const [aviso, setAviso] = useState<Aviso>(null);
  const [guardando, setGuardando] = useState(false);
  const [galeria, setGaleria] = useState(false);

  const repintar = useCallback(() => {
    const el = lienzo.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    ctx.clearRect(0, 0, el.width, el.height);
    for (const t of trazos.current) pintarTrazo(ctx, t);
  }, []);

  // El lienzo se ajusta a su tamaño en pantalla (y a la densidad de píxeles) y se vuelve a pintar
  useEffect(() => {
    const el = lienzo.current;
    if (!el || galeria) return;
    const ajustar = () => {
      const { width, height } = el.getBoundingClientRect();
      const d = window.devicePixelRatio || 1;
      el.width = Math.max(1, Math.round(width * d));
      el.height = Math.max(1, Math.round(height * d));
      el.getContext('2d')?.setTransform(d, 0, 0, d, 0, 0);
      repintar();
    };
    ajustar();
    if (typeof ResizeObserver === 'undefined') return;
    const observador = new ResizeObserver(ajustar);
    observador.observe(el);
    return () => observador.disconnect();
  }, [repintar, galeria]);

  // Al abrir la calma se reintentan los dibujos que quedaron sin enviar
  useEffect(() => {
    void enviarDibujosPendientes();
    const alVolverLaRed = () => void enviarDibujosPendientes();
    window.addEventListener('online', alVolverLaRed);
    return () => window.removeEventListener('online', alVolverLaRed);
  }, []);

  const punto = (e: React.PointerEvent<HTMLCanvasElement> | PointerEvent, caja: DOMRect) => ({
    x: e.clientX - caja.left,
    y: e.clientY - caja.top,
    p: factorDePresion(e.pointerType, e.pressure),
  });

  const empezar = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const caja = e.currentTarget.getBoundingClientRect();
    const t: Trazo = { color, tamano, borrar: goma, puntos: [punto(e, caja)] };
    actual.current = t;
    setAviso(null);
    const ctx = e.currentTarget.getContext('2d');
    if (ctx) pintarTramo(ctx, t, 0);
  };

  const mover = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const t = actual.current;
    const el = e.currentTarget;
    const ctx = el.getContext('2d');
    if (!t || !ctx) return;
    const caja = el.getBoundingClientRect();
    // Con dedo o lápiz rápido llegan varios puntos por cuadro: se usan todos para que el trazo sea suave
    const eventos = e.nativeEvent.getCoalescedEvents?.();
    for (const ev of eventos && eventos.length > 0 ? eventos : [e.nativeEvent]) {
      t.puntos.push(punto(ev, caja));
      pintarTramo(ctx, t, t.puntos.length - 1);
    }
  };

  const terminar = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const t = actual.current;
    actual.current = null;
    if (!t) return;
    const ctx = e.currentTarget.getContext('2d');
    if (ctx) {
      pintarCola(ctx, t);
      ctx.globalCompositeOperation = 'source-over';
    }
    trazos.current.push(t);
    setHayTrazos(true);
  };

  const deshacer = () => {
    trazos.current.pop();
    setHayTrazos(trazos.current.length > 0);
    setAviso(null);
    repintar();
  };

  const borrarTodo = () => {
    trazos.current = [];
    setHayTrazos(false);
    setConfirmandoBorrar(false);
    setAviso(null);
    repintar();
  };

  const guardar = async () => {
    const el = lienzo.current;
    if (!el || !alumnoId || supervision || guardando || !hayTrazos) return;
    setGuardando(true);
    setAviso(null);
    const imagen = exportarWebp(el, FONDOS[fondo]);
    const resultado = imagen ? await guardarDibujoDelNino(alumnoId, imagen) : 'error';
    setGuardando(false);
    if (resultado === 'error') {
      setAviso('error');
      hablar('No pude guardar tu dibujo.');
      return;
    }
    setAviso(resultado === 'subido' ? 'guardado' : 'pendiente');
    hablar('¡Guardé tu dibujo!');
  };

  if (galeria && alumnoId) return <MisDibujos alumnoId={alumnoId} soloVer={supervision} alVolver={() => setGaleria(false)} />;

  const sinGuardar = supervision || !alumnoId;

  return (
    <div className="w-full flex-1 flex flex-col gap-3">
      <div
        role="group"
        aria-label="Colores"
        className="flex flex-wrap items-center justify-center gap-2"
      >
        {COLORES.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-label={c.nombre}
            aria-pressed={!goma && color === c.valor}
            onClick={() => {
              setColor(c.valor);
              setGoma(false);
            }}
            className={`${BOTON} ${!goma && color === c.valor ? 'border-white ring-4 ring-white/70' : 'border-white/40'}`}
            style={{ backgroundColor: c.valor }}
          >
            {!goma && color === c.valor && <Check className="w-8 h-8 text-white drop-shadow" aria-hidden />}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        <div role="group" aria-label="Grosor del pincel" className="flex items-center gap-2">
          {TAMANOS.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-label={`Pincel ${t.nombre.toLowerCase()}`}
              aria-pressed={tamano === t.valor}
              onClick={() => setTamano(t.valor)}
              className={`${BOTON} ${tamano === t.valor ? ACTIVO : NORMAL}`}
            >
              <span aria-hidden className="block rounded-full bg-current" style={{ width: 6 + t.valor * 0.7, height: 6 + t.valor * 0.7 }} />
            </button>
          ))}
        </div>
        <button type="button" aria-label="Goma" aria-pressed={goma} onClick={() => setGoma((g) => !g)} className={`${BOTON} ${goma ? ACTIVO : NORMAL}`}>
          <Eraser className="w-8 h-8" aria-hidden />
        </button>
        <button type="button" aria-label="Deshacer" onClick={deshacer} disabled={!hayTrazos} className={`${BOTON} ${NORMAL}`}>
          <Undo2 className="w-8 h-8" aria-hidden />
        </button>
        {confirmandoBorrar ? (
          <div role="group" aria-label="¿Borrar todo el dibujo?" className="flex items-center gap-2 rounded-full bg-white/15 p-1">
            <button type="button" onClick={() => hablar('¿Borramos todo?')} aria-label="Escuchar: ¿Borramos todo?" className={`${BOTON} bg-white text-[#23506b] border-white`}>
              <Trash2 className="w-7 h-7" aria-hidden />
            </button>
            <button type="button" aria-label="Sí, borrar todo" onClick={borrarTodo} className={`${BOTON} bg-[#f2a99a] text-[#2a3a46] border-white`}>
              <Check className="w-8 h-8" aria-hidden />
            </button>
            <button type="button" aria-label="No, no borrar" onClick={() => setConfirmandoBorrar(false)} className={`${BOTON} ${NORMAL}`}>
              <X className="w-8 h-8" aria-hidden />
            </button>
          </div>
        ) : (
          <button
            type="button"
            aria-label="Borrar todo"
            disabled={!hayTrazos}
            onClick={() => {
              setConfirmandoBorrar(true);
              hablar('¿Borramos todo?');
            }}
            className={`${BOTON} ${NORMAL}`}
          >
            <Trash2 className="w-8 h-8" aria-hidden />
          </button>
        )}
        <button
          type="button"
          aria-label={fondo === 'blanco' ? 'Fondo oscuro' : 'Fondo blanco'}
          onClick={() => setFondo((f) => (f === 'blanco' ? 'oscuro' : 'blanco'))}
          className={`${BOTON} ${NORMAL}`}
        >
          {fondo === 'blanco' ? <Moon className="w-8 h-8" aria-hidden /> : <Sun className="w-8 h-8" aria-hidden />}
        </button>
        <button
          type="button"
          aria-label="Guardar mi dibujo"
          aria-disabled={sinGuardar || !hayTrazos || guardando}
          title={supervision ? 'No se guarda mientras la docente mira' : undefined}
          onClick={() => void guardar()}
          className={`${BOTON} w-20 ${NORMAL} aria-disabled:opacity-40 aria-disabled:cursor-not-allowed`}
        >
          <Save className="w-8 h-8" aria-hidden />
        </button>
        {alumnoId && (
          <button type="button" aria-label="Mis dibujos" onClick={() => setGaleria(true)} className={`${BOTON} w-20 ${NORMAL}`}>
            <Images className="w-8 h-8" aria-hidden />
          </button>
        )}
      </div>

      <div className="relative w-full flex-1 min-h-[18rem] rounded-card overflow-hidden" style={{ backgroundColor: FONDOS[fondo] }}>
        <canvas
          ref={lienzo}
          role="img"
          aria-label="Lienzo para dibujar con el dedo"
          onPointerDown={empezar}
          onPointerMove={mover}
          onPointerUp={terminar}
          onPointerCancel={terminar}
          className="absolute inset-0 w-full h-full touch-none cursor-crosshair"
        />
        {aviso && (
          <div role="status" className="absolute top-3 left-3 flex items-center gap-3 rounded-full bg-white/90 text-[#23506b] pr-5 pl-2 py-2 font-black text-xl">
            <span className="block w-12 h-12 rounded-full overflow-hidden bg-surface" aria-hidden>
              <OsoCabeza ojosFelices={aviso !== 'error'} boca={aviso === 'error' ? 'NEUTRAL' : 'HAPPY'} />
            </span>
            {aviso === 'guardado' && '¡Guardé tu dibujo!'}
            {aviso === 'pendiente' && '¡Guardé tu dibujo! Lo subo después.'}
            {aviso === 'error' && 'No pude guardarlo.'}
          </div>
        )}
      </div>
    </div>
  );
};
