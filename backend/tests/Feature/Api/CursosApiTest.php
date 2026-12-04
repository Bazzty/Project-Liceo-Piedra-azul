<?php

use App\Models\Curso;
use App\Models\Estudiante;
use App\Models\Periodo;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

function docenteConCurso(string $nombre = 'Kínder A'): array
{
    $docente = Sanctum::actingAs(User::factory()->create(['rol' => 'docente']));
    $curso = Curso::create(['nombre' => $nombre, 'anio' => 2026, 'docente_id' => $docente->id]);

    return [$docente, $curso];
}

it('la docente crea cursos con nombre y año, y no repite nombre en el mismo año', function () {
    Sanctum::actingAs(User::factory()->create(['rol' => 'docente']));

    $this->postJson('/api/v1/cursos', ['nombre' => ' Kínder A ', 'anio' => 2026])
        ->assertCreated()->assertJson(['nombre' => 'Kínder A', 'anio' => 2026, 'estudiantes_activos' => 0]);
    $this->postJson('/api/v1/cursos', ['nombre' => 'Kínder A', 'anio' => 2026])->assertUnprocessable()->assertJsonValidationErrors('nombre');
    $this->postJson('/api/v1/cursos', ['nombre' => 'Kínder A', 'anio' => 2027])->assertCreated();
});

it('la docente no crea cursos a nombre de otra; el admin sí', function () {
    $otra = User::factory()->create(['rol' => 'docente']);
    Sanctum::actingAs(User::factory()->create(['rol' => 'docente']));
    $this->postJson('/api/v1/cursos', ['nombre' => 'X', 'anio' => 2026, 'docente_id' => $otra->id])->assertUnprocessable();

    Sanctum::actingAs(User::factory()->create(['rol' => 'admin']));
    $this->postJson('/api/v1/cursos', ['nombre' => 'X', 'anio' => 2026, 'docente_id' => $otra->id])
        ->assertCreated()->assertJsonPath('docente.id', $otra->id);
});

it('cada docente ve solo sus cursos; el admin ve todos', function () {
    $otra = User::factory()->create(['rol' => 'docente']);
    Curso::create(['nombre' => 'Ajeno', 'anio' => 2026, 'docente_id' => $otra->id]);
    docenteConCurso();

    $this->getJson('/api/v1/cursos')->assertOk()->assertJsonCount(1)->assertJsonPath('0.nombre', 'Kínder A');

    Sanctum::actingAs(User::factory()->create(['rol' => 'admin']));
    $this->getJson('/api/v1/cursos')->assertOk()->assertJsonCount(2);
});

it('agrega estudiantes a un curso elegido y filtra por curso y por bajas', function () {
    [$docente, $curso] = docenteConCurso();
    $otro = Curso::create(['nombre' => 'Kínder B', 'anio' => 2026, 'docente_id' => $docente->id]);

    $this->postJson('/api/v1/estudiantes', ['nombre' => 'Luz', 'curso_id' => $curso->id])->assertCreated()->assertJsonPath('curso_id', $curso->id);
    $id = $this->postJson('/api/v1/estudiantes', ['nombre' => 'Tomás', 'curso_id' => $otro->id])->json('id');
    $this->patchJson("/api/v1/estudiantes/{$id}", ['activo' => false])->assertOk();

    $this->getJson("/api/v1/estudiantes?curso_id={$curso->id}")->assertOk()->assertJsonCount(1)->assertJsonPath('0.nombre', 'Luz');
    $this->getJson('/api/v1/estudiantes?estado=bajas')->assertOk()->assertJsonCount(1)->assertJsonPath('0.nombre', 'Tomás');

    $this->patchJson("/api/v1/estudiantes/{$id}", ['activo' => true])->assertOk();
    expect(DB::table('audit_logs')->where('accion', 'estudiante.reactivar')->exists())->toBeTrue();
});

it('no deja agregar estudiantes a un curso ajeno', function () {
    $otra = User::factory()->create(['rol' => 'docente']);
    $ajeno = Curso::create(['nombre' => 'Ajeno', 'anio' => 2026, 'docente_id' => $otra->id]);
    docenteConCurso();

    $this->postJson('/api/v1/estudiantes', ['nombre' => 'Luz', 'curso_id' => $ajeno->id])->assertUnprocessable()->assertJsonValidationErrors('curso_id');
    expect(Estudiante::count())->toBe(0);
});

