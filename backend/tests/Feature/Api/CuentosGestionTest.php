<?php

use App\Models\Cuento;
use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

beforeEach(fn () => quitarContenidoDeLaApp());

function docente(bool $revisa = false): User
{
    return User::factory()->create(['rol' => 'docente', 'revisa_cuentos' => $revisa]);
}

function cuentoPayload(array $extra = []): array
{
    return $extra + [
        'nivel_codigo' => 'A',
        'titulo' => 'El gato Misi',
        'descripcion' => 'Un gato curioso',
        'contenido' => ['paginas' => [['numeroPagina' => 1, 'textoCompleto' => 'Misi come.', 'palabras' => [['texto' => 'Misi']]]], 'portadaUrl' => '/pictogramas/arasaac/gato.png'],
    ];
}

/** Crea un cuento de la docente directamente, en el estado pedido (los cambios de estado pasan por validaciones). */
function cuentoDe(User $autora, string $estado = 'borrador'): Cuento
{
    $cuento = Cuento::create([
        'titulo' => 'Cuento '.fake()->unique()->word(),
        'nivel_id' => DB::table('niveles')->where('codigo', 'A')->value('id'),
        'autor_id' => $autora->id,
        'contenido' => ['paginas' => []],
    ]);
    $pasos = ['en_revision' => [['borrador', 'en_revision']], 'publicado' => [['borrador', 'en_revision'], ['en_revision', 'publicado']]][$estado] ?? [];
    foreach ($pasos as [$antes, $despues]) {
        DB::table('validaciones')->insert(['id' => (string) Str::ulid(), 'cuento_id' => $cuento->id, 'usuario_id' => $autora->id, 'estado_anterior' => $antes, 'estado_nuevo' => $despues]);
    }

    return $cuento->fresh();
}

it('el esquema trae los cinco niveles base', function () {
    expect(DB::table('niveles')->orderBy('orden')->pluck('codigo')->all())->toBe(['A', 'B', 'C', 'D', 'E']);
});

it('una docente crea un borrador, lo edita y lo envía a revisión', function () {
    $autora = Sanctum::actingAs(docente());

    $id = $this->postJson('/api/v1/cuentos', cuentoPayload(['titulo' => '  El gato Misi  ']))
        ->assertCreated()
        ->assertJsonPath('estado', 'borrador')
        ->assertJsonPath('titulo', 'El gato Misi')
        ->assertJsonPath('nivel_codigo', 'A')
        ->assertJsonPath('autor.id', $autora->id)
        ->assertJsonPath('comentario_revision', null)
        ->assertJsonPath('contenido.paginas.0.textoCompleto', 'Misi come.')
        ->json('id');

    $this->patchJson("/api/v1/cuentos/{$id}", ['titulo' => 'Misi y el sol'])
        ->assertOk()->assertJsonPath('titulo', 'Misi y el sol');

    $this->postJson("/api/v1/cuentos/{$id}/enviar")->assertOk()->assertJsonPath('estado', 'en_revision');

    expect(DB::table('validaciones')->where('cuento_id', $id)->count())->toBe(1);
    expect(DB::table('audit_logs')->whereIn('accion', ['cuento.crear', 'cuento.editar', 'cuento.enviar'])->count())->toBe(3);
});

it('valida los datos al crear', function () {
    Sanctum::actingAs(docente());

    $this->postJson('/api/v1/cuentos', cuentoPayload(['nivel_codigo' => 'Z']))->assertUnprocessable()->assertJsonValidationErrors('nivel_codigo');
    $this->postJson('/api/v1/cuentos', cuentoPayload(['titulo' => '   ']))->assertUnprocessable()->assertJsonValidationErrors('titulo');
    $this->postJson('/api/v1/cuentos', cuentoPayload(['contenido' => []]))->assertUnprocessable();
});

it('la autora no puede aprobar su propio cuento aunque revise cuentos', function () {
    $autora = Sanctum::actingAs(docente(true));
    $cuento = cuentoDe($autora, 'en_revision');

    $this->postJson("/api/v1/cuentos/{$cuento->id}/aprobar")
        ->assertForbidden()
        ->assertJsonPath('message', 'No puedes aprobar tu propio cuento: lo revisa otra docente o el admin.');
    expect($cuento->fresh()->estado)->toBe('en_revision');
});

