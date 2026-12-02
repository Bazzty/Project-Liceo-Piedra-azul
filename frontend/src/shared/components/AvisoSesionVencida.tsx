import React, { useEffect } from 'react';
import { Leaf } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ROUTES } from '@/app/routes';
import { OsoBurbuja } from '@/shared/components/OsoBurbuja';
import { terminarSesionDelAlumno } from '@/sync/terminarSesionDelAlumno';
import { useAuthStore } from '@/shared/store/useAuthStore';
import { Modal } from '@/shared/ui';

/**
 * Fin de la sesión de aula (1,5 h) en la pantalla del niño: revisa el vencimiento, avisa con voz y osito
 * (casi sin texto) y, al tocar el botón, cierra la sesión del niño y vuelve al mosaico de la docente.
 */
export const AvisoSesionVencida: React.FC = () => {
  const navigate = useNavigate();
  const vencida = useAuthStore((s) => s.isSessionExpiredModalOpen);
  const supervision = useAuthStore((s) => s.supervision);

  useEffect(() => {
    const id = setInterval(() => {
      const { checkSessionTimeout, checkClassroomStatus } = useAuthStore.getState();
      checkSessionTimeout();
      checkClassroomStatus();
    }, 5000);
    return () => clearInterval(id);
  }, []);

  if (!vencida || supervision) return null;

  const terminar = () => {
    useAuthStore.getState().closeSessionExpiredModal();
    // Cierra de verdad al niño (token, ingreso y servidor): si no, una recarga lo devolvería al menú.
    terminarSesionDelAlumno();
    navigate(ROUTES.aulaAlumnos);
  };

  return (
    <Modal isOpen onClose={terminar} title="Descansemos" size="md">
      <div data-barrido-esperar className="flex flex-col items-center gap-6 text-center">
        <OsoBurbuja mensaje="Descansemos un momento." clave="descansemos" size="md" hablarAlAparecer />
        <button
          type="button"
          onClick={terminar}
          aria-label="Terminar y descansar"
          data-autofoco
          className="w-28 h-28 sm:w-36 sm:h-36 rounded-full bg-accent text-onAccent border-4 border-borderStrong flex items-center justify-center cursor-pointer active:scale-95 transition-transform shadow-card"
        >
          <Leaf className="w-14 h-14 sm:w-20 sm:h-20" aria-hidden />
        </button>
      </div>
    </Modal>
  );
};
