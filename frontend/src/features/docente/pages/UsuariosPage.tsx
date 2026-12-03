import React, { useEffect, useState } from 'react';
import { Copy, Printer, ShieldAlert } from 'lucide-react';
import {
  asignarCursos,
  cambiarActivo,
  cambiarPermisoRevision,
  crearUsuario,
  listarCursos,
  listarUsuarios,
  restablecerClave,
  type CursoDelServidor,
  type UsuarioAdministrado,
  type UsuarioConClave,
} from '@/api/servidor';
import { AdminLayout } from '@/features/docente/AdminLayout';
import { EncabezadoPagina, Hoja } from '@/features/docente/components/Hoja';
import { InformeDeClaves, type ClaveGenerada } from '@/features/docente/components/InformeDeClaves';
import { useAuthStore } from '@/shared/store/useAuthStore';
import { Button, confirmar } from '@/shared/ui';

const ETIQUETA_ROL = { admin: 'Administración', docente: 'Docente' } as const;
const etiquetaDeCuenta = (u: Pick<UsuarioAdministrado, 'rol' | 'revisaCuentos'>) =>
  u.rol === 'docente' && u.revisaCuentos ? 'Docente (revisa cuentos)' : ETIQUETA_ROL[u.rol];
const CAMPO = 'min-h-12 w-full rounded-control border border-borderStrong bg-surface px-4 text-base text-primary focus-visible:border-brand';
const ACCION_FILA =
  'min-h-10 px-3 rounded-control border border-borderStrong text-xs font-semibold text-primary cursor-pointer hover:border-brand';

const mensajeDe = (e: unknown, porDefecto: string) => (e instanceof Error && e.message ? e.message : porDefecto);