it('una docente sin permiso de revisión no ve ni aprueba cuentos en revisión de otras', function () {
    $cuento = cuentoDe(docente(), 'en_revision');
    Sanctum::actingAs(docente());

    $this->getJson('/api/v1/cuentos')->assertOk()->assertJsonCount(0);
    $this->postJson("/api/v1/cuentos/{$cuento->id}/aprobar")->assertNotFound();
});

it('una docente con permiso pero que no es revisora recibe 403 al aprobar un cuento publicado a su vista', function () {
    // Un cuento publicado es visible para todas, pero aprobar exige permiso (y que esté en revisión).
    $cuento = cuentoDe(docente(), 'publicado');
    Sanctum::actingAs(docente());

    $this->postJson("/api/v1/cuentos/{$cuento->id}/aprobar")->assertForbidden();
});

it('otra docente con permiso de revisión aprueba y queda el acta', function () {
    $autora = docente();
    $cuento = cuentoDe($autora, 'en_revision');
    $revisora = Sanctum::actingAs(docente(true));

    $this->getJson('/api/v1/cuentos')->assertOk()->assertJsonCount(1)->assertJsonPath('0.id', $cuento->id);
    $this->postJson("/api/v1/cuentos/{$cuento->id}/aprobar")->assertOk()->assertJsonPath('estado', 'publicado');

    $acta = DB::table('validaciones')->where('cuento_id', $cuento->id)->orderByDesc('id')->first();
    expect($acta->usuario_id)->toBe($revisora->id)
        ->and($acta->estado_anterior)->toBe('en_revision')
        ->and($acta->estado_nuevo)->toBe('publicado');
    expect(DB::table('audit_logs')->where('accion', 'cuento.aprobar')->count())->toBe(1);
});

it('el admin aprueba el cuento de una docente', function () {
    $cuento = cuentoDe(docente(), 'en_revision');
    Sanctum::actingAs(User::factory()->create(['rol' => 'admin']));

    $this->postJson("/api/v1/cuentos/{$cuento->id}/aprobar")->assertOk()->assertJsonPath('estado', 'publicado');
});

it('aprobar dos veces responde 422 la segunda', function () {
    $cuento = cuentoDe(docente(), 'en_revision');
    Sanctum::actingAs(docente(true));

    $this->postJson("/api/v1/cuentos/{$cuento->id}/aprobar")->assertOk();
    $this->postJson("/api/v1/cuentos/{$cuento->id}/aprobar")
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['estado' => 'Este cuento ya no está en revisión. Actualiza la lista.']);
    expect(DB::table('validaciones')->where('cuento_id', $cuento->id)->where('estado_nuevo', 'publicado')->count())->toBe(1);
});

it('devolver exige observación y deja el comentario visible para la autora', function () {
    $autora = docente();
    $cuento = cuentoDe($autora, 'en_revision');
    Sanctum::actingAs(docente(true));

    $this->postJson("/api/v1/cuentos/{$cuento->id}/devolver")
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['observacion' => 'Escribe qué hay que corregir.']);

    $this->postJson("/api/v1/cuentos/{$cuento->id}/devolver", ['observacion' => 'Falta la página 3'])
        ->assertOk()
        ->assertJsonPath('estado', 'borrador')
        ->assertJsonPath('comentario_revision', 'Falta la página 3');

    Sanctum::actingAs($autora);
    $this->getJson('/api/v1/cuentos')->assertOk()
        ->assertJsonPath('0.estado', 'borrador')
        ->assertJsonPath('0.comentario_revision', 'Falta la página 3');

    // Al volver a enviarlo, el comentario ya no corresponde al estado actual.
    $this->postJson("/api/v1/cuentos/{$cuento->id}/enviar")->assertOk()->assertJsonPath('comentario_revision', null);
});

