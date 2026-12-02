# Despliegue en producción

Stack: Postgres 16, PHP-FPM (API y cola) y nginx (sirve el frontend compilado). El HTTPS lo pone un proxy o el hosting por delante; nginx escucha en HTTP.

## Requisitos

- Servidor con Docker y Docker Compose v2.
- Un proxy HTTPS que apunte al puerto `WEB_PORT` (por defecto 8080).
- Dominio (aún por definir) para `APP_URL` y `SANCTUM_STATEFUL_DOMAINS`.

## Variables

1. `.env` en la raíz (como `.env.example`): `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD` con una clave fuerte, y opcionalmente `WEB_PORT` y `NOMBRE_CURSO` (p. ej. `"Kínder A"`, aparece en el panel docente; si cambia, hay que reconstruir la imagen web).
2. `backend/.env`: copia `backend/.env.production.example` y reemplaza todo lo que dice `CAMBIAR`. Los `DB_*` deben ser iguales a los de la raíz. `TRUSTED_PROXIES` lista las IP o rangos (separados por coma) desde los que nginx recibe al proxy; sin valor no se confía en ninguno y la IP de cada cliente será la del proxy. No uses `*`: permitiría falsear la IP con `X-Forwarded-For` y esquivar los límites de intentos del ingreso con código. Además del límite por IP, el ingreso con código tiene un tope global de intentos fallidos (300 por hora, devuelve 429); si se supera, solo pueden seguir entrando (con el límite por IP) las IP desde las que hubo un ingreso correcto en los últimos 30 días, es decir las tablets de siempre; las IP desconocidas reciben 429 hasta que pase la hora. Estos archivos no se suben al repositorio.
3. `CODIGO_ACCESO_CLAVE` (en `backend/.env`): clave con que se calcula el hash (HMAC) de los códigos de acceso de las tarjetas de los alumnos. Genérala una sola vez con `php -r 'echo bin2hex(random_bytes(32));'`. Debe ser **secreta** (no se comparte ni se sube al repositorio) y **estable**: si cambia o se pierde, todas las tarjetas impresas dejan de servir y hay que volver a generar los códigos. Inclúyela en el respaldo seguro de los secretos, junto a `APP_KEY`.

## Primera puesta en marcha

```bash
docker compose -f docker-compose.prod.yml up -d --build

# Clave de la app: copia la salida a APP_KEY en backend/.env y reinicia app y worker
docker compose -f docker-compose.prod.yml run --rm app php artisan key:generate --show
docker compose -f docker-compose.prod.yml up -d

# Tablas (solo migraciones hacia adelante)
docker compose -f docker-compose.prod.yml exec app runuser -u www-data -- php artisan migrate --force

# Primer administrador (imprime una clave temporal)
docker compose -f docker-compose.prod.yml exec app runuser -u www-data -- php artisan admin:crear correo@liceo.cl "Nombre Apellido"
```

La migración de contenido y plantilla (`2026_12_02_000001_contenido_de_la_app` y `2026_12_02_000002_plantilla_del_tablero`) se aplica con ese mismo `php artisan migrate --force`, tanto en la primera puesta en marcha como al actualizar. Crea el usuario de sistema `contenido-app@sistema.invalid`, que es dueño del contenido de la app y de la plantilla del tablero: está **inactivo** (no puede iniciar sesión) y **no se debe borrar**, o el contenido pierde a su dueño.

Nunca uses `migrate:fresh` ni `migrate:rollback` en producción: borran datos.

## Entrega de claves al personal

Panel → Cuentas → crear la cuenta → Descargar informe PDF → entregar la clave en mano → la persona debe cambiarla al primer ingreso (el cambio es obligatorio).

## HTTPS

Termina en el proxy o el hosting. Debe reenviar `X-Forwarded-Proto` y `X-Forwarded-For` a nginx. El encabezado HSTS solo tiene efecto una vez que el sitio se sirve por HTTPS. Con `SESSION_SECURE_COOKIE=true` el panel no inicia sesión por HTTP plano.

## Respaldo de Postgres

```bash
docker compose -f docker-compose.prod.yml exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' | gzip > respaldo-$(date +%F).sql.gz
```

Guarda los respaldos fuera del servidor. Restaurar: `gunzip -c respaldo.sql.gz | docker compose -f docker-compose.prod.yml exec -T db sh -c 'psql -U "$POSTGRES_USER" "$POSTGRES_DB"'`. Los audios generados están en el volumen `audio_data` y se pueden regenerar desde el texto.

## Actualizar

```bash
git pull
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml exec app runuser -u www-data -- php artisan migrate --force
```

Haz un respaldo antes de migrar.

## Checklist final

```bash
curl -sI https://DOMINIO/ | grep -iE "^(HTTP|x-content-type|referrer|x-frame|permissions|strict-transport|content-security|server)"
curl -sI https://DOMINIO/assets/<archivo>.js | grep -i cache-control   # immutable
curl -sI https://DOMINIO/sw.js | grep -i cache-control                 # no-cache
```

- [ ] Los seis encabezados aparecen y `Server` no muestra la versión de nginx.
- [ ] `APP_DEBUG=false`; un error de la API no muestra trazas.
- [ ] Postgres sin puerto publicado (`docker compose -f docker-compose.prod.yml ps`).
- [ ] Probar en un navegador que pictogramas de ARASAAC, audio e inicio de sesión funcionan y que la consola no muestra bloqueos de Content-Security-Policy.
