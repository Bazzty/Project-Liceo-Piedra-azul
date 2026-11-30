/** Rutas de la aplicación. Única fuente de verdad: no escribir paths a mano en los componentes. */
export const ROUTES = {
  inicio: '/',
  muestra: '/muestra',

  profesorLogin: '/profesor/login',
  profesorPanel: '/profesor/panel',
  profesorEstudiantes: '/profesor/estudiantes',
  profesorCurriculo: '/profesor/curriculo',
  profesorCuentos: '/profesor/cuentos',
  profesorActividades: '/profesor/actividades',
  profesorInforme: (alumnoId: string) => `/profesor/informe/${alumnoId}`,
  profesorTarjetas: '/profesor/tarjetas',
  profesorAula: '/profesor/aula',
  profesorTablero: '/profesor/tablero',
  profesorUsuarios: '/profesor/usuarios',
  profesorCambiarClave: '/profesor/cambiar-clave',

  aulaEspera: '/aula/espera',
  aulaAlumnos: '/aula/alumnos',

  menu: '/menu',
  miCuento: '/mi-cuento',
  misCuentos: '/mis-cuentos',
  miCuentoGuardado: (id: number | string) => `/mis-cuentos/${id}`,
  aprender: '/aprender',
  catalogo: (nivelId: string) => `/aprender/${nivelId}`,
  lectura: (nivelId: string, cuentoId: string) => `/aprender/${nivelId}/${cuentoId}`,
  actividades: (nivelId: string, cuentoId: string) => `/aprender/${nivelId}/${cuentoId}/jugar`,
} as const;
