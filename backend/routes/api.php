<?php

use App\Http\Controllers\Api\V1\AudioController;
use App\Http\Controllers\Api\V1\AutenticacionController;
use App\Http\Controllers\Api\V1\CuentoController;
use App\Http\Controllers\Api\V1\CursoController;
use App\Http\Controllers\Api\V1\EstudianteController;
use App\Http\Controllers\Api\V1\UsuarioController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function () {
    Route::post('/auth/login', [AutenticacionController::class, 'login'])->middleware('throttle:login');

    Route::middleware('auth:sanctum')->group(function () {
        Route::get('/user', function (Request $request) {
            return $request->user();
        });
        Route::post('/auth/logout', [AutenticacionController::class, 'logout']);
        Route::post('/auth/cambiar-clave', [AutenticacionController::class, 'cambiarClave'])->middleware('throttle:login');
        Route::middleware(['rol:admin', 'throttle:usuarios'])->group(function () {
            Route::get('/usuarios', [UsuarioController::class, 'index']);
            Route::post('/usuarios', [UsuarioController::class, 'store']);
            Route::post('/usuarios/{usuario}/restablecer-clave', [UsuarioController::class, 'restablecerClave']);
            Route::patch('/usuarios/{usuario}', [UsuarioController::class, 'update']);
        });
        Route::middleware('throttle:estudiantes')->group(function () {
            Route::get('/estudiantes', [EstudianteController::class, 'index'])->middleware('rol:admin,docente,revisor');
            Route::post('/estudiantes', [EstudianteController::class, 'store'])->middleware('rol:admin,docente');
            Route::patch('/estudiantes/{estudiante}', [EstudianteController::class, 'update'])->middleware('rol:admin,docente');

            Route::get('/cursos', [CursoController::class, 'index'])->middleware('rol:admin,docente,revisor');
            Route::get('/cursos/{curso}/calendario', [CursoController::class, 'calendario'])->middleware('rol:admin,docente,revisor');
            Route::middleware('rol:admin,docente')->group(function () {
                Route::post('/cursos', [CursoController::class, 'store']);
                Route::post('/cursos/{curso}/periodos', [CursoController::class, 'crearPeriodo']);
                Route::patch('/periodos/{periodo}', [CursoController::class, 'editarPeriodo']);
                // Piden la contraseña: cupo corto para que no sirvan para adivinarla.
                Route::post('/periodos/{periodo}/cerrar', [CursoController::class, 'cerrarPeriodo'])->middleware('throttle:confirmar-clave');
                Route::post('/periodos/{periodo}/reabrir', [CursoController::class, 'reabrirPeriodo'])->middleware('throttle:confirmar-clave');
                Route::post('/cursos/{curso}/fechas', [CursoController::class, 'crearFecha']);
                Route::delete('/fechas/{fecha}', [CursoController::class, 'borrarFecha']);
            });
        });
        Route::post('/cuentos/generar', [CuentoController::class, 'generar'])->middleware('throttle:cuento-ia');
        Route::post('/cuentos/calentar', [CuentoController::class, 'calentar'])->middleware('throttle:cuento-calentar');
        Route::post('/audio', [AudioController::class, 'store'])->middleware('throttle:audio');
    });
});
