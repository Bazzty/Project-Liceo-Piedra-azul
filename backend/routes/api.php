<?php

use App\Http\Controllers\Api\V1\AudioController;
use App\Http\Controllers\Api\V1\AutenticacionController;
use App\Http\Controllers\Api\V1\CuentoController;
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
        });
        Route::post('/cuentos/generar', [CuentoController::class, 'generar'])->middleware('throttle:cuento-ia');
        Route::post('/cuentos/calentar', [CuentoController::class, 'calentar'])->middleware('throttle:cuento-calentar');
        Route::post('/audio', [AudioController::class, 'store'])->middleware('throttle:audio');
    });
});
