import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Check, ChevronDown, CloudOff, Images, Trash2, X } from 'lucide-react';
import { borrarDibujoDelNino, cargarDibujos, type DibujoDeGaleria } from '@/shared/components/calma/dibujosServicio';
import { OsoCabeza } from '@/shared/components/OsoCabeza';
import { useHablar } from '@/shared/hooks/useHablar';

const BOTON = 'flex items-center justify-center min-w-16 min-h-16 rounded-full border-4 cursor-pointer active:scale-95 transition-all';

const cuando = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('es-CL', { day: 'numeric', month: 'long' });
};

interface Props {
  alumnoId: string;
  /** En supervisión de la docente no se puede borrar nada. */
  soloVer: boolean;
  alVolver: () => void;
}

/** La galería del niño: dibujos grandes; tocar uno lo abre a pantalla completa, y desde ahí se puede borrar (con confirmación por íconos). */
export const MisDibujos: React.FC<Props> = ({ alumnoId, soloVer, alVolver }) => {
  const hablar = useHablar();
  const [lista, setLista] = useState<DibujoDeGaleria[] | null>(null);
  const [sinConexion, setSinConexion] = useState(false);
  const [abierto, setAbierto] = useState<DibujoDeGaleria | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [fallo, setFallo] = useState(false);
  const [hayMas, setHayMas] = useState(false);
  const [cargandoMas, setCargandoMas] = useState(false);

  useEffect(() => {
    let vigente = true;
    void cargarDibujos(alumnoId).then((r) => {
      if (!vigente) return;
      setLista(r.dibujos);
      setSinConexion(!r.delServidor);
      setHayMas(r.hayMas);
    });
    return () => {
      vigente = false;
    };
  }, [alumnoId]);

  // La página siguiente sigue desde el último dibujo que vino del servidor (los pendientes no cuentan)
  const verMas = async () => {
    const ultimo = [...(lista ?? [])].reverse().find((d) => !d.pendiente);
    if (!ultimo || cargandoMas) return;
    setCargandoMas(true);
    const r = await cargarDibujos(alumnoId, ultimo.id);
    setCargandoMas(false);
    if (!r.delServidor) {
      setSinConexion(true);
      return;
    }
    setLista((l) => {
      const ids = new Set((l ?? []).map((d) => d.id));
      return [...(l ?? []), ...r.dibujos.filter((d) => !ids.has(d.id))];
    });
    setHayMas(r.hayMas);
  };

  const cerrarVisor = useCallback(() => {
    setAbierto(null);
    setConfirmando(false);
    setFallo(false);
  }, []);

  const borrar = async () => {
    if (!abierto) return;
    const ok = await borrarDibujoDelNino(abierto);
    if (!ok) {
      setFallo(true);
      setConfirmando(false);
      return;
    }
    setLista((l) => (l ?? []).filter((d) => d.id !== abierto.id));
    cerrarVisor();
  };

  if (abierto) {
    return (
      <div role="dialog" aria-modal="true" aria-label="Mi dibujo" className="fixed inset-0 z-[70] flex flex-col items-center justify-between gap-4 p-4 bg-[#10283a]">
        <img src={abierto.imagen} alt={`Mi dibujo${cuando(abierto.creado) ? ` del ${cuando(abierto.creado)}` : ''}`} className="flex-1 min-h-0 max-w-full object-contain rounded-card bg-white" />
        {confirmando ? (
          <div role="group" aria-label="¿Borrar este dibujo?" className="flex items-center gap-4">
            <button type="button" onClick={() => hablar('¿Lo borramos?')} aria-label="Escuchar: ¿Lo borramos?" className={`${BOTON} bg-white text-[#23506b] border-white`}>
              <Trash2 className="w-8 h-8" aria-hidden />
            </button>
            <button type="button" onClick={borrar} aria-label="Sí, borrar" className={`${BOTON} w-20 h-20 bg-[#f2a99a] text-[#2a3a46] border-white`}>
              <Check className="w-10 h-10" aria-hidden />
            </button>
            <button type="button" onClick={() => setConfirmando(false)} aria-label="No, no borrar" className={`${BOTON} w-20 h-20 bg-white/20 text-white border-white/80`}>
              <X className="w-10 h-10" aria-hidden />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-4">
            <button type="button" onClick={cerrarVisor} aria-label="Volver a mis dibujos" className={`${BOTON} w-20 h-20 bg-white text-[#23506b] border-white`}>
              <ArrowLeft className="w-10 h-10" aria-hidden />
            </button>
            {!soloVer && (
              <button
                type="button"
                onClick={() => {
                  setConfirmando(true);
                  hablar('¿Lo borramos?');
                }}
                aria-label="Borrar este dibujo"
                className={`${BOTON} w-20 h-20 bg-white/20 text-white border-white/80`}
              >
                <Trash2 className="w-10 h-10" aria-hidden />
              </button>
            )}
            {fallo && (
              <span role="alert" className="flex items-center gap-2 text-white font-black">
                <CloudOff className="w-8 h-8" aria-hidden />
                <span className="sr-only">No se pudo borrar. Intenta de nuevo.</span>
              </span>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <section aria-label="Mis dibujos" className="w-full flex-1 flex flex-col items-center gap-6">
      <div className="flex items-center gap-4">
        <button type="button" onClick={alVolver} aria-label="Volver a dibujar" className={`${BOTON} w-16 h-16 bg-white text-[#23506b] border-white`}>
          <ArrowLeft className="w-8 h-8" aria-hidden />
        </button>
        <Images className="w-10 h-10" aria-hidden />
        <h2 className="text-3xl font-black">Mis dibujos</h2>
        {sinConexion && (
          <span role="status" className="flex items-center">
            <CloudOff className="w-8 h-8" aria-hidden />
            <span className="sr-only">Sin conexión: puede que falten dibujos</span>
          </span>
        )}
      </div>
      {lista === null ? (
        <p role="status" className="text-2xl font-black">…</p>
      ) : lista.length === 0 ? (
        <div className="flex flex-col items-center gap-4 text-center" role="status">
          <span className="block w-32 h-32 bg-surface rounded-full p-2 overflow-hidden" role="img" aria-label="Osito">
            <OsoCabeza ojosFelices boca="HAPPY" />
          </span>
          <Images className="w-16 h-16 opacity-80" aria-hidden />
          <p className="sr-only">Todavía no hay dibujos guardados</p>
        </div>
      ) : (
        <ul className="grid grid-cols-2 sm:grid-cols-3 gap-4 w-full max-w-4xl">
          {lista.map((d) => (
            <li key={d.id}>
              <button
                type="button"
                onClick={() => setAbierto(d)}
                aria-label={`Abrir mi dibujo${cuando(d.creado) ? ` del ${cuando(d.creado)}` : ''}`}
                className="relative block w-full aspect-[4/3] rounded-card overflow-hidden border-4 border-white/70 bg-white cursor-pointer active:scale-95 transition-all"
              >
                <img src={d.imagen} alt="Mi dibujo" className="w-full h-full object-cover" />
                {d.pendiente && (
                  <span aria-hidden className="absolute top-2 right-2 w-10 h-10 rounded-full bg-white/90 text-[#23506b] flex items-center justify-center">
                    <CloudOff className="w-6 h-6" />
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
      {lista && lista.length > 0 && hayMas && (
        <button
          type="button"
          onClick={() => void verMas()}
          disabled={cargandoMas}
          aria-label="Ver más dibujos"
          className={`${BOTON} w-20 h-20 bg-white text-[#23506b] border-white disabled:opacity-60`}
        >
          <ChevronDown className="w-10 h-10" aria-hidden />
        </button>
      )}
    </section>
  );
};
