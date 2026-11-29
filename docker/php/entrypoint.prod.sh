#!/bin/sh
# Arranque de producción: prepara permisos y cachés de Laravel y entrega el control al comando.
set -e
cd /var/www/html

mkdir -p storage/framework/cache storage/framework/sessions storage/framework/views storage/logs public/audio-generado bootstrap/cache
chown -R www-data:www-data storage public/audio-generado bootstrap/cache

# Las cachés leen el entorno de este contenedor (env_file), por eso se generan aquí y no al construir la imagen.
runuser -u www-data -- php artisan config:cache
runuser -u www-data -- php artisan route:cache
runuser -u www-data -- php artisan view:cache

# php-fpm arranca como root y sus procesos hijos como www-data; el resto de comandos (cola) corre como www-data.
if [ "$1" = "php-fpm" ]; then
    exec docker-php-entrypoint "$@"
fi
exec runuser -u www-data -- "$@"
