<?php

use App\Models\Curso;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

function cursoConDocente(string $nombre = 'Kínder A'): array
{
    $docente = User::factory()->create(['rol' => 'docente']);
    $curso = Curso::create(['nombre' => $nombre, 'anio' => 2026, 'docente_id' => $docente->id]);

    return [$docente, $curso];
}

it('un curso nuevo trae solo la unidad 1 abierta', function () {
    [$docente, $curso] = cursoConDocente();
    Sanctum::actingAs($docente);

    expect($curso->fresh()->unidades_abiertas)->toBe(['u1']);
    $this->getJson('/api/v1/cursos')->assertOk()->assertJsonPath('0.unidades_abiertas', ['u1']);
});

it('los cursos que ya existían al migrar quedan con todas las unidades abiertas; los nuevos, con la 1', function () {
    $migracion = require database_path('migrations/2026_12_09_000001_add_unidades_abiertas_to_cursos.php');
    $migracion->down();
    $docente = User::factory()->create(['rol' => 'docente']);
    $viejoId = (string) Illuminate\Support\Str::ulid();
    DB::table('cursos')->insert(['id' => $viejoId, 'nombre' => 'Kínder viejo', 'anio' => 2026, 'docente_id' => $docente->id]);

    $migracion->up();

    expect(Curso::find($viejoId)->unidades_abiertas)->toBe(['u1', 'u2', 'u3', 'u4', 'u5']);
    $nuevo = Curso::create(['nombre' => 'Kínder nuevo', 'anio' => 2026, 'docente_id' => $docente->id]);
    expect($nuevo->fresh()->unidades_abiertas)->toBe(['u1']);
    DB::table('cursos')->insert(['id' => (string) Illuminate\Support\Str::ulid(), 'nombre' => 'Por SQL', 'anio' => 2026, 'docente_id' => $docente->id]);
    expect(json_decode(DB::table('cursos')->where('nombre', 'Por SQL')->value('unidades_abiertas'), true))->toBe(['u1']);
});

it('la docente del curso abre unidades y queda guardado ordenado', function () {
    [$docente, $curso] = cursoConDocente();
    Sanctum::actingAs($docente);

    $this->patchJson("/api/v1/cursos/{$curso->id}/unidades", ['unidades' => ['u2', 'u1']])
        ->assertOk()->assertJsonPath('unidades_abiertas', ['u1', 'u2'])->assertJsonPath('id', $curso->id);

    expect($curso->fresh()->unidades_abiertas)->toBe(['u1', 'u2']);
});

it('una docente no cambia las unidades de un curso ajeno', function () {
    [, $curso] = cursoConDocente();
    Sanctum::actingAs(User::factory()->create(['rol' => 'docente']));

    $this->patchJson("/api/v1/cursos/{$curso->id}/unidades", ['unidades' => ['u1', 'u2']])->assertNotFound();
    expect($curso->fresh()->unidades_abiertas)->toBe(['u1']);
});

it('rechaza unidades inexistentes, vacías o repetidas', function () {
    [$docente, $curso] = cursoConDocente();
    Sanctum::actingAs($docente);
    $url = "/api/v1/cursos/{$curso->id}/unidades";

    $this->patchJson($url, ['unidades' => ['u9']])->assertUnprocessable();
    $this->patchJson($url, ['unidades' => []])->assertUnprocessable();
    $this->patchJson($url, [])->assertUnprocessable();
    $this->patchJson($url, ['unidades' => ['u1', 'u1']])->assertUnprocessable();
    expect($curso->fresh()->unidades_abiertas)->toBe(['u1']);
});

it('los estudiantes llegan con las unidades abiertas de su curso', function () {
    [$docente, $curso] = cursoConDocente();
    Sanctum::actingAs($docente);
    $this->postJson('/api/v1/estudiantes', ['nombre' => 'Luz', 'curso_id' => $curso->id])
        ->assertCreated()->assertJsonPath('unidades_abiertas', ['u1']);
    $this->patchJson("/api/v1/cursos/{$curso->id}/unidades", ['unidades' => ['u1', 'u3']])->assertOk();

    $this->getJson('/api/v1/estudiantes')->assertOk()->assertJsonPath('0.unidades_abiertas', ['u1', 'u3']);
});

it('deja constancia en audit_logs con lo de antes y lo de después', function () {
    [$docente, $curso] = cursoConDocente();
    Sanctum::actingAs($docente);
    $this->patchJson("/api/v1/cursos/{$curso->id}/unidades", ['unidades' => ['u1', 'u2']])->assertOk();

    $fila = DB::table('audit_logs')->where('accion', 'curso.unidades')->first();
    expect($fila)->not->toBeNull();
    expect($fila->usuario_id)->toBe($docente->id);
    $detalle = json_decode($fila->detalle, true);
    expect($detalle['antes'])->toBe(['u1'])->and($detalle['despues'])->toBe(['u1', 'u2']);
});
