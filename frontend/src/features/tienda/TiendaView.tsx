import React, { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Check, Volume2 } from 'lucide-react';
import { actualizarAlumno, useAlumno } from '@/api';
import { guardarOsito, yo } from '@/api/alumno';
import { ROUTES } from '@/app/routes';
import { useMonedas } from '@/features/tienda/useMonedas';
import { sonarToque } from '@/shared/audio/sonidos';
import { LayoutEstudiante } from '@/shared/components/LayoutEstudiante';
import { OsitoFigura } from '@/shared/components/OsitoFigura';
import {
  ARTICULOS_TIENDA,
  CATEGORIAS_TIENDA,
  COLORES_OSITO,
  LOOK_BASE,
  type ArticuloTienda,
  type CategoriaTienda,
} from '@/shared/config/osito';
import { useHablar } from '@/shared/hooks/useHablar';
import { useEnPausa } from '@/shared/pausas';
import { useAuthStore } from '@/shared/store/useAuthStore';
import type { LookOsito, OsitoColorId, OsitoDelAlumno } from '@/types';

/** Moneda de la tienda (dibujo propio, sin texto). */
export const Moneda: React.FC<{ className?: string }> = ({ className = 'w-10 h-10' }) => (
  <svg viewBox="0 0 44 44" className={className} aria-hidden="true">
    <circle cx="22" cy="22" r="19" fill="#FFC83D" stroke="#C98A00" strokeWidth="3" />
    <path d="M22 11l3.4 7 7.6.9-5.6 5.2 1.5 7.6L22 27.9l-6.9 3.8 1.5-7.6-5.6-5.2 7.6-.9z" fill="#FFF3C4" />
  </svg>
);

/** El look con un artículo puesto (o sacado, si es una prenda que ya lleva). */
const conArticulo = (look: LookOsito, a: ArticuloTienda, poner: boolean): LookOsito => {
  if (a.ranura === 'color') return { ...look, color: a.valor as OsitoColorId };
  const nuevo = { ...look } as Record<string, unknown>;
  if (poner) nuevo[a.ranura] = a.valor;
  else delete nuevo[a.ranura];
  return nuevo as unknown as LookOsito;
};

type Estado = 'puesto' | 'comprado' | 'alcanza' | 'falta';

/**
 * Tienda del osito: el niño gasta las monedas que gana leyendo en colores y ropa para su osito.
 * Todo se ve y se escucha; nada es al azar y no hay apuro ni comparación con otros niños.
 */
