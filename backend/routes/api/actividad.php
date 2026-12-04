<?php

use App\Http\Controllers\Api\V1\ActividadController;
use App\Http\Controllers\Api\V1\AlumnoActividadController;
use App\Http\Controllers\Api\V1\ConductaController;
use App\Http\Controllers\Api\V1\TareaController;
use Illuminate\Support\Facades\Route;

// Se carga dentro del grupo v1 de routes/api.php.

// La app del niño envía lo que hizo y lee su progreso y sus tareas: solo un token de alumno (el personal recibe 403).
Route::middleware(['auth:sanctum', 'alumno', 'throttle:alumno'])->group(function () {
    Route::post('/alumno/registros', [AlumnoActividadController::class, 'registrar']);
    Route::get('/alumno/progresos', [AlumnoActividadController::class, 'progresos']);
    Route::get('/alumno/tareas', [AlumnoActividadController::class, 'tareas']);
    Route::get('/alumno/reconocimientos', [ConductaController::class, 'delAlumno']);
});

// Panel docente: tareas y actividad de sus cursos (admin ve todos). Un token de alumno recibe 403.
Route::middleware(['auth:sanctum', 'clave.vigente', 'rol:admin,docente', 'throttle:estudiantes'])->group(function () {
    Route::get('/cursos/{curso}/tareas', [TareaController::class, 'index'])->whereUlid('curso');
    Route::post('/cursos/{curso}/tareas', [TareaController::class, 'store'])->whereUlid('curso');
    Route::delete('/tareas/{tarea}', [TareaController::class, 'destroy'])->whereUlid('tarea');
    Route::get('/cursos/{curso}/resumen', [ActividadController::class, 'resumen'])->whereUlid('curso');
    Route::get('/estudiantes/{estudiante}/actividad', [ActividadController::class, 'estudiante'])->whereUlid('estudiante');

    // Pausas, registro de conducta (privado) y reconocimientos: lo escribe y lo ve solo el personal.
    Route::put('/estudiantes/{estudiante}/pausas', [ConductaController::class, 'pausas'])->whereUlid('estudiante');
    Route::get('/estudiantes/{estudiante}/conducta', [ConductaController::class, 'conductaIndex'])->whereUlid('estudiante');
    Route::post('/estudiantes/{estudiante}/conducta', [ConductaController::class, 'conductaStore'])->whereUlid('estudiante');
    Route::delete('/conducta/{registro}', [ConductaController::class, 'conductaDestroy'])->whereUlid('registro');
    Route::get('/estudiantes/{estudiante}/reconocimientos', [ConductaController::class, 'reconocimientosIndex'])->whereUlid('estudiante');
    Route::post('/estudiantes/{estudiante}/reconocimientos', [ConductaController::class, 'reconocimientosStore'])->whereUlid('estudiante');
    Route::delete('/reconocimientos/{reconocimiento}', [ConductaController::class, 'reconocimientosDestroy'])->whereUlid('reconocimiento');
});