it('define periodos y valida que el fin sea posterior al inicio', function () {
    [, $curso] = docenteConCurso();

    $this->postJson("/api/v1/cursos/{$curso->id}/periodos", ['nombre' => 'Primer semestre', 'inicio' => '2026-03-02', 'fin' => '2026-07-10'])
        ->assertCreated()->assertJson(['inicio' => '2026-03-02', 'fin' => '2026-07-10', 'cerrado' => false]);
    $this->postJson("/api/v1/cursos/{$curso->id}/periodos", ['nombre' => 'Mal', 'inicio' => '2026-08-01', 'fin' => '2026-07-01'])
        ->assertUnprocessable()->assertJsonValidationErrors('fin');

    $this->getJson("/api/v1/cursos/{$curso->id}/calendario")->assertOk()->assertJsonCount(1, 'periodos');
});

function cursoConPeriodo(): array
{
    [, $curso] = docenteConCurso();
    $sigue = Estudiante::create(['curso_id' => $curso->id, 'nombre' => 'Luz']);
    $sale = Estudiante::create(['curso_id' => $curso->id, 'nombre' => 'Tomás']);
    $periodo = Periodo::create(['curso_id' => $curso->id, 'nombre' => 'Primer semestre', 'inicio' => '2026-03-02', 'fin' => '2026-07-10']);

    return [$periodo, $sigue, $sale];
}

// «password» es la clave de las cuentas de la factory.
it('al cerrar el periodo solo quedan de baja los que salen, sin borrar a nadie', function () {
    [$periodo, $sigue, $sale] = cursoConPeriodo();

    $this->postJson("/api/v1/periodos/{$periodo->id}/cerrar", ['salen' => [$sale->id], 'clave' => 'password'])
        ->assertOk()->assertJson(['bajas' => 1, 'periodo' => ['cerrado' => true]]);

    expect($sigue->fresh()->activo)->toBeTrue()
        ->and($sale->fresh()->activo)->toBeFalse()
        ->and(Estudiante::count())->toBe(2);
    $this->postJson("/api/v1/periodos/{$periodo->id}/cerrar", ['salen' => [], 'clave' => 'password'])->assertUnprocessable();
});

it('sin la contraseña correcta no se cierra ni se reabre', function () {
    [$periodo, , $sale] = cursoConPeriodo();

    $this->postJson("/api/v1/periodos/{$periodo->id}/cerrar", ['salen' => [$sale->id]])->assertJsonValidationErrors('clave');
    $this->postJson("/api/v1/periodos/{$periodo->id}/cerrar", ['salen' => [$sale->id], 'clave' => 'otra'])->assertJsonValidationErrors('clave');
    expect($periodo->fresh()->cerrado_en)->toBeNull()->and($sale->fresh()->activo)->toBeTrue();

    $periodo->update(['cerrado_en' => now()]);
    $this->postJson("/api/v1/periodos/{$periodo->id}/reabrir", ['clave' => 'otra'])->assertJsonValidationErrors('clave');
    expect($periodo->fresh()->cerrado_en)->not->toBeNull();
});

it('limita los intentos de contraseña', function () {
    [$periodo] = cursoConPeriodo();

    foreach (range(1, 5) as $_) {
        $this->postJson("/api/v1/periodos/{$periodo->id}/cerrar", ['salen' => [], 'clave' => 'otra'])->assertUnprocessable();
    }
    $this->postJson("/api/v1/periodos/{$periodo->id}/cerrar", ['salen' => [], 'clave' => 'password'])->assertTooManyRequests();
});

it('deshacer el cierre devuelve solo a quienes salieron en ese cierre', function () {
    [$periodo, $sigue, $sale] = cursoConPeriodo();
    $bajaAnterior = Estudiante::create(['curso_id' => $periodo->curso_id, 'nombre' => 'Ana', 'activo' => false]);
    $this->postJson("/api/v1/periodos/{$periodo->id}/cerrar", ['salen' => [$sale->id, $bajaAnterior->id], 'clave' => 'password'])->assertOk();

    $this->postJson("/api/v1/periodos/{$periodo->id}/reabrir", ['clave' => 'password'])
        ->assertOk()->assertJson(['vuelven' => 1, 'periodo' => ['cerrado' => false]]);

    expect($sale->fresh()->activo)->toBeTrue()
        ->and($sigue->fresh()->activo)->toBeTrue()
        ->and($bajaAnterior->fresh()->activo)->toBeFalse()
        ->and(DB::table('periodo_bajas')->count())->toBe(0);
});

