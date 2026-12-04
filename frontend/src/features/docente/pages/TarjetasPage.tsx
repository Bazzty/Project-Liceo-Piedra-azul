import React, { useState } from 'react';
import { Info, Printer } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ROUTES } from '@/app/routes';
import { useAlumnos } from '@/api';
import { generarCodigo, mensajeDeError } from '@/api/docenteServidor';
import { AdminLayout } from '@/features/docente/AdminLayout';
import { EncabezadoPagina, Hoja } from '@/features/docente/components/Hoja';
import { AVISO_DE_CODIGO, CodigoGrande, TarjetaDeAcceso } from '@/features/docente/components/TarjetaDeAcceso';
import { Button, confirmar } from '@/shared/ui';
import type { Alumno } from '@/types';

/**
 * Tarjetas de acceso: el servidor genera el código de cada niño y lo entrega una sola vez. Aquí se ve en ese
 * momento (vista previa de la hoja, 2 × 3 por hoja carta, y para imprimir); después no hay cómo volver a verlo.
 */
export const TarjetasPage: React.FC = () => {
  const alumnos = useAlumnos();
  /** Códigos entregados en esta visita: viven solo en la memoria de la página. */
  const [codigos, setCodigos] = useState<Record<string, string>>({});
  const [ultimo, setUltimo] = useState<{ nombre: string; codigo: string } | null>(null);
  const [trabajando, setTrabajando] = useState<string | 'todos' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const ordenados = [...(alumnos ?? [])].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const lista = ordenados.flatMap((alumno) => (alumno.id && codigos[alumno.id] ? [{ alumno, codigo: codigos[alumno.id] }] : []));

  const generarDe = async (alumno: Alumno) => {
    if (!alumno.id) return;
    const tenia = Boolean(codigos[alumno.id]);
    const aviso = tenia
      ? `Se creará un código nuevo para ${alumno.nombre}. El anterior dejará de funcionar. ¿Continuar?`
      : `Se creará una tarjeta para ${alumno.nombre}. Si ya tenía una, dejará de funcionar. ¿Continuar?`;
    if (!(await confirmar(aviso, { titulo: 'Generar tarjeta', aceptar: 'Generar tarjeta' }))) return;
    setTrabajando(alumno.id);
    setError(null);
    try {
      const codigo = await generarCodigo(alumno.id);
      setCodigos((c) => ({ ...c, [alumno.id as string]: codigo }));
      setUltimo({ nombre: alumno.nombre, codigo });
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo generar el código.'));
    } finally {
      setTrabajando(null);
    }
  };

  const generarTodas = async () => {
    const conId = ordenados.filter((a) => a.id);
    if (conId.length === 0) return;
    if (!(await confirmar(`Se crearán tarjetas nuevas para los ${conId.length} estudiantes del curso. Las tarjetas anteriores dejarán de funcionar. ¿Continuar?`, { titulo: 'Generar tarjetas', aceptar: 'Generar tarjetas' }))) return;
    setTrabajando('todos');
    setError(null);
    setUltimo(null);
    try {
      for (const alumno of conId) {
        const codigo = await generarCodigo(alumno.id as string);
        setCodigos((c) => ({ ...c, [alumno.id as string]: codigo }));
      }
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudieron generar todas las tarjetas.'));
    } finally {
      setTrabajando(null);
    }
  };

  const ocupado = trabajando !== null;

  return (
    <AdminLayout activeSection="tarjetas">
      <div className="print:hidden flex flex-col gap-5">
        <EncabezadoPagina
          etiqueta="Acceso de los estudiantes"
          titulo="Tarjetas de acceso"
          descripcion="Cada niño entra con el código de su tarjeta. Genéralas, imprímelas, recórtalas y entrégalas."
          acciones={
            <div className="flex flex-wrap gap-3">
              <Button size="lg" variant="secondary" onClick={() => void generarTodas()} disabled={ocupado || ordenados.length === 0}>
                {trabajando === 'todos' ? 'Generando tarjetas…' : 'Generar tarjetas de todo el curso'}
              </Button>
              <Button size="lg" onClick={() => window.print()} disabled={lista.length === 0}>
                <Printer className="w-5 h-5" aria-hidden /> Imprimir o guardar PDF
              </Button>
            </div>
          }
        />

        <div className="flex items-start gap-3 rounded-control border border-statusInfo bg-statusInfo-bg px-4 py-3 text-statusInfo">
          <Info className="w-5 h-5 mt-0.5 shrink-0" aria-hidden />
          <p className="text-sm leading-relaxed">
            {AVISO_DE_CODIGO} Por privacidad, la tarjeta lleva solo el <strong>nombre de pila</strong> y el código: sin apellido, foto ni otros datos.
          </p>
        </div>

        {error && (
          <p role="alert" className="rounded-control border border-statusDanger bg-statusDanger-bg px-4 py-3 text-sm font-semibold text-statusDanger">
            {error}
          </p>
        )}
        {ultimo && <CodigoGrande nombre={ultimo.nombre} codigo={ultimo.codigo} />}
      </div>

      {alumnos && alumnos.length === 0 && (
        <p className="print:hidden rounded-card bg-tinte-azul px-5 py-4 text-sm font-medium text-primary">
          Aún no hay estudiantes. <Link to={ROUTES.profesorEstudiantes} className="font-semibold text-brand underline hover:text-brand-hover">Agrégalos en Estudiantes</Link> para crear sus tarjetas.
        </p>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] print:block">
        <section aria-label="Vista previa de la hoja" className="bg-borderCustom rounded-card p-4 flex justify-center print:bg-transparent print:p-0">
          <div className="w-full max-w-[40rem] bg-surface shadow-card p-6 grid grid-cols-2 gap-3.5 content-start print:shadow-none print:max-w-none print:p-0">
            {lista.length === 0 && <p className="col-span-2 print:hidden text-sm text-secondary">Aquí aparecerán las tarjetas que generes.</p>}
            {lista.map(({ alumno, codigo }) => (
              <TarjetaDeAcceso key={alumno.id} nombre={alumno.nombre} codigo={codigo} />
            ))}
          </div>
        </section>

        <Hoja aria-label="Estudiantes del curso" className="print:hidden self-start">
          <h2 className="font-display text-2xl font-semibold text-primary">Estudiantes del curso</h2>
          <p className="text-xs text-secondary">
            {ordenados.length} {ordenados.length === 1 ? 'estudiante' : 'estudiantes'} · {lista.length} {lista.length === 1 ? 'tarjeta generada' : 'tarjetas generadas'} ahora
          </p>
          <ul className="mt-2">
            {ordenados.map((alumno) => {
              const codigo = alumno.id ? codigos[alumno.id] : undefined;
              return (
                <li key={alumno.id} className="flex items-center gap-3 py-2.5 border-t border-borderCustom">
                  <span className="flex-1 font-display text-lg font-semibold text-primary">{alumno.nombre}</span>
                  {codigo && <span className="px-2 py-0.5 rounded-sm bg-statusOk-bg text-statusOk text-xs font-semibold">✓ Generada</span>}
                  <button
                    type="button"
                    onClick={() => void generarDe(alumno)}
                    disabled={ocupado}
                    aria-label={`${codigo ? 'Nueva tarjeta' : 'Generar tarjeta'} de ${alumno.nombre}`}
                    className="min-h-10 px-3 rounded-control border border-borderStrong text-xs font-semibold text-primary cursor-pointer hover:border-brand disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {trabajando === alumno.id ? 'Generando…' : codigo ? 'Nueva tarjeta' : 'Generar tarjeta'}
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-xs leading-relaxed text-secondary">Línea punteada = recortar. Se imprimen 6 tarjetas por hoja carta (2 × 3).</p>
        </Hoja>
      </div>
    </AdminLayout>
  );
};
