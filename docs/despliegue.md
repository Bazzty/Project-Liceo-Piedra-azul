# Despliegue en producción

Stack: Postgres 16, PHP-FPM (API y cola) y nginx (sirve el frontend compilado). El HTTPS lo pone un proxy o el hosting por delante; nginx escucha en HTTP.

## Requisitos

- Servidor con Docker y Docker Compose v2.
- Un proxy HTTPS que apunte al puerto `WEB_PORT` (por defecto 8080).
- Dominio (aún por definir) para `APP_URL` y `SANCTUM_STATEFUL_DOMAINS`.

## Variables

1. `.env` en la raíz (como `.env.example`): `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD` con una clave fuerte, y opcionalmente `WEB_PORT` y `NOMBRE_CURSO` (p. ej. `"Kínder A"`, aparece en el panel docente; si cambia, hay que reconstruir la imagen web).
2. `backend/.env`: copia `backend/.env.production.example` y reemplaza todo lo que dice `CAMBIAR`. Los `DB_*` deben ser iguales a los de la raíz. Si el proxy está en el mismo servidor, restringe `TRUSTED_PROXIES` a su IP. Estos archivos no se suben al repositorio.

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
