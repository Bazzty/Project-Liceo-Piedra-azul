<?php

use App\Http\Controllers\Api\V1\AlumnoAccesoController;
use App\Models\Estudiante;
use App\Models\Ingreso;
use Illuminate\Console\Scheduling\Event;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Testing\RefreshDatabase;

require_once __DIR__.'/Api/ayudasActividad.php';

uses(RefreshDatabase::class);

function tareaProgramada(string $nombre): Event
{
    $evento = collect(app(Schedule::class)->events())->first(fn (Event $e) => $e->description === $nombre || str_contains($e->command ?? '', $nombre));
    expect($evento)->not->toBeNull("No está programada: {$nombre}");

    return $evento;
}

it('programa la limpieza de tokens vencidos y de la cola', function () {
    foreach (['sanctum:prune-expired', 'queue:prune-failed', 'queue:prune-batches', 'cerrar-ingresos-abandonados'] as $tarea) {
        tareaProgramada($tarea);
    }
});

it('cierra los ingresos que quedaron abiertos más de 8 horas, y no toca los recientes', function () {
    [, , $luz] = actEscenario();
    $viejo = Ingreso::where('estudiante_id', $luz->id)->firstOrFail();
    $viejo->forceFill(['inicio_at' => now()->subHours(10)])->save();
    $reciente = AlumnoAccesoController::abrirIngreso(Estudiante::findOrFail($luz->id), 'casa')['ingreso_id'];

    tareaProgramada('cerrar-ingresos-abandonados')->run(app());

    expect($viejo->refresh()->fin_at?->equalTo($viejo->inicio_at->copy()->addHours(8)))->toBeTrue()
        ->and(Ingreso::findOrFail($reciente)->fin_at)->toBeNull();
});
