import React from 'react';

export interface ClaveGenerada {
  id: string;
  nombre: string;
  email: string;
  rol: string;
  clave: string;
}

const fechaDeEmision = (fecha: Date) =>
  `${String(fecha.getDate()).padStart(2, '0')}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${fecha.getFullYear()}`;

/** Hoja con las claves temporales del personal. Solo se ve al imprimir (el resto del panel se oculta con `print:hidden`). */
export const InformeDeClaves: React.FC<{ claves: ClaveGenerada[]; emitido?: Date }> = ({ claves, emitido = new Date() }) => (
  <section aria-label="Informe de claves" className="hidden print:block text-black">
    <h1 className="font-display text-2xl font-semibold">Leer para Todos · Liceo Piedra Azul — Claves de acceso del personal</h1>
    <p className="mt-1 text-sm">Fecha de emisión: {fechaDeEmision(emitido)}</p>

    <table className="mt-5 w-full border-collapse text-left text-sm">
      <thead>
        <tr className="border-b-2 border-black">
          <th scope="col" className="py-2 pr-3">Nombre</th>
          <th scope="col" className="py-2 pr-3">Correo</th>
          <th scope="col" className="py-2 pr-3">Rol</th>
          <th scope="col" className="py-2">Clave temporal</th>
        </tr>
      </thead>
      <tbody>
        {claves.map((c) => (
          <tr key={c.id} className="border-b border-black break-inside-avoid">
            <td className="py-3 pr-3">{c.nombre}</td>
            <td className="py-3 pr-3">{c.email}</td>
            <td className="py-3 pr-3">{c.rol}</td>
            <td className="py-3 font-mono text-xl font-bold tracking-wider">{c.clave}</td>
          </tr>
        ))}
      </tbody>
    </table>

    <p className="mt-6 text-sm">
      Dirección de ingreso: <strong>{`${window.location.origin}/profesor/login`}</strong>
    </p>
    <p className="mt-2 text-sm">
      Ingresa con tu correo y esta clave temporal. Al primer ingreso deberás crear una contraseña nueva de al menos 10 caracteres.
    </p>
    <p className="mt-6 text-xs font-semibold">Documento confidencial: entregar en mano a cada persona y destruir después de usarlo.</p>
  </section>
);
