<?php

use App\Http\Middleware\ClaveVigente;
use App\Http\Middleware\EsAlumno;
use App\Http\Middleware\EsPersonal;
use App\Http\Middleware\EsRol;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        // La API no tiene pantalla de login a la que redirigir: un token ausente es siempre un 401.
        $middleware->redirectGuestsTo(fn () => null);

        // Solo se confía en los proxies declarados en TRUSTED_PROXIES (IP o rangos separados por coma). Sin la variable no se
        // confía en ninguno: un cliente directo no puede falsear su IP con X-Forwarded-For para esquivar los límites de intentos.
        $proxies = trim((string) env('TRUSTED_PROXIES', ''));
        $middleware->trustProxies(at: $proxies === '' ? [] : ($proxies === '*' ? '*' : array_values(array_filter(array_map('trim', explode(',', $proxies))))));

        $middleware->alias(['rol' => EsRol::class, 'clave.vigente' => ClaveVigente::class, 'alumno' => EsAlumno::class, 'personal' => EsPersonal::class]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(fn ($request) => $request->is('api/*') || $request->expectsJson());
    })->create();
