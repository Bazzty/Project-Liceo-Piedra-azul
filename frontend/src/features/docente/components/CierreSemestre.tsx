import React, { useEffect, useRef, useState } from 'react';
import { sincronizarEstudiantes } from '@/api';
import { cerrarPeriodo, listarEstudiantes, reabrirPeriodo, type EstudianteDelServidor } from '@/api/servidor';
import { Button, Modal } from '@/shared/ui';

const CAMPO = 'min-h-11 w-full rounded-control border border-borderStrong bg-surface px-3 text-base text-primary focus-visible:border-brand';

const nombreDe = (e: EstudianteDelServidor) => (e.inicial_apellido ? `${e.nombre} ${e.inicial_apellido}.` : e.nombre);
const mensajeDe = (e: unknown, otro: string) => (e instanceof Error ? e.message : otro);
// Si falla, la lista se pone al día en la próxima visita: el cierre ya quedó hecho en el servidor.
const ponerAlDia = (cursoId: string) => sincronizarEstudiantes(cursoId)?.catch(() => undefined);

const CampoClave: React.FC<{ valor: string; onCambiar: (v: string) => void; autofoco?: boolean }> = ({ valor, onCambiar, autofoco }) => (
  <label className="mt-3 block text-sm font-semibold text-primary">
    Tu contraseña
    <input type="password" autoComplete="current-password" data-autofoco={autofoco || undefined} value={valor} onChange={(e) => onCambiar(e.target.value)} className={`mt-1 ${CAMPO}`} />
  </label>
);

interface Props {
  periodoId: string;
  nombre: string;
  cursoId: string;
  onCerrar: () => void;
  onListo: () => void;
}

/**
 * Cierre del semestre en dos pasos: marcar quién sigue y luego revisar el resumen y confirmar con la contraseña.
 * La lista se pide al servidor (no la copia del navegador), para que no falte nadie.
 */
