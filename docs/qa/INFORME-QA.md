# Informe QA – Leer para Todos (Liceo Piedra Azul)

Revisión inicial: 28-11-2026 · Correcciones: 29-11-2026, historias PLPA-114 (rama `fix/PLPA-114-qa-despliegue`) y PLPA-115 (rama `feature/PLPA-115-revisoras-cuentos`).

## 1. Resumen

- Los hallazgos críticos y altos de la etapa A quedaron corregidos, cada uno con su test.
- El ingreso docente valida contra el servidor (H-06). El rol lo entrega el servidor y la clave temporal se cambia de forma obligatoria.
- Las cuentas del personal las crea un admin desde el panel, y las claves temporales se entregan en un informe PDF (sección 5).
- El build de producción no contiene datos ni cuentas de demostración.
- La app se instala como PWA y funciona sin conexión.
- Existe una configuración de producción con encabezados de seguridad y una guía en `docs/despliegue.md`.
- Tests (al 29-11-2026): backend 181 y frontend 509 en verde, e2e de accesibilidad 4 de 4. Lint y tipos sin errores. Las cifras actuales salen de `make test`.

## 2. Estado de los hallazgos

| ID | Qué pasaba | Sev. | Estado |
|---|---|---|---|
| H-06 | El ingreso docente aceptaba cualquier correo y contraseña | S1 | **Corregido**: valida en el servidor; el rol viene del servidor |
| H-07 | La pantalla del niño tenía un enlace al login docente | S2 | **Se mantiene por decisión del equipo**: el enlace «Acceso docente» sigue en la portada; el panel está protegido por el login del servidor (H-06) |
| H-01 | Al terminar la sesión de aula no salía el aviso | S2 | **Obsoleto**: la sesión de aula (laboratorio) se eliminó en PLPA-117 |
| H-02 | La sesión de aula no vencía al recargar | S2 | **Obsoleto**: la sesión de aula se eliminó en PLPA-117 |
| H-03 | Sin PWA (manifest y service worker) | S2 | **Corregido** |
| H-04 | Sin conexión fallaban los pictogramas, el audio y el osito | S2 | **Corregido**: precache de 436 recursos; ARASAAC y audio generado quedan en caché al usarse |
| H-08 | El bloqueo de 5 intentos se reiniciaba al recargar | S3 | **Corregido** |
| H-09 | En modo casa se podía abrir el mosaico del aula | S3 | **Obsoleto**: el mosaico del aula se eliminó en PLPA-117 |
| H-10 | nginx sin encabezados de seguridad | S3 | **Corregido** en producción (CSP, HSTS, nosniff, frame-ancestors) |
| H-11 | Token en `sessionStorage` | S3 | Se mantiene: vence a las 12 h, se borra al cerrar la pestaña y la CSP impide scripts externos |
| H-12 | Faltaba el favicon | S4 | **Corregido** |
| H-13 | Bundle principal de 799 kB | S4 | **Mejorado**: 566 kB (171 kB gzip); el panel docente se carga por partes |
| H-05 | Con NVDA la app es difícil de usar | S2 | Pendiente: falta el detalle (`INFORME-NVDA.md`) |

## 3. Cómo se verificó

- Pruebas automáticas (`make test`, `npm run lint`, `npx tsc -b`, `npm run test:e2e`).
- Pruebas manuales en el navegador, con la app en desarrollo:
  - una clave errónea muestra "Correo o contraseña incorrectos.";
  - la clave temporal obliga a cambiarla;
  - el admin crea dos cuentas, y el informe muestra dos filas;
  - ninguna clave queda en el almacenamiento del navegador.
- Con el stack de producción levantado aparte (`docker-compose.prod.yml`):
  - `curl -I` muestra los encabezados de seguridad, y `/.env` responde 403;
  - con Playwright, con la conexión cortada, cargan la portada, el osito, los pictogramas, un audio y el login;
  - recorriendo 8 pantallas del panel no hubo bloqueos de CSP y cargaron 38 recursos de ARASAAC.
- `grep` sobre `dist/` sin códigos ni alumnos de demostración.

## 4. Antes de entregar

