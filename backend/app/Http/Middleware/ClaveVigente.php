<?php

namespace App\Http\Middleware;

use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Cierra la API a una cuenta con contraseña temporal sin cambiar (403), aunque traiga un token válido.
 * (Las cuentas desactivadas ya las rechaza Sanctum en AppServiceProvider.)
 * La pantalla del panel ya lo impide, pero la regla vive aquí para que no dependa del navegador.
 * Quedan libres solo las rutas para saber quién es, cambiar la clave y salir.
 */
class ClaveVigente
{
    private const LIBRES = ['api/v1/user', 'api/v1/auth/cambiar-clave', 'api/v1/auth/logout'];

    public function handle(Request $request, Closure $next): Response
    {
        $usuario = $request->user();

        // Un alumno no tiene contraseña: la regla no le aplica (EsRol, EsPersonal o EsAlumno deciden).
        if ($usuario instanceof User && $usuario->debe_cambiar_clave && ! $request->is(...self::LIBRES)) {
            return response()->json(['message' => 'Cambia tu contraseña temporal antes de continuar.'], 403);
        }

        return $next($request);
    }
}
