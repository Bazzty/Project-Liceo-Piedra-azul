<?php

use App\Models\Curso;
use App\Models\Estudiante;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

function comoRol(string $rol, array $datos = []): User
{
    return Sanctum::actingAs(User::factory()->create(['rol' => $rol, ...$datos]));
}

it('rechaza sin token', function () {
    $this->getJson('/api/v1/estudiantes')->assertUnauthorized();
    $this->postJson('/api/v1/estudiantes', ['nombre' => 'Luz'])->assertUnauthorized();
});

it('la docente agrega un estudiante a su curso del año, que se crea solo', function () {
    config(['app.nombre_curso' => 'Kínder A']);
    $docente = comoRol('docente');

    $respuesta = $this->postJson('/api/v1/estudiantes', ['nombre' => '  Luz   María ', 'inicial_apellido' => 'r'])
        ->assertCreated()
        ->assertJson(['nombre' => 'Luz María', 'inicial_apellido' => 'R', 'tema_visual' => 'suave', 'activo' => true]);

    expect($respuesta->json('creado'))->not->toBeNull();

    $curso = Curso::sole();
    expect($curso->docente_id)->toBe($docente->id)
        ->and($curso->nombre)->toBe('Kínder A')
        ->and($curso->anio)->toBe((int) now()->year)
        ->and($respuesta->json('curso_id'))->toBe($curso->id);

    // El segundo estudiante va al mismo curso
    $this->postJson('/api/v1/estudiantes', ['nombre' => 'Tomás'])->assertCreated();
    expect(Curso::count())->toBe(1)->and(Estudiante::count())->toBe(2);
});

it('registra la acción en audit_logs sin copiar el nombre del menor', function () {
    comoRol('docente');
    $id = $this->postJson('/api/v1/estudiantes', ['nombre' => 'Luz'])->json('id');

    $log = DB::table('audit_logs')->sole();
    expect($log->accion)->toBe('estudiante.crear')
        ->and($log->estudiante_id)->toBe($id)
        ->and($log->detalle)->not->toContain('Luz');
});

it('valida con mensajes en español y guarda solo datos mínimos', function (array $datos, string $campo) {
    comoRol('docente');
    $this->postJson('/api/v1/estudiantes', $datos)->assertUnprocessable()->assertJsonValidationErrors($campo);
    expect(Estudiante::count())->toBe(0);
})->with([
    'sin nombre' => [['nombre' => '   '], 'nombre'],
    'apellido completo' => [['nombre' => 'Luz', 'inicial_apellido' => 'Rojas'], 'inicial_apellido'],
    'inicial no letra' => [['nombre' => 'Luz', 'inicial_apellido' => '7'], 'inicial_apellido'],
    'tema inventado' => [['nombre' => 'Luz', 'tema_visual' => 'neón'], 'tema_visual'],
    'campo que no se acepta' => [['nombre' => 'Luz', 'activo' => false], 'activo'],
]);

it('el revisor puede ver pero no agregar ni editar', function () {
    $docente = User::factory()->create(['rol' => 'docente']);
    $estudiante = Estudiante::create(['curso_id' => Curso::delAnioPara($docente)->id, 'nombre' => 'Luz']);
    comoRol('revisor');

    $this->getJson('/api/v1/estudiantes')->assertOk()->assertJsonCount(1);
    $this->postJson('/api/v1/estudiantes', ['nombre' => 'Tomás'])->assertForbidden();
    $this->patchJson("/api/v1/estudiantes/{$estudiante->id}", ['nombre' => 'Otro'])->assertForbidden();
});

it('cada docente ve y edita solo a sus estudiantes', function () {
    $otra = User::factory()->create(['rol' => 'docente', 'nombre' => 'Otra']);
    $ajeno = Estudiante::create(['curso_id' => Curso::delAnioPara($otra)->id, 'nombre' => 'Ajeno']);
    $docente = comoRol('docente');
    $propio = Estudiante::create(['curso_id' => Curso::delAnioPara($docente)->id, 'nombre' => 'Propio']);

    $this->getJson('/api/v1/estudiantes')->assertOk()->assertJsonCount(1)->assertJsonPath('0.id', $propio->id);
    $this->patchJson("/api/v1/estudiantes/{$ajeno->id}", ['nombre' => 'X'])->assertNotFound();
    expect($ajeno->fresh()->nombre)->toBe('Ajeno');
});

it('edita y desactiva sin borrar; el desactivado deja de listarse', function () {
    $docente = comoRol('docente');
    $estudiante = Estudiante::create(['curso_id' => Curso::delAnioPara($docente)->id, 'nombre' => 'Luz']);

    $this->patchJson("/api/v1/estudiantes/{$estudiante->id}", ['tema_visual' => 'calida', 'personaje' => 'oso'])
        ->assertOk()->assertJson(['tema_visual' => 'calida', 'personaje' => 'oso']);
    $this->patchJson("/api/v1/estudiantes/{$estudiante->id}", ['activo' => false])->assertOk()->assertJson(['activo' => false]);

    $this->getJson('/api/v1/estudiantes')->assertOk()->assertJsonCount(0);
    expect(Estudiante::count())->toBe(1)
        ->and(DB::table('audit_logs')->where('accion', 'estudiante.desactivar')->exists())->toBeTrue();
});

it('no expone el hash del código ni la nota docente', function () {
    $docente = comoRol('docente');
    Estudiante::create(['curso_id' => Curso::delAnioPara($docente)->id, 'nombre' => 'Luz']);

    $fila = $this->getJson('/api/v1/estudiantes')->assertOk()->json('0');
    expect($fila)->not->toHaveKeys(['codigo_acceso_hash', 'nota_docente', 'intentos_fallidos']);
});

it('si el nombre de curso ya lo usa otra docente, lo distingue', function () {
    config(['app.nombre_curso' => 'Kínder A']);
    $una = User::factory()->create(['rol' => 'docente', 'nombre' => 'Ana']);
    $otra = User::factory()->create(['rol' => 'docente', 'nombre' => 'Bea']);

    expect(Curso::delAnioPara($una)->nombre)->toBe('Kínder A')
        ->and(Curso::delAnioPara($otra)->nombre)->toBe('Kínder A · Bea');
});
