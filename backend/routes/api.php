<?php

use App\Http\Controllers\Api\V1\AlumnoAccesoController;
use App\Http\Controllers\Api\V1\AlumnoOsitoController;
use App\Http\Controllers\Api\V1\AudioController;
use App\Http\Controllers\Api\V1\AutenticacionController;
use App\Http\Controllers\Api\V1\CuentoController;
use App\Http\Controllers\Api\V1\CuentoGestionController;
use App\Http\Controllers\Api\V1\CurriculoController;
use App\Http\Controllers\Api\V1\CursoController;
use App\Http\Controllers\Api\V1\DibujoController;
use App\Http\Controllers\Api\V1\EstudianteController;
use App\Http\Controllers\Api\V1\SesionAulaController;
use App\Http\Controllers\Api\V1\TemaController;
use App\Http\Controllers\Api\V1\UsuarioController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function () {
    Route::post('/auth/login', [AutenticacionController::class, 'login'])->middleware('throttle:login');

    // Catálogo de las tablets de los niños: sin sesión.
    Route::get('/cuentos/publicados', [CuentoGestionController::class, 'publicados'])->middleware('throttle:cuentos-publicos');

    // El niño entra con el código de su tarjeta, sin sesión de docente.
    Route::post('/alumno/login', [AlumnoAccesoController::class, 'login'])->middleware('throttle:alumno-login');

    // Rutas del alumno: solo un token de alumno (los de personal reciben 403).
    Route::middleware(['auth:sanctum', 'alumno', 'throttle:alumno'])->group(function () {
        Route::get('/alumno/yo', [AlumnoAccesoController::class, 'yo']);
        Route::put('/alumno/osito', [AlumnoOsitoController::class, 'guardar']);
        Route::get('/alumno/dibujos', [DibujoController::class, 'index']);
        Route::post('/alumno/dibujos', [DibujoController::class, 'store']);
        Route::delete('/alumno/dibujos/{dibujo}', [DibujoController::class, 'destroy'])->whereUlid('dibujo');
        Route::post('/alumno/salir', [AlumnoAccesoController::class, 'salir']);
    });

    Route::middleware(['auth:sanctum', 'clave.vigente'])->group(function () {
        // Al recargar el panel, la app pregunta con su token quién es la docente.
        Route::get('/user', [AutenticacionController::class, 'yo'])->middleware('personal');
        Route::post('/auth/logout', [AutenticacionController::class, 'logout'])->middleware('personal');
        Route::post('/auth/cambiar-clave', [AutenticacionController::class, 'cambiarClave'])->middleware(['personal', 'throttle:login']);
        Route::middleware(['rol:admin', 'throttle:usuarios'])->group(function () {
            Route::get('/usuarios', [UsuarioController::class, 'index']);
            Route::post('/usuarios', [UsuarioController::class, 'store']);
            Route::post('/usuarios/{usuario}/restablecer-clave', [UsuarioController::class, 'restablecerClave']);
            Route::patch('/usuarios/{usuario}', [UsuarioController::class, 'update']);
            Route::put('/usuarios/{usuario}/cursos', [UsuarioController::class, 'asignarCursos']);
        });
        Route::middleware('throttle:estudiantes')->group(function () {
            Route::get('/estudiantes', [EstudianteController::class, 'index'])->middleware('rol:admin,docente');
            Route::post('/estudiantes', [EstudianteController::class, 'store'])->middleware('rol:admin,docente');
            Route::patch('/estudiantes/{estudiante}', [EstudianteController::class, 'update'])->middleware('rol:admin,docente');
            Route::get('/estudiantes/{estudiante}/dibujos', [DibujoController::class, 'delEstudiante'])->middleware('rol:admin,docente')->whereUlid('estudiante');
            Route::post('/estudiantes/{estudiante}/codigo', [EstudianteController::class, 'codigo'])->middleware('rol:admin,docente');

            Route::get('/cursos', [CursoController::class, 'index'])->middleware('rol:admin,docente');
            Route::get('/cursos/{curso}/calendario', [CursoController::class, 'calendario'])->middleware('rol:admin,docente');
            Route::middleware('rol:admin,docente')->group(function () {
                Route::post('/cursos', [CursoController::class, 'store']);
                Route::post('/cursos/{curso}/periodos', [CursoController::class, 'crearPeriodo']);
                Route::patch('/periodos/{periodo}', [CursoController::class, 'editarPeriodo']);
                // Piden la contraseña: cupo corto para que no sirvan para adivinarla.
                Route::post('/periodos/{periodo}/cerrar', [CursoController::class, 'cerrarPeriodo'])->middleware('throttle:confirmar-clave');
                Route::post('/periodos/{periodo}/reabrir', [CursoController::class, 'reabrirPeriodo'])->middleware('throttle:confirmar-clave');
                Route::post('/cursos/{curso}/sesion-aula', [SesionAulaController::class, 'abrir']);
                Route::get('/cursos/{curso}/sesion-aula', [SesionAulaController::class, 'vigente']);
                Route::post('/sesiones-aula/{sesion}/ingresos', [SesionAulaController::class, 'ingreso']);
                Route::post('/sesiones-aula/{sesion}/cerrar', [SesionAulaController::class, 'cerrar']);
                Route::post('/cursos/{curso}/fechas', [CursoController::class, 'crearFecha']);
                Route::delete('/fechas/{fecha}', [CursoController::class, 'borrarFecha']);
            });
        });
        Route::get('/temas', [TemaController::class, 'index'])->middleware(['personal', 'throttle:cuentos']);
        Route::middleware(['rol:admin,docente', 'throttle:cuentos'])->group(function () {
            Route::get('/cuentos', [CuentoGestionController::class, 'index']);
            Route::post('/cuentos', [CuentoGestionController::class, 'store']);
            Route::patch('/cuentos/{cuento}', [CuentoGestionController::class, 'update'])->whereUlid('cuento');
            Route::delete('/cuentos/{cuento}', [CuentoGestionController::class, 'destroy'])->whereUlid('cuento');
            Route::post('/cuentos/{cuento}/enviar', [CuentoGestionController::class, 'enviar'])->whereUlid('cuento');
            Route::post('/cuentos/{cuento}/aprobar', [CuentoGestionController::class, 'aprobar'])->whereUlid('cuento');
            Route::post('/cuentos/{cuento}/devolver', [CuentoGestionController::class, 'devolver'])->whereUlid('cuento');
            Route::post('/cuentos/{cuento}/editar', [CuentoGestionController::class, 'editar'])->whereUlid('cuento');

            // Cobertura curricular: editar exige además el permiso de revisión (lo revisa el controlador).
            Route::get('/curriculo', [CurriculoController::class, 'index']);
            Route::patch('/curriculo/{eje}', [CurriculoController::class, 'update'])->where('eje', '[a-z0-9-]{1,40}');
        });
        Route::post('/cuentos/generar', [CuentoController::class, 'generar'])->middleware(['personal', 'throttle:cuento-ia']);
        Route::post('/cuentos/calentar', [CuentoController::class, 'calentar'])->middleware(['personal', 'throttle:cuento-calentar']);
        Route::post('/audio', [AudioController::class, 'store'])->middleware(['personal', 'throttle:audio']);
    });

    // Actividad del alumno, tareas y tablero: cada área en su archivo.
    require __DIR__.'/api/actividad.php';
    require __DIR__.'/api/tablero.php';
});
