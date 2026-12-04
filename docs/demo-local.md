# Demo local: notebook + tablet

El Mac sirve la app por la red wifi. El notebook y la tablet la abren en el navegador, sin instalar nada.

## Antes de salir (la noche anterior)

1. Abre Docker Desktop y espera a que diga «Engine running».
2. En la terminal, en la carpeta del proyecto:

   ```bash
   git checkout develop && git pull
   ```

   ```bash
   docker compose up -d --wait
   ```

   El worker aplica solo las migraciones pendientes al arrancar.
3. Comprueba que responde: abre <http://localhost:5173> en el Mac.

## El día de la demo

1. Conecta el Mac, el notebook y la tablet **a la misma red wifi**.
2. Abre Docker Desktop y luego levanta la app (si ya estaba arriba, no hace nada):

   ```bash
   docker compose up -d --wait
   ```

3. Averigua la IP del Mac en esa red:

   ```bash
   ipconfig getifaddr en0
   ```

   Hoy, en la red de la casa, es `192.168.1.141`. **En el liceo será otra:** vuelve a correr el comando.
4. En el notebook y en el iPad, abre en el navegador (Safari o Chrome) cualquiera de estas dos direcciones:
   - **Por nombre (no cambia entre redes):** `http://<nombre-del-Mac>.local:5173`. Hoy: `http://MacBook-Air-de-Bastian.local:5173`.
   - **Por IP:** `http://<IP-del-Mac>:5173`, por ejemplo `http://192.168.1.141:5173`.

   Para que el nombre sea corto (`http://liceo-piedraazul.local:5173`), una sola vez en el Mac:

   ```bash
   sudo scutil --set LocalHostName liceo-piedraazul
   ```

   Guarda la dirección en favoritos o en la pantalla de inicio del iPad (Compartir → «Agregar a pantalla de inicio»).
5. Que el Mac no se duerma mientras dura la demo (déjalo corriendo en una terminal aparte; Ctrl+C lo termina):

   ```bash
   caffeinate -dims
   ```

### Recorrido sugerido

- **Notebook (docente):** «Acceso docente» → panel → Estudiantes → abrir un curso. Ahí se ven el aviso al crear un curso nuevo y la lista que se actualiza sola al agregar un estudiante.
- **Docente → Tarjetas:** imprime o muestra en pantalla el código de un niño.
- **Tablet (estudiante):** escribe los números de la tarjeta → Leer / zona de calma.
- **Actividades → Unidades de «Leer»:** abrir o cerrar unidades y ver el candado en la tablet.

## Si algo falla

| Problema | Qué hacer |
|---|---|
| La tablet no carga la página | Si usas el nombre `.local`, prueba con la IP; en Android el nombre a veces no resuelve. Revisa que esté en la misma wifi y que la IP sea la de hoy. Algunas redes de colegio aíslan los equipos entre sí: usa el hotspot del celular para los tres equipos. |
| macOS pregunta si aceptar conexiones entrantes | Acepta para Docker. |
| La API responde error 500 | `docker compose logs --tail 50 worker` y `docker compose restart worker` (vuelve a migrar). |
| «Demasiados intentos» al ingresar con la tarjeta | Espera un minuto. Las IP locales ya están en `LICEO_IPS` de `backend/.env` (topes amplios). |
| No suena la voz en la tablet | Sube el volumen y saca el modo silencio; la voz es la del sistema de la tablet. |
| Hay que apagar todo | `docker compose down` (los datos quedan guardados). |

## Notas

- La app va por `http` en la IP local: no se instala como PWA ni funciona sin conexión en la tablet. Para la demo no hace falta.
- Los datos de la demo son los de la base local del Mac (2 cursos, 7 estudiantes). Nada de esto toca producción.
