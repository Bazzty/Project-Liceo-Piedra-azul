<?php

use App\Models\Estudiante;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;

require_once __DIR__.'/ayudasActividad.php';

uses(RefreshDatabase::class);

// ---- Agenda "Primero – Después" ------------------------------------------------------------------------

it('la docente deja la agenda de un niño y el niño la recibe al entrar', function () {
    [$docente, , $luz, $token] = actEscenario();

    actComoDocente($this, $docente)->patchJson("/api/v1/estudiantes/{$luz->id}", ['agenda' => ['estrellas', 'leer']])
        ->assertOk()->assertJsonPath('agenda', ['estrellas', 'leer']);

    actComoAlumno($this, $token)->getJson('/api/v1/alumno/yo')->assertOk()
        ->assertJsonPath('estudiante.agenda', ['estrellas', 'leer']);

    // null vuelve a la de siempre.
    actComoDocente($this, $docente)->patchJson("/api/v1/estudiantes/{$luz->id}", ['agenda' => null])
        ->assertOk()->assertJsonPath('agenda', null);
});

it('la agenda lleva dos pasos distintos y conocidos', function (array $agenda) {
    [$docente, , $luz] = actEscenario();

    actComoDocente($this, $docente)->patchJson("/api/v1/estudiantes/{$luz->id}", ['agenda' => $agenda])
        ->assertUnprocessable();
})->with([
    'un paso' => [['leer']],
    'tres pasos' => [['leer', 'hablar', 'estrellas']],
    'repetido' => [['leer', 'leer']],
    'desconocido' => [['leer', 'tienda']],
]);

// ---- Anonimizar ----------------------------------------------------------------------------------------

/** Un niño con datos en varias tablas, dado de baja. */
function anonEscenario($test): array
{
    [$docente, $curso, $luz, $token] = actEscenario();
    actComoAlumno($test, $token)->postJson('/api/v1/alumno/dibujos', ['id' => actUlid(), 'imagen' => 'data:image/png;base64,iVBORw0KGgo='])->assertCreated();
    actComoDocente($test, $docente);
    $test->postJson("/api/v1/estudiantes/{$luz->id}/conducta", ['ocurrido_at' => now()->toIso8601String(), 'que_paso' => 'Se frustró'])->assertCreated();
    $test->postJson("/api/v1/estudiantes/{$luz->id}/reconocimientos", ['monedas' => 2])->assertCreated();
    $test->patchJson("/api/v1/estudiantes/{$luz->id}", [
        'nota_docente' => 'Nota privada',
        'agenda' => ['hablar', 'leer'],
        'apoyos' => [['apoyo' => 'vozLenta', 'activo' => true, 'motivo' => 'Procesa lento']],
    ])->assertOk();
    $test->postJson("/api/v1/estudiantes/{$luz->id}/codigo")->assertOk();
    $test->patchJson("/api/v1/estudiantes/{$luz->id}", ['activo' => false])->assertOk();

    return [$docente, $curso, $luz, $token];
}

it('el admin borra los datos de un niño dado de baja: no queda nada suyo y la auditoría sigue', function () {
    [, , $luz, $token] = anonEscenario($this);
    $admin = User::factory()->create(['rol' => 'admin']);
    $auditoriaAntes = DB::table('audit_logs')->where('estudiante_id', $luz->id)->count();

    actComoDocente($this, $admin)->deleteJson("/api/v1/estudiantes/{$luz->id}/datos", ['clave' => 'password'])->assertNoContent();

    foreach (['estudiante_apoyos', 'progresos', 'dibujos', 'ingresos', 'registros_conducta', 'reconocimientos', 'tableros'] as $tabla) {
        expect(DB::table($tabla)->where('estudiante_id', $luz->id)->count())->toBe(0, $tabla);
    }
    $fila = Estudiante::findOrFail($luz->id);
    expect($fila->nombre)->toBe('Estudiante eliminado')
        ->and($fila->inicial_apellido)->toBeNull()
        ->and($fila->nota_docente)->toBeNull()
        ->and($fila->agenda)->toBeNull()
        ->and($fila->codigo_acceso_hash)->toBeNull()
        ->and($fila->anonimizado_at)->not->toBeNull()
        ->and($fila->tokens()->count())->toBe(0);

    // La auditoría no se toca y suma la anonimización (solo ids).
    expect(DB::table('audit_logs')->where('estudiante_id', $luz->id)->count())->toBe($auditoriaAntes + 1)
        ->and(DB::table('audit_logs')->where('accion', 'estudiante.anonimizar')->value('detalle'))->not->toContain('Luz');

    // Ya no aparece en el panel ni se puede editar, y su token no sirve.
    actComoDocente($this, $admin)->getJson('/api/v1/estudiantes?estado=bajas')->assertOk()->assertJsonCount(0);
    $this->patchJson("/api/v1/estudiantes/{$luz->id}", ['activo' => true])->assertNotFound();
    actComoAlumno($this, $token)->getJson('/api/v1/alumno/yo')->assertUnauthorized();
});

it('anonimizar pide la contraseña correcta', function () {
    [, , $luz] = anonEscenario($this);
    $admin = User::factory()->create(['rol' => 'admin']);

    actComoDocente($this, $admin)->deleteJson("/api/v1/estudiantes/{$luz->id}/datos", ['clave' => 'otra'])
        ->assertUnprocessable()->assertJsonValidationErrors('clave');
    expect(Estudiante::findOrFail($luz->id)->nombre)->toBe('Luz');
});

it('no se anonimiza a un niño activo: primero se da de baja', function () {
    [, , $luz] = actEscenario();
    $admin = User::factory()->create(['rol' => 'admin']);

    actComoDocente($this, $admin)->deleteJson("/api/v1/estudiantes/{$luz->id}/datos", ['clave' => 'password'])
        ->assertUnprocessable()->assertJsonValidationErrors('estudiante');
    expect(Estudiante::findOrFail($luz->id)->anonimizado_at)->toBeNull();
});

it('solo el admin anonimiza: la docente del curso recibe 403', function () {
    [$docente, , $luz] = anonEscenario($this);

    actComoDocente($this, $docente)->deleteJson("/api/v1/estudiantes/{$luz->id}/datos", ['clave' => 'password'])->assertForbidden();
    expect(Estudiante::findOrFail($luz->id)->nombre)->toBe('Luz');
});