/** Casillas para elegir los cursos de una cuenta. */
const EditorCursos: React.FC<{
  usuario: UsuarioAdministrado;
  cursos: CursoDelServidor[];
  onGuardar: (ids: string[]) => Promise<void>;
  onCancelar: () => void;
}> = ({ usuario, cursos, onGuardar, onCancelar }) => {
  const [elegidos, setElegidos] = useState(usuario.cursoIds);
  const [guardando, setGuardando] = useState(false);
  const alternar = (id: string) => setElegidos((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    setGuardando(true);
    try {
      await onGuardar(elegidos);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <form onSubmit={(e) => void guardar(e)} aria-label={`Cursos de ${usuario.nombre}`} className="flex flex-col gap-3 rounded-control border border-borderStrong bg-app p-4">
      {cursos.length === 0 ? (
        <p className="text-sm text-secondary">Aún no hay cursos. Una docente los crea desde su panel.</p>
      ) : (
        <fieldset>
          <legend className="text-sm font-semibold text-primary">Cursos de {usuario.nombre}</legend>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
            {cursos.map((c) => (
              <label key={c.id} className="flex items-center gap-2 text-sm text-primary cursor-pointer">
                <input type="checkbox" checked={elegidos.includes(c.id)} onChange={() => alternar(c.id)} className="h-5 w-5 cursor-pointer" />
                {c.nombre} · {c.anio}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <p className="text-xs text-secondary">Un curso puede tener varias docentes: todas ven a sus estudiantes y su calendario.</p>
      <div className="flex gap-2">
        <Button type="submit" size="sm" loading={guardando} disabled={cursos.length === 0}>Guardar cursos</Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancelar}>Cancelar</Button>
      </div>
    </form>
  );
};

/**
 * Cuentas del personal (solo administración). Las claves temporales viven únicamente en el estado de esta página:
 * no se guardan en ningún almacenamiento y se pierden al salir, por eso se avisa antes de irse sin descargar el informe.
 */
export const UsuariosPage: React.FC = () => {
  const miId = useAuthStore((s) => s.user?.id);
  const [usuarios, setUsuarios] = useState<UsuarioAdministrado[] | null>(null);
  const [errorLista, setErrorLista] = useState('');
  const [nombre, setNombre] = useState('');
  const [email, setEmail] = useState('');
  const [revisaCuentos, setRevisaCuentos] = useState(false);
  const [error, setError] = useState('');
  const [trabajando, setTrabajando] = useState(false);
  const [claves, setClaves] = useState<ClaveGenerada[]>([]);
  const [reciente, setReciente] = useState<ClaveGenerada | null>(null);
  const [informeDescargado, setInformeDescargado] = useState(false);
  const [cursos, setCursos] = useState<CursoDelServidor[]>([]);
  const [editandoCursos, setEditandoCursos] = useState<string | null>(null);
  const [avisoCursos, setAvisoCursos] = useState('');

  useEffect(() => {
    let vigente = true;
    listarUsuarios()
      .then((lista) => vigente && setUsuarios(lista))
      .catch((e: unknown) => vigente && setErrorLista(mensajeDe(e, 'No se pudieron cargar las cuentas.')));
    // El admin ve todos los cursos; sin ellos la página sigue sirviendo para las cuentas.
    listarCursos()
      .then((lista) => vigente && setCursos(lista))
      .catch(() => undefined);
    return () => {
      vigente = false;
    };
  }, []);

  // Con claves que nadie ha impreso, el navegador pregunta antes de cerrar o recargar.
  const sinImprimir = claves.length > 0 && !informeDescargado;
  useEffect(() => {
    if (!sinImprimir) return;
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', avisar);
    return () => window.removeEventListener('beforeunload', avisar);
  }, [sinImprimir]);

  const registrarClave = ({ usuario, clave }: UsuarioConClave) => {
    const nueva: ClaveGenerada = { id: usuario.id, nombre: usuario.nombre, email: usuario.email, rol: etiquetaDeCuenta(usuario), clave };
    // Restablecer deja sin efecto la clave anterior de la misma cuenta.
    setClaves((previas) => [...previas.filter((c) => c.id !== usuario.id), nueva]);
    setReciente(nueva);
    setInformeDescargado(false);
  };

  const reemplazar = (u: UsuarioAdministrado) => setUsuarios((lista) => (lista ?? []).map((x) => (x.id === u.id ? u : x)));

  const crear = async (e: React.FormEvent) => {
    e.preventDefault();
    if (trabajando) return;
    if (!nombre.trim() || !email.trim()) {
      setError('Escribe el nombre y el correo.');
      return;
    }
    setError('');
    setTrabajando(true);
    try {
      const creada = await crearUsuario({ nombre: nombre.trim(), email: email.trim(), revisaCuentos });
      registrarClave(creada);
      setUsuarios((lista) => [...(lista ?? []), creada.usuario]);
      setNombre('');
      setEmail('');
      setRevisaCuentos(false);
    } catch (err) {
      setError(mensajeDe(err, 'No se pudo crear la cuenta.'));
    } finally {
      setTrabajando(false);
    }
  };

  const restablecer = async (u: UsuarioAdministrado) => {
    if (!(await confirmar(`Se creará una clave temporal nueva para ${u.nombre}. La anterior dejará de funcionar. ¿Continuar?`, { aceptar: 'Restablecer clave', peligro: true }))) return;
    setError('');
    try {
      const r = await restablecerClave(u.id);
      registrarClave(r);
      reemplazar(r.usuario);
    } catch (err) {
      setError(mensajeDe(err, 'No se pudo restablecer la clave.'));
    }
  };

  const alternarActivo = async (u: UsuarioAdministrado) => {
    const pregunta = u.activo
      ? `${u.nombre} no podrá ingresar mientras la cuenta esté desactivada. ¿Desactivar?`
      : `${u.nombre} podrá volver a ingresar. ¿Activar la cuenta?`;
    const opciones = u.activo ? { aceptar: 'Desactivar', peligro: true } : { aceptar: 'Activar' };
    if (!(await confirmar(pregunta, opciones))) return;
    setError('');
    setAvisoCursos('');
    try {
      const { cursosSinDocente, ...cambiado } = await cambiarActivo(u.id, !u.activo);
      reemplazar(cambiado);
      if (cursosSinDocente?.length) setAvisoCursos(`${u.nombre} quedó desactivada. Sin ninguna docente activa: ${cursosSinDocente.join(', ')}.`);
    } catch (err) {
      setError(mensajeDe(err, 'No se pudo cambiar la cuenta.'));
    }
  };

  const alternarRevision = async (u: UsuarioAdministrado) => {
    const pregunta = u.revisaCuentos
      ? `¿Quitar a ${u.nombre} el permiso de revisar cuentos?`
      : `¿Dar a ${u.nombre} el permiso de revisar cuentos?`;
    if (!(await confirmar(pregunta))) return;
    setError('');
    try {
      reemplazar(await cambiarPermisoRevision(u.id, !u.revisaCuentos));
    } catch (err) {
      setError(mensajeDe(err, 'No se pudo cambiar el permiso.'));
    }
  };

  const guardarCursos = async (u: UsuarioAdministrado, ids: string[]) => {
    setError('');
    setAvisoCursos('');
    try {
      const { usuario, cursosSinDocente } = await asignarCursos(u.id, ids);
      reemplazar(usuario);
      setEditandoCursos(null);
      setAvisoCursos(
        cursosSinDocente.length > 0
          ? `Cursos de ${u.nombre} guardados. Sin ninguna docente asignada: ${cursosSinDocente.join(', ')}.`
          : `Cursos de ${u.nombre} guardados.`,
      );
    } catch (err) {
      setError(mensajeDe(err, 'No se pudieron guardar los cursos.'));
    }
  };

  const nombresDeCursos = (u: UsuarioAdministrado) =>
    cursos.filter((c) => u.cursoIds.includes(c.id)).map((c) => `${c.nombre} · ${c.anio}`);

  const descargarInforme = () => {
    window.print();
    setInformeDescargado(true);
  };

  const puedeCopiar = typeof navigator !== 'undefined' && Boolean(navigator.clipboard);

  return (
    <AdminLayout activeSection="usuarios">
      <div className="print:hidden flex flex-col gap-5">
        <EncabezadoPagina
          etiqueta="Administración"
          titulo="Cuentas del personal"
          descripcion="Crea las cuentas de las docentes. Cada persona recibe una clave temporal y la cambia al primer ingreso. Marca «Revisa cuentos» en quienes aprueban los cuentos y asigna a cada docente sus cursos."
          acciones={
            <Button size="lg" onClick={descargarInforme} disabled={claves.length === 0}>
              <Printer className="w-5 h-5" aria-hidden /> Descargar informe de claves (PDF)
            </Button>
          }
        />

        {error && (
          <p role="alert" className="rounded-control border border-statusDanger bg-statusDanger-bg px-4 py-3 text-sm font-semibold text-statusDanger">
            {error}
          </p>
        )}

        {avisoCursos && (
          <p role="status" className="rounded-control border border-statusOk bg-statusOk-bg px-4 py-3 text-sm font-semibold text-primary">
            {avisoCursos}
          </p>
        )}

        {reciente && (
          <div role="status" className="rounded-control border border-statusOk bg-statusOk-bg px-4 py-3 flex flex-wrap items-center gap-3">
            <p className="flex-1 min-w-0 text-sm text-primary">
              Clave temporal de <strong>{reciente.nombre}</strong>:{' '}
              <span className="font-mono text-lg font-bold tracking-wider">{reciente.clave}</span>
            </p>
            {puedeCopiar && (
              <Button size="sm" variant="secondary" onClick={() => void navigator.clipboard.writeText(reciente.clave)}>
                <Copy className="w-4 h-4" aria-hidden /> Copiar
              </Button>
            )}
          </div>
        )}

        {claves.length > 0 && (
          <div className="flex items-start gap-3 rounded-control border border-statusInfo bg-statusInfo-bg px-4 py-3 text-statusInfo">
            <ShieldAlert className="w-5 h-5 mt-0.5 shrink-0" aria-hidden />
            <p className="text-sm leading-relaxed">Las claves no se podrán ver de nuevo: descarga el informe antes de salir.</p>
          </div>
        )}

        <Hoja aria-labelledby="titulo-crear">
          <h2 id="titulo-crear" className="font-display text-2xl font-semibold text-primary">Crear cuenta</h2>
          <form onSubmit={(e) => void crear(e)} noValidate className="mt-3 grid gap-4 md:grid-cols-[1fr_1fr_auto_auto] items-end">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="cuenta-nombre" className="text-sm font-semibold">Nombre</label>
              <input id="cuenta-nombre" type="text" autoComplete="off" value={nombre} onChange={(e) => setNombre(e.target.value)} className={CAMPO} />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="cuenta-correo" className="text-sm font-semibold">Correo electrónico</label>
              <input id="cuenta-correo" type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} className={CAMPO} />
            </div>
            <div className="flex items-start gap-2 min-h-12">
              <input
                id="cuenta-revisa"
                type="checkbox"
                checked={revisaCuentos}
                onChange={(e) => setRevisaCuentos(e.target.checked)}
                aria-describedby="cuenta-revisa-ayuda"
                className="mt-1 h-5 w-5 cursor-pointer"
              />
              <div className="flex flex-col">
                <label htmlFor="cuenta-revisa" className="text-sm font-semibold cursor-pointer">Revisa cuentos</label>
                <span id="cuenta-revisa-ayuda" className="text-xs text-secondary">Puede aprobar o devolver cuentos de otras docentes</span>
              </div>
            </div>
            <Button type="submit" size="lg" loading={trabajando}>Crear cuenta</Button>
          </form>
        </Hoja>

        <Hoja aria-labelledby="titulo-cuentas">
          <h2 id="titulo-cuentas" className="font-display text-2xl font-semibold text-primary">Cuentas</h2>
          {errorLista && <p role="alert" className="mt-2 text-sm font-semibold text-statusDanger">{errorLista}</p>}
          {usuarios === null && !errorLista && <p className="mt-2 text-sm text-secondary">Cargando cuentas…</p>}
          {usuarios && (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Cuentas del personal</caption>
                <thead>
                  <tr className="text-secondary">
                    <th scope="col" className="py-2 pr-3">Nombre</th>
                    <th scope="col" className="py-2 pr-3">Correo</th>
                    <th scope="col" className="py-2 pr-3">Rol</th>
                    <th scope="col" className="py-2 pr-3">Revisa cuentos</th>
                    <th scope="col" className="py-2 pr-3">Cursos</th>
                    <th scope="col" className="py-2 pr-3">Estado</th>
                    <th scope="col" className="py-2">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {usuarios.map((u) => (
                    <React.Fragment key={u.id}>
                    <tr className="border-t border-borderCustom">
                      <th scope="row" className="py-2.5 pr-3 font-semibold text-primary">{u.nombre}</th>
                      <td className="py-2.5 pr-3">{u.email}</td>
                      <td className="py-2.5 pr-3">{ETIQUETA_ROL[u.rol]}</td>
                      <td className="py-2.5 pr-3">
                        {u.rol === 'admin' ? (
                          <span>Siempre</span>
                        ) : (
                          <button
                            type="button"
                            role="switch"
                            aria-checked={u.revisaCuentos}
                            className={ACCION_FILA}
                            onClick={() => void alternarRevision(u)}
                            aria-label={`Revisa cuentos: ${u.nombre}`}
                          >
                            {u.revisaCuentos ? 'Sí' : 'No'}
                          </button>
                        )}
                      </td>
                      <td className="py-2.5 pr-3">
                        {u.rol === 'admin' ? (
                          <span>Todos</span>
                        ) : (
                          <div className="flex flex-col items-start gap-1">
                            <span className={u.cursoIds.length ? '' : 'text-secondary'}>{nombresDeCursos(u).join(', ') || 'Ninguno'}</span>
                            {u.activo ? (
                              <button
                                type="button"
                                className={ACCION_FILA}
                                aria-expanded={editandoCursos === u.id}
                                onClick={() => setEditandoCursos(editandoCursos === u.id ? null : u.id)}
                                aria-label={`Asignar cursos a ${u.nombre}`}
                              >
                                Asignar cursos
                              </button>
                            ) : (
                              <span className="text-xs text-secondary">Activa la cuenta para asignarle cursos</span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 pr-3">
                        {u.activo ? 'Activa' : 'Desactivada'}
                        {u.debeCambiarClave && <span className="block text-xs text-secondary">Clave temporal pendiente</span>}
                      </td>
                      <td className="py-2.5">
                        {u.id !== miId && (
                          <div className="flex flex-wrap gap-2">
                            <button type="button" className={ACCION_FILA} onClick={() => void restablecer(u)} aria-label={`Restablecer clave de ${u.nombre}`}>
                              Restablecer clave
                            </button>
                            <button type="button" className={ACCION_FILA} onClick={() => void alternarActivo(u)} aria-label={`${u.activo ? 'Desactivar' : 'Activar'} a ${u.nombre}`}>
                              {u.activo ? 'Desactivar' : 'Activar'}
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                    {editandoCursos === u.id && (
                      <tr>
                        <td colSpan={7} className="pb-3">
                          <EditorCursos usuario={u} cursos={cursos} onGuardar={(ids) => guardarCursos(u, ids)} onCancelar={() => setEditandoCursos(null)} />
                        </td>
                      </tr>
                    )}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Hoja>

        {claves.length > 0 && (
          <Hoja aria-labelledby="titulo-claves">
            <h2 id="titulo-claves" className="font-display text-2xl font-semibold text-primary">Claves generadas en esta sesión</h2>
            <ul className="mt-2">
              {claves.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 border-t border-borderCustom text-sm">
                  <span className="font-semibold text-primary">{c.nombre}</span>
                  <span className="text-secondary">{c.email}</span>
                  <span className="text-secondary">{c.rol}</span>
                  <span className="font-mono text-base font-bold tracking-wider">{c.clave}</span>
                </li>
              ))}
            </ul>
          </Hoja>
        )}
      </div>

      <InformeDeClaves claves={claves} />
    </AdminLayout>
  );
};