### Hecho
- [x] Login docente contra el servidor, con roles admin, docente y revisor.
- [x] Cuentas del personal creadas por un admin, con cambio de clave obligatorio y registro en `audit_logs` (sin la clave).
- [x] Mosaico del aula cerrado al modo casa.
- [x] Sin cuentas de demostración (botón, `VITE_DEMO_*`, `prof-1`/`rev-1`, `DocenteDemoSeeder`, `DEMO_DOCENTE_CLAVE`).
- [x] Sin datos de demostración en producción: alumnos, tarjetas, tareas, el panel "Probar con una tarjeta" y las etiquetas. En desarrollo se activan con `VITE_DATOS_DEMO=true`.
- [x] PWA y modo sin conexión.
- [x] Estudiantes, cursos por año y semestres en el servidor (PLPA-114).
- [x] Sin rol «revisor»: el admin activa el permiso «Revisa cuentos» en cuentas docentes. Nadie aprueba su propio cuento (403 en el servidor) (PLPA-115).
- [x] Cuentos de las docentes en el servidor, con su revisión registrada en `validaciones`. Las tablets de los niños reciben los publicados desde `GET /api/v1/cuentos/publicados` y los guardan para usarlos sin conexión (PLPA-115).
- [x] Configuración de producción: `APP_DEBUG=false`, `TRUSTED_PROXIES`, encabezados de seguridad y cookies seguras.

### Pendiente
- [ ] Definir el dominio y el HTTPS en el proxy del hosting (ver `docs/despliegue.md`).
- [ ] Probar sin conexión en iPhone y en las tablets reales (requiere HTTPS).
- [ ] Repetir las pruebas manuales en el dominio final.
- [x] **Etapa B**: progreso de los niños, tarjetas y códigos (HMAC en el servidor, con límite de intentos), tareas asignadas, tablero de comunicación y actividades de palabras creadas por la docente, en el servidor (PLPA-117). Solo «Mi cuento» sigue en cada tablet.
- [ ] Normalizar el contenido de los cuentos en `cuento_paginas` y `pagina_palabras` (hoy va como JSON en `cuentos.contenido`).
- [ ] Validar con el equipo PIE los objetivos de «Cobertura curricular». Sigue marcada como propuesta por verificar; ahora el PIE (docentes con «Revisa cuentos») o el admin la corrigen desde el panel y cada cambio queda en la auditoría.
- [ ] Cómo ve el apoderado el progreso de su hijo (decisión pendiente).
- [ ] Documentos de privacidad: política y consentimiento del apoderado (Ley 19.628 / 21.719). El borrado a petición ya existe (ver `docs/legal-y-privacidad.md`).
- [ ] H-05 (NVDA).

## 5. Entrega de claves a las profesoras

1. En el servidor, crear el primer admin: `php artisan admin:crear correo "Nombre"`. La clave se muestra una sola vez.
2. El admin entra y cambia su clave temporal.
3. En Panel → **Cuentas**, crea cada cuenta (docente o revisor).
4. Pulsa **Descargar informe de claves (PDF)** y elige "Guardar como PDF". El informe trae el nombre, el correo, el rol, la clave temporal y la dirección de ingreso. Las claves no se guardan en ningún lado: si se pierden, hay que restablecerlas.
5. Entrega el informe en mano y destrúyelo después. Al primer ingreso, cada persona debe crear su propia contraseña de al menos 10 caracteres.

## 6. Observaciones

- **Recarga del panel docente:** resuelto. Al recargar, la sesión se retoma desde el token de la pestaña (`GET /user`); al cerrar la pestaña hay que volver a ingresar. El middleware `clave.vigente` cierra la API a cuentas con contraseña temporal sin cambiar.
- **`config/scribe.php`:** depende de un paquete de desarrollo y rompe `composer install --no-dev`. La imagen de producción lo quita. La solución de fondo es mover scribe a `require` o proteger ese archivo.
- **Navegador integrado del editor:** no soporta service workers. La prueba sin conexión se hizo con Chromium vía Playwright.

## 7. Cómo repetir el QA

`make test`, `make test-web`, `make test-api`; en frontend `npm test`, `npm run lint`, `npx tsc -b`, `npm run test:e2e`. Producción local: ver `docs/despliegue.md`.