export const CerrarSemestre: React.FC<Props> = ({ periodoId, nombre, cursoId, onCerrar, onListo }) => {
  const [lista, setLista] = useState<EstudianteDelServidor[] | null>(null);
  const [salen, setSalen] = useState<Set<string>>(new Set());
  const [revisando, setRevisando] = useState(false);
  const [revisado, setRevisado] = useState(false);
  const [clave, setClave] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const resumen = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let vigente = true;
    listarEstudiantes({ cursoId })
      .then((l) => vigente && setLista(l))
      .catch((e: unknown) => vigente && setError(mensajeDe(e, 'No se pudo traer la lista del curso.')));
    return () => {
      vigente = false;
    };
  }, [cursoId]);

  // Al cambiar de paso, el foco se queda dentro del diálogo.
  useEffect(() => {
    if (revisando) resumen.current?.focus();
  }, [revisando]);

  const quienesSalen = (lista ?? []).filter((e) => salen.has(e.id));
  const continuan = (lista?.length ?? 0) - quienesSalen.length;

  const volver = () => {
    setRevisando(false);
    setRevisado(false);
    setClave('');
    setError(null);
  };

  const confirmar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!revisado) return setError('Marca «Revisé la lista» para continuar.');
    if (!clave) return setError('Escribe tu contraseña.');
    setTrabajando(true);
    setError(null);
    try {
      await cerrarPeriodo(periodoId, quienesSalen.map((e) => e.id), clave);
      await ponerAlDia(cursoId);
      onListo();
    } catch (e) {
      setError(mensajeDe(e, 'No se pudo cerrar el semestre.'));
      setTrabajando(false);
    }
  };

  return (
    <Modal isOpen onClose={onCerrar} title={`Cerrar el ${nombre.toLowerCase()}`} size="sm">
      {!revisando ? (
        <>
          <p className="text-sm text-secondary">
            Quienes queden marcados siguen en el curso y pasan al próximo semestre. Desmarca a quien deja el curso.
          </p>
          <fieldset className="mt-3 flex max-h-72 flex-col gap-1 overflow-y-auto">
            <legend className="sr-only">Estudiantes que siguen en el curso</legend>
            {!lista && !error && <p className="text-sm text-secondary">Cargando la lista…</p>}
            {lista?.length === 0 && <p className="text-sm text-secondary">No hay estudiantes en el curso.</p>}
            {lista?.map((e) => (
              <label key={e.id} className="flex min-h-11 items-center gap-3 rounded-control px-2 hover:bg-app cursor-pointer">
                <input
                  type="checkbox"
                  checked={!salen.has(e.id)}
                  onChange={(ev) =>
                    setSalen((s) => {
                      const n = new Set(s);
                      if (ev.target.checked) n.delete(e.id);
                      else n.add(e.id);
                      return n;
                    })
                  }
                  className="h-5 w-5"
                />
                <span className="text-base text-primary">{nombreDe(e)}</span>
              </label>
            ))}
          </fieldset>
          {error && <p role="alert" className="mt-2 text-sm font-semibold text-statusDanger">{error}</p>}
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={onCerrar}>Cancelar</Button>
            <Button disabled={!lista} onClick={() => setRevisando(true)}>Revisar antes de cerrar</Button>
          </div>
        </>
      ) : (
        <form onSubmit={(e) => void confirmar(e)} noValidate>
          <div ref={resumen} tabIndex={-1} className="outline-none">
            <p className="text-base font-semibold text-primary">
              {continuan === 1 ? 'Continúa 1' : `Continúan ${continuan}`} ·{' '}
              {quienesSalen.length === 1 ? 'sale 1' : `salen ${quienesSalen.length}`}
            </p>
            {quienesSalen.length > 0 ? (
              <ul aria-label="Dejan el curso" className="mt-2 max-h-40 list-disc overflow-y-auto pl-5 text-base text-primary">
                {quienesSalen.map((e) => (
                  <li key={e.id}>{nombreDe(e)}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-secondary">Nadie queda dado de baja.</p>
            )}
            <p className="mt-2 text-sm text-secondary">Si te equivocas, puedes deshacer el cierre durante 7 días.</p>
          </div>
          <label className="mt-3 flex min-h-11 items-center gap-3 cursor-pointer">
            <input type="checkbox" checked={revisado} onChange={(e) => setRevisado(e.target.checked)} className="h-5 w-5" />
            <span className="text-base text-primary">Revisé la lista</span>
          </label>
          <CampoClave valor={clave} onCambiar={setClave} />
          {error && <p role="alert" className="mt-2 text-sm font-semibold text-statusDanger">{error}</p>}
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <Button type="button" variant="ghost" onClick={volver}>Volver</Button>
            <Button type="submit" loading={trabajando}>Cerrar semestre</Button>
          </div>
        </form>
      )}
    </Modal>
  );
};

/** Deshace el cierre: vuelven quienes salieron en ese cierre. También pide la contraseña. */
export const DeshacerCierre: React.FC<Props> = ({ periodoId, nombre, cursoId, onCerrar, onListo }) => {
  const [clave, setClave] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [trabajando, setTrabajando] = useState(false);

  const confirmar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!clave) return setError('Escribe tu contraseña.');
    setTrabajando(true);
    setError(null);
    try {
      await reabrirPeriodo(periodoId, clave);
      await ponerAlDia(cursoId);
      onListo();
    } catch (e) {
      setError(mensajeDe(e, 'No se pudo deshacer el cierre.'));
      setTrabajando(false);
    }
  };

  return (
    <Modal isOpen onClose={onCerrar} title="Deshacer el cierre" size="sm">
      <form onSubmit={(e) => void confirmar(e)} noValidate>
        <p className="text-sm text-secondary">
          El {nombre.toLowerCase()} vuelve a quedar abierto y regresan al curso quienes salieron en ese cierre.
        </p>
        <CampoClave valor={clave} onCambiar={setClave} autofoco />
        {error && <p role="alert" className="mt-2 text-sm font-semibold text-statusDanger">{error}</p>}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onCerrar}>Cancelar</Button>
          <Button type="submit" loading={trabajando}>Deshacer cierre</Button>
        </div>
      </form>
    </Modal>
  );
};
