<?php

namespace App\Tableros;

/**
 * Qué direcciones se aceptan para imágenes y audios que llegan del navegador. Son las mismas expresiones que usa
 * CuentoGestionController (rutas de la app, ARASAAC y, en imágenes, data:image); se repiten aquí para no tocar ese controlador.
 */
final class UrlsPermitidas
{
    // Rutas de la app (/...) o de ARASAAC. Sin «\»: el navegador lo lee como «/» y «/\otro.sitio» saldría a un tercero.
    public const AUDIO = '#^(/[^/\s\\\\][^\s\\\\]*|https://(api|static)\.arasaac\.org/[^\s\\\\]*)$#';

    // Lo mismo, más los dibujos guardados como data:image.
    public const IMAGEN = '#^(/[^/\s\\\\][^\s\\\\]*|https://(api|static)\.arasaac\.org/[^\s\\\\]*|data:image/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+)$#';
}
