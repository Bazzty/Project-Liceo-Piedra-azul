import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from '@/app/App.tsx'
import '@/index.css'
import '@/styles/theme.css' 
import { seedDatabase } from '@/mocks/seed.ts'
import { sincronizarCuentosPublicados } from '@/api/cuentosServidor'
import { retomarSesionAlumno } from '@/features/acceso/sesionAlumno'
import { iniciarSincronizacion } from '@/sync/colaAlumno'
import { iniciarRefrescoDeDatos } from '@/sync/datosAlumno'
import { retomarSesion, vigilarVencimientoDeSesion } from '@/shared/store/retomarSesion'

// Ejecutar poblamiento inicial de la BD local
// La siembra deja los cuentos base; después se traen los publicados del servidor (sin bloquear el arranque ni fallar sin conexión).
void seedDatabase().then(() => sincronizarCuentosPublicados());
// Si la pestaña ya tenía una sesión del panel (se recargó la página), se retoma sin volver a ingresar.
vigilarVencimientoDeSesion();
void retomarSesion();
// El niño que tenía su sesión abierta en esta tablet sigue donde estaba, y lo que hizo sin conexión se envía en cuanto se puede.
void retomarSesionAlumno();
iniciarSincronizacion();
iniciarRefrescoDeDatos();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
)