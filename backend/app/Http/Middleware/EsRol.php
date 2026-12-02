<?php

namespace App\Http\Middleware;

use App\Models\Estudiante;
use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Uso: `rol:admin` o `rol:admin,docente` (basta con uno de los roles). */
class EsRol
{
    public function handle(Request $request, Closure $next, string ...$roles): Response
    {
        /** @var User|Estudiante|null $usuario */
        $usuario = $request->user();

        if (! $usuario) {
            return response()->json(['message' => 'No has iniciado sesión.'], 401);
        }

        if (! $usuario instanceof User || ! in_array($usuario->rol, $roles, true)) {
            return response()->json(['message' => 'No tienes permiso para esta acción.'], 403);
        }

        return $next($request);
    }
}