it('deshacer respeta los cambios hechos a mano después del cierre', function () {
    [$periodo, , $sale] = cursoConPeriodo();
    $this->postJson("/api/v1/periodos/{$periodo->id}/cerrar", ['salen' => [$sale->id], 'clave' => 'password'])->assertOk();
    $this->patchJson("/api/v1/estudiantes/{$sale->id}", ['activo' => false])->assertOk();

    $this->postJson("/api/v1/periodos/{$periodo->id}/reabrir", ['clave' => 'password'])->assertOk()->assertJson(['vuelven' => 0]);
    expect($sale->fresh()->activo)->toBeFalse();
});

it('pasados 7 días ya no se puede deshacer', function () {
    [$periodo] = cursoConPeriodo();
    $this->postJson("/api/v1/periodos/{$periodo->id}/cerrar", ['salen' => [], 'clave' => 'password'])->assertOk();

    $this->travel(8)->days();

    $this->getJson("/api/v1/cursos/{$periodo->curso_id}/calendario")->assertJsonPath('periodos.0.reabrible_hasta', null);
    $this->postJson("/api/v1/periodos/{$periodo->id}/reabrir", ['clave' => 'password'])->assertJsonValidationErrors('periodo');
});

it('no se puede cerrar ni reabrir el periodo de otro curso', function () {
    $otra = User::factory()->create(['rol' => 'docente']);
    $ajeno = Curso::create(['nombre' => 'Ajeno', 'anio' => 2026, 'docente_id' => $otra->id]);
    $alumno = Estudiante::create(['curso_id' => $ajeno->id, 'nombre' => 'Luz']);
    $periodo = Periodo::create(['curso_id' => $ajeno->id, 'nombre' => 'S1', 'inicio' => '2026-03-02', 'fin' => '2026-07-10']);
    docenteConCurso();

    $this->postJson("/api/v1/periodos/{$periodo->id}/cerrar", ['salen' => [$alumno->id], 'clave' => 'password'])->assertNotFound();
    $this->postJson("/api/v1/periodos/{$periodo->id}/reabrir", ['clave' => 'password'])->assertNotFound();
    expect($alumno->fresh()->activo)->toBeTrue();
});

it('agrega y quita fechas importantes del curso', function () {
    [, $curso] = docenteConCurso();

    $id = $this->postJson("/api/v1/cursos/{$curso->id}/fechas", ['fecha' => '2026-12-05', 'titulo' => 'Reunión de apoderados'])
        ->assertCreated()->assertJson(['fecha' => '2026-12-05'])->json('id');
    $this->postJson("/api/v1/cursos/{$curso->id}/fechas", ['fecha' => '05-12-2026', 'titulo' => 'x'])->assertUnprocessable();
    $this->getJson("/api/v1/cursos/{$curso->id}/calendario")->assertJsonCount(1, 'fechas');

    $this->deleteJson("/api/v1/fechas/{$id}")->assertNoContent();
    $this->getJson("/api/v1/cursos/{$curso->id}/calendario")->assertJsonCount(0, 'fechas');
});

it('las fechas aceptan una hora opcional y se ordenan por fecha y hora', function () {
    [, $curso] = docenteConCurso();

    $this->postJson("/api/v1/cursos/{$curso->id}/fechas", ['fecha' => '2026-12-05', 'hora' => '18:30', 'titulo' => 'Reunión de apoderados'])
        ->assertCreated()->assertJson(['hora' => '18:30']);
    $this->postJson("/api/v1/cursos/{$curso->id}/fechas", ['fecha' => '2026-12-05', 'hora' => '09:00', 'titulo' => 'Acto'])->assertCreated();
    $this->postJson("/api/v1/cursos/{$curso->id}/fechas", ['fecha' => '2026-12-05', 'titulo' => 'Día del libro'])
        ->assertCreated()->assertJson(['hora' => null]);
    $this->postJson("/api/v1/cursos/{$curso->id}/fechas", ['fecha' => '2026-12-05', 'hora' => '25:00', 'titulo' => 'x'])
        ->assertUnprocessable()->assertJsonValidationErrors(['hora' => 'La hora no es válida.']);

    $titulos = collect($this->getJson("/api/v1/cursos/{$curso->id}/calendario")->json('fechas'))->pluck('titulo')->all();
    expect($titulos)->toBe(['Día del libro', 'Acto', 'Reunión de apoderados']);
});
