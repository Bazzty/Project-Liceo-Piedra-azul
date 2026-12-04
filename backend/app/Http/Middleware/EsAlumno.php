<?php

namespace App\Http\Middleware;

use App\Models\Estudiante;
use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Solo deja pasar a un estudiante activo con un token de alumno (habilidad `alumno`). */
class EsAlumno
{
    public function handle(Request $request, Closure $next): Response
    {
        /** @var User|Estudiante|null $alumno */
        $alumno = $request->user();

        if (! $alumno instanceof Estudiante || ! $alumno->activo || ! $alumno->tokenCan('alumno')) {
            return response()->json(['message' => 'No tienes permiso para esta acción.'], 403);
        }

        return $next($request);
    }
}
