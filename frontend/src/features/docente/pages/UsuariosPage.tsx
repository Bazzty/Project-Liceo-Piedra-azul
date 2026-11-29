import React from 'react';
import { AdminLayout } from '@/features/docente/AdminLayout';

/** Cuentas del personal (solo administración). Pantalla provisoria: la lista y el alta llegan en otro paso. */
export const UsuariosPage: React.FC = () => (
  <AdminLayout activeSection="usuarios">
    <h1 className="font-display text-3xl font-semibold tracking-tight">Cuentas del personal</h1>
  </AdminLayout>
);
