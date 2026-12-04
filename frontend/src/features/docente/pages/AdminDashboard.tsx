import React from 'react';
import { AdminLayout } from '@/features/docente/AdminLayout';
import { ResumenCurso } from '@/features/docente/components/ResumenCurso';

/** Resumen del curso (primera pantalla del panel docente). */
export const AdminDashboard: React.FC = () => (
  <AdminLayout activeSection="dashboard">
    <ResumenCurso />
  </AdminLayout>
);
