<?php

use App\Http\Controllers\Api\V1\NivelController;
use App\Http\Controllers\Api\V1\PictogramaController;
use App\Http\Controllers\Api\V1\TableroController;
use Illuminate\Support\Facades\Route;

// Se carga dentro del grupo v1 de routes/api.php.

// Niveles de lectura: sin sesión, como el catálogo de cuentos.
Route::get('/niveles', [NivelController::class, 'index'])->middleware('throttle:cuentos-publicos');

// El niño recibe su tablero (o la plantilla general): solo un token de alumno.
Route::middleware(['auth:sanctum', 'alumno', 'throttle:alumno'])->group(function () {
    Route::get('/alumno/tablero', [TableroController::class, 'delAlumno']);
});

Route::middleware(['auth:sanctum', 'clave.vigente'])->group(function () {
    Route::middleware(['rol:admin,docente', 'throttle:estudiantes'])->group(function () {
        Route::get('/estudiantes/{estudiante}/tablero', [TableroController::class, 'delEstudiante'])->whereUlid('estudiante');
        Route::put('/estudiantes/{estudiante}/tablero', [TableroController::class, 'guardarDelEstudiante'])->whereUlid('estudiante');
        Route::delete('/estudiantes/{estudiante}/tablero', [TableroController::class, 'restablecerDelEstudiante'])->whereUlid('estudiante');
        Route::get('/tableros/plantilla', [TableroController::class, 'plantillaGeneral']);

        Route::get('/pictogramas', [PictogramaController::class, 'index']);
        Route::post('/pictogramas', [PictogramaController::class, 'store']);
    });

    // Cambiar la plantilla general afecta a todos los niños sin tablero propio: solo el admin.
    Route::put('/tableros/plantilla', [TableroController::class, 'guardarPlantilla'])->middleware(['rol:admin', 'throttle:estudiantes']);
});
