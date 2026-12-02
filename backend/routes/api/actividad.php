<?php

use App\Http\Controllers\Api\V1\ActividadController;
use App\Http\Controllers\Api\V1\AlumnoActividadController;
use App\Http\Controllers\Api\V1\TareaController;
use Illuminate\Support\Facades\Route;

// Se carga dentro del grupo v1 de routes/api.php.

// La app del niño envía lo que hizo y lee su progreso y sus tareas: solo un token de alumno (el personal recibe 403).
Route::middleware(['auth:sanctum', 'alumno', 'throttle:alumno'])->group(function () {
    Route::post('/alumno/registros', [AlumnoActividadController::class, 'registrar']);
    Route::get('/alumno/progresos', [AlumnoActividadController::class, 'progresos']);
    Route::get('/alumno/tareas', [AlumnoActividadController::class, 'tareas']);
});

// Panel docente: tareas y actividad de sus cursos (admin ve todos). Un token de alumno recibe 403.
Route::middleware(['auth:sanctum', 'clave.vigente', 'rol:admin,docente', 'throttle:estudiantes'])->group(function () {
    Route::get('/cursos/{curso}/tareas', [TareaController::class, 'index'])->whereUlid('curso');
    Route::post('/cursos/{curso}/tareas', [TareaController::class, 'store'])->whereUlid('curso');
    Route::delete('/tareas/{tarea}', [TareaController::class, 'destroy'])->whereUlid('tarea');
    Route::get('/cursos/{curso}/resumen', [ActividadController::class, 'resumen'])->whereUlid('curso');
    Route::get('/estudiantes/{estudiante}/actividad', [ActividadController::class, 'estudiante'])->whereUlid('estudiante');
});
