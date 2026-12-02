import React, { useState } from 'react';
import { Sparkles } from 'lucide-react';
import type { Alumno } from '@/types';
import { MainLayout } from '@/app/layouts/MainLayout';
import { useAuthStore } from '@/shared/store/useAuthStore';
import { useAlumnos } from '@/api';
import { entrarDesdeAula, sesionAulaVigente } from '@/api/alumno';
import { useNavigate } from 'react-router-dom';
import { ROUTES } from '@/app/routes';
import { entrarComoAlumno } from '@/features/acceso/sesionAlumno';
import { useCursoStore } from '@/features/docente/useCursoStore';
import { useHablar } from '@/shared/hooks/useHablar';

const BASE = import.meta.env.BASE_URL || '/';

const SIN_CONEXION = 'No pude entrar. Pide ayuda a tu profe.';

export const MosaicoAlumnos: React.FC = () => {
  const alumnos = useAlumnos();
  const sesionAula = useAuthStore((s) => s.sesionAula);
  const desactivarSesionAula = useAuthStore((s) => s.desactivarSesionAula);
  const cursoId = useCursoStore((s) => s.cursoId);
  const navigate = useNavigate();
  const hablar = useHablar();
  const [entrando, setEntrando] = useState<string | null>(null);
  const [avisoDeError, setAvisoDeError] = useState(false);

  /** La clase aún no empieza (o ya terminó en el servidor): se dice y se vuelve a la espera. */
  const claseNoEmpieza = () => {
    desactivarSesionAula();
    hablar('La clase aún no empieza');
    navigate(ROUTES.aulaEspera);
  };

  const handleStudentClick = async (id: string) => {
    if (entrando) return;
    setEntrando(id);
    setAvisoDeError(false);
    try {
      // La clase que este computador conoce; si no la guardó (p. ej. se abrió en otra pestaña), se le pregunta al servidor.
      let sesionId = sesionAula?.id;
      if (!sesionId && cursoId) {
        const vigente = await sesionAulaVigente(cursoId);
        sesionId = vigente.ok ? vigente.sesion?.id : undefined;
        if (!vigente.ok) {
          setAvisoDeError(true);
          hablar(SIN_CONEXION);
          return;
        }
      }
      if (!sesionId) return claseNoEmpieza();

      const r = await entrarDesdeAula(sesionId, id);
      if (r.ok) {
        // Aplica el color y la voz de este alumno y trae lo suyo del servidor
        await entrarComoAlumno(r, 'aula');
        navigate(ROUTES.menu);
      } else if (r.motivo === 'sin-sesion') {
        claseNoEmpieza();
      } else {
        setAvisoDeError(true);
        hablar(SIN_CONEXION);
      }
    } finally {
      setEntrando(null);
    }
  };

  return (
    <MainLayout allowScroll={true}>
      <div className="flex flex-col gap-8 w-full max-w-5xl mx-auto py-8 px-4 items-center justify-center h-full">
        
        {/* Encabezado Directo para Niños */}
        <div className="flex flex-col items-center text-center gap-2 bg-surface/90 backdrop-blur-md p-6 rounded-3xl shadow-xl border-4 border-borderCustom w-full">
          <div className="flex items-center gap-2 bg-brand/10 text-brand px-4 py-1.5 rounded-full text-xs font-black uppercase tracking-wider border border-brand/30">
            <Sparkles className="w-4 h-4 animate-pulse" />
            <span>SALA DE CLASES</span>
          </div>
          
          <h2 className="text-3xl sm:text-4xl font-black text-primary tracking-tight">
            ¿Quién eres hoy?
          </h2>
          
          <p className="text-secondary text-base font-medium">
            Toca tu foto para comenzar
          </p>
        </div>

        {avisoDeError && (
          <p role="alert" className="flex items-center justify-center gap-3 text-center text-lg font-extrabold text-statusWarn bg-statusWarn-bg border-2 border-statusWarn rounded-control px-4 py-2">
            <img src={`${BASE}pictogramas/arasaac/ayuda.png`.replace(/\/\//g, '/')} alt="Una mano que pide ayuda" className="w-14 h-14 object-contain bg-white rounded-control p-1" />
            {SIN_CONEXION}
          </p>
        )}

        {alumnos && alumnos.length === 0 && (
          <p className="text-center text-lg font-semibold text-secondary">Aún no hay estudiantes. La docente puede agregarlos.</p>
        )}

        {/* Mosaico de Estudiantes */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-6 w-full">
          {alumnos?.map((a: Alumno) => (
            <button
              type="button"
              key={a.id}
              onClick={() => a.id && handleStudentClick(a.id)}
              disabled={entrando !== null}
              className="bg-surface rounded-3xl border-4 border-borderCustom p-5 shadow-xl hover:border-brand hover:scale-105 active:scale-95 transition-all flex flex-col items-center gap-3 cursor-pointer group"
            >
              <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-brand/10 border-4 border-brand/30 overflow-hidden flex items-center justify-center shadow-inner group-hover:border-brand transition-colors">
                {a.avatarUrl ? (
                  <img src={a.avatarUrl} alt={a.nombre} className="w-full h-full object-cover" />
                ) : (
                  <span className="text-4xl font-black text-brand">
                    {a.nombre.charAt(0).toUpperCase()}
                  </span>
                )}
              </div>

              <span className="text-lg font-black text-primary group-hover:text-brand transition-colors tracking-wide">
                {a.nombre}
              </span>
            </button>
          ))}
        </div>

      </div>
    </MainLayout>
  );
};