it('un cuento publicado no se edita con PATCH hasta reabrirlo', function () {
    $autora = Sanctum::actingAs(docente());
    $cuento = cuentoDe($autora, 'publicado');

    $this->patchJson("/api/v1/cuentos/{$cuento->id}", ['titulo' => 'Otro'])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['estado' => 'Solo se puede editar un cuento en borrador.']);

    $this->postJson("/api/v1/cuentos/{$cuento->id}/editar")->assertOk()->assertJsonPath('estado', 'borrador');
    $this->patchJson("/api/v1/cuentos/{$cuento->id}", ['titulo' => 'Otro'])->assertOk()->assertJsonPath('titulo', 'Otro');
    expect(DB::table('audit_logs')->where('accion', 'cuento.reabrir_edicion')->count())->toBe(1);
});

it('una docente no ve los borradores de otra y recibe 404 al tocarlos', function () {
    $cuento = cuentoDe(docente());
    Sanctum::actingAs(docente());

    $this->getJson('/api/v1/cuentos')->assertOk()->assertJsonCount(0);
    $this->patchJson("/api/v1/cuentos/{$cuento->id}", ['titulo' => 'X'])->assertNotFound();
    $this->deleteJson("/api/v1/cuentos/{$cuento->id}")->assertNotFound();
    $this->postJson("/api/v1/cuentos/{$cuento->id}/enviar")->assertNotFound();
});

it('una docente no puede editar un cuento publicado de otra autora', function () {
    $cuento = cuentoDe(docente(), 'publicado');
    Sanctum::actingAs(docente());

    $this->getJson('/api/v1/cuentos')->assertJsonCount(1);
    $this->postJson("/api/v1/cuentos/{$cuento->id}/editar")->assertForbidden();
    $this->patchJson("/api/v1/cuentos/{$cuento->id}", ['titulo' => 'X'])->assertForbidden();
});

it('el listado va por nivel y orden', function () {
    $autora = Sanctum::actingAs(docente());
    $this->postJson('/api/v1/cuentos', cuentoPayload(['nivel_codigo' => 'B', 'titulo' => 'En B']))->assertCreated();
    $this->postJson('/api/v1/cuentos', cuentoPayload(['titulo' => 'Segundo en A', 'orden' => 2]))->assertCreated();
    $this->postJson('/api/v1/cuentos', cuentoPayload(['titulo' => 'Primero en A', 'orden' => 1]))->assertCreated();

    expect(collect($this->getJson('/api/v1/cuentos')->assertOk()->json())->pluck('titulo')->all())
        ->toBe(['Primero en A', 'Segundo en A', 'En B']);
});

it('el catálogo público solo trae lo publicado y no expone a la autora', function () {
    $autora = docente();
    cuentoDe($autora);
    cuentoDe($autora, 'en_revision');
    $publicado = cuentoDe($autora, 'publicado');

    $respuesta = $this->getJson('/api/v1/cuentos/publicados')->assertOk()->assertJsonCount(1);
    $respuesta->assertJsonPath('0.id', $publicado->id)->assertJsonPath('0.nivel_codigo', 'A');
    expect($respuesta->json('0'))->not->toHaveKeys(['autor', 'comentario_revision']);
});

it('borrar solo se puede en borrador', function () {
    $autora = Sanctum::actingAs(docente());
    $borrador = cuentoDe($autora);
    $enRevision = cuentoDe($autora, 'en_revision');

    $this->deleteJson("/api/v1/cuentos/{$enRevision->id}")
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['estado' => 'Solo se puede borrar un cuento en borrador.']);
    $this->deleteJson("/api/v1/cuentos/{$borrador->id}")->assertNoContent();

    expect(Cuento::find($borrador->id))->toBeNull()
        ->and(Cuento::withTrashed()->find($borrador->id))->not->toBeNull();
    expect(DB::table('audit_logs')->where('accion', 'cuento.borrar')->count())->toBe(1);
});

it('el estado nunca se cambia a mano en la base de datos', function () {
    $cuento = cuentoDe(docente());

    expect(fn () => DB::table('cuentos')->where('id', $cuento->id)->update(['estado' => 'publicado']))->toThrow(QueryException::class);
});