export const TiendaView: React.FC = () => {
  const navigate = useNavigate();
  const hablar = useHablar();
  const { activeStudentId, supervision, alumnoToken } = useAuthStore();
  const alumno = useAlumno(activeStudentId);
  const monedas = useMonedas(activeStudentId);
  const [categoria, setCategoria] = useState<CategoriaTienda>('colores');
  const enPausa = useEnPausa(activeStudentId, 'tienda');

  // La docente puede apagar la tienda para un niño (Apoyos del PIE) o dejarla en pausa un rato
  if (alumno?.apoyos?.sinTienda?.activo || enPausa) return <Navigate to={ROUTES.menu} replace />;

  const osito: OsitoDelAlumno = alumno?.osito ?? { look: LOOK_BASE, compradas: [] };
  const { look, compradas } = osito;
  const saldo = monedas?.saldo ?? 0;

  /** Se ve al instante en la tablet; si el servidor no lo guarda, se devuelve a como estaba y se le avisa al niño. */
  const guardar = (cambios: Partial<OsitoDelAlumno>) => {
    if (!alumno?.id) return;
    const id = alumno.id;
    const anterior = osito;
    const nuevo = { ...osito, ...cambios };
    void (async () => {
      await actualizarAlumno(id, { osito: nuevo });
      if (!alumnoToken) return; // supervisión: la docente solo prueba ropa, sin cuenta del niño
      const guardado = await guardarOsito(alumnoToken, nuevo);
      if (!guardado) {
        // Si otra tablet ya cambió el osito, el servidor manda: se baja su versión en vez de volver a la local desactualizada
        const delServidor = await yo();
        await actualizarAlumno(id, { osito: (delServidor.ok && delServidor.datos.estudiante.osito) || anterior });
        hablar('No pude guardar. Intenta otra vez.');
      }
    })();
  };

  const estadoDe = (a: ArticuloTienda): Estado => {
    if (look[a.ranura] === a.valor) return 'puesto';
    if (a.precio === 0 || compradas.includes(a.id)) return 'comprado';
    return saldo >= a.precio ? 'alcanza' : 'falta';
  };

  const elegir = (a: ArticuloTienda) => {
    const estado = estadoDe(a);
    if (estado === 'falta') {
      hablar(`Te faltan ${a.precio - saldo} monedas. ¡Sigue leyendo!`);
      return;
    }
    sonarToque();
    if (estado === 'puesto') {
      if (a.ranura === 'color') return;
      guardar({ look: conArticulo(look, a, false) });
      hablar(`Sacaste: ${a.nombre}`);
    } else if (estado === 'comprado') {
      guardar({ look: conArticulo(look, a, true) });
      hablar(`¡Qué bien te ves! ${a.nombre}`);
    } else {
      // En modo supervisión la docente mira, pero no gasta las monedas del niño
      if (supervision) return;
      guardar({ compradas: [...compradas, a.id], look: conArticulo(look, a, true) });
      hablar(`¡Lo compraste! ${a.nombre}`);
    }
  };

  const quitarRopa = () => {
    sonarToque();
    guardar({ look: { color: look.color } });
  };

  const articulos = ARTICULOS_TIENDA.filter((a) => a.categoria === categoria);

  return (
    <LayoutEstudiante onVolver={() => navigate(ROUTES.menu)}>
      <main className="relative flex-1 w-full max-w-6xl mx-auto px-3 sm:px-6 py-4 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h1 className="text-3xl sm:text-4xl font-black text-primary">Tienda del osito</h1>
            <button
              type="button"
              onClick={() => hablar(`Tienda del osito. Tienes ${saldo} monedas.`)}
              aria-label="Escuchar: Tienda del osito"
              className="w-12 h-12 rounded-full bg-surface text-primary border-2 border-borderStrong flex items-center justify-center cursor-pointer hover:bg-app"
            >
              <Volume2 className="w-6 h-6" aria-hidden />
            </button>
          </div>
          <p
            role="status"
            aria-label={`Tienes ${saldo} monedas`}
            className="flex items-center gap-2 rounded-full bg-surface border-4 border-accent pl-2 pr-5 py-1.5 text-3xl font-black text-primary"
          >
            <Moneda />
            {saldo}
          </p>
        </div>

        {supervision && (
          <p className="rounded-control bg-surface border-2 border-borderStrong px-4 py-2 text-base font-bold text-secondary">
            Modo supervisión: puedes mirar y probarle ropa que ya tiene, pero no comprar con sus monedas.
          </p>
        )}

        <div className="flex flex-col md:flex-row gap-6 items-center md:items-start">
          <div className="flex flex-col items-center gap-4 shrink-0">
            <OsitoFigura look={look} etiqueta="Así se ve tu osito" />
            <button
              type="button"
              onClick={quitarRopa}
              className="min-h-12 px-6 rounded-full bg-surface border-4 border-borderStrong text-xl font-black text-primary cursor-pointer hover:border-brand"
            >
              Quitar la ropa
            </button>
          </div>

          <div className="flex-1 w-full flex flex-col gap-4">
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2" aria-label="Categorías">
              {CATEGORIAS_TIENDA.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={c.id === categoria}
                  onClick={() => {
                    setCategoria(c.id);
                    hablar(c.nombre);
                  }}
                  className={`min-h-16 rounded-2xl border-4 text-xl font-black text-primary cursor-pointer ${
                    c.id === categoria ? 'bg-accent/20 border-accent' : 'bg-surface border-borderStrong hover:border-brand'
                  }`}
                >
                  {c.nombre}
                </button>
              ))}
            </div>

            <ul className="grid grid-cols-2 lg:grid-cols-3 gap-3">
              {articulos.map((a) => {
                const estado = estadoDe(a);
                const prueba = conArticulo(look, a, true);
                return (
                  <li
                    key={a.id}
                    className={`flex flex-col items-center gap-2 rounded-3xl bg-surface border-4 p-3 ${estado === 'puesto' ? 'border-green-700' : 'border-borderStrong'}`}
                  >
                    {a.ranura === 'color' ? (
                      <span
                        aria-hidden
                        className="w-24 h-24 my-2 rounded-full border-4 border-[#3d5088]"
                        style={{ background: COLORES_OSITO[a.valor as OsitoColorId].cuerpo }}
                      />
                    ) : (
                      <OsitoFigura look={prueba} tamano="5.5rem" />
                    )}
                    <span className="text-xl font-extrabold text-primary text-center">{a.nombre}</span>
                    <button
                      type="button"
                      onClick={() => elegir(a)}
                      disabled={estado === 'alcanza' && supervision}
                      aria-label={
                        estado === 'puesto'
                          ? a.ranura === 'color'
                            ? `${a.nombre}: es el color de tu osito`
                            : `Sacar ${a.nombre}`
                          : estado === 'comprado'
                            ? `Ponerle ${a.nombre}`
                            : estado === 'alcanza'
                              ? `Comprar ${a.nombre} por ${a.precio} monedas`
                              : `${a.nombre}: te faltan ${a.precio - saldo} monedas`
                      }
                      className={`w-full min-h-14 rounded-2xl text-xl font-black flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                        estado === 'puesto'
                          ? 'bg-green-100 text-green-900'
                          : estado === 'comprado'
                            ? 'bg-brand text-onBrand'
                            : estado === 'alcanza'
                              ? 'bg-accent text-onAccent'
                              : 'bg-app text-secondary'
                      }`}
                    >
                      {estado === 'puesto' && (
                        <>
                          <Check className="w-6 h-6" aria-hidden />
                          {a.ranura === 'color' ? 'Lo tiene' : 'Puesto'}
                        </>
                      )}
                      {estado === 'comprado' && 'Ponérselo'}
                      {estado === 'alcanza' && (
                        <>
                          <Moneda className="w-7 h-7" />
                          {a.precio}
                        </>
                      )}
                      {estado === 'falta' && `Faltan ${a.precio - saldo}`}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </main>
    </LayoutEstudiante>
  );
};
