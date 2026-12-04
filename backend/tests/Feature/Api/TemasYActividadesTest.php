<?php

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

beforeEach(fn () => quitarContenidoDeLaApp());

function tmDocente(bool $revisa = false): User
{
    return User::factory()->create(['rol' => 'docente', 'revisa_cuentos' => $revisa]);
}

function tmPayload(array $extra = []): array
{
    return $extra + [
        'nivel_codigo' => 'C',
        'titulo' => 'Animales de la granja',
        'descripcion' => 'Palabras con dibujo',
        'contenido' => ['paginas' => [['numeroPagina' => 1, 'textoCompleto' => 'vaca', 'palabras' => [['texto' => 'vaca']]]]],
    ];
}

function tmIds(string ...$nombres): array
{
    return array_map(fn (string $n) => DB::table('temas')->where('nombre', $n)->value('id'), $nombres);
}

it('la migración siembra los temas y no los duplica', function () {
    $nombres = DB::table('temas')->orderBy('nombre')->pluck('nombre')->all();

    expect($nombres)->toContain('Animales', 'Familia', 'Emociones', 'Cuerpo', 'Comida', 'Colegio', 'Juegos', 'Naturaleza', 'Rutinas', 'Transporte')
        ->and(count($nombres))->toBe(count(array_unique(array_map('mb_strtolower', $nombres))));

    // Volver a correr la siembra no agrega nada.
    $antes = DB::table('temas')->count();
    (require database_path('migrations/2026_12_03_000001_siembra_de_temas.php'))->up();
    expect(DB::table('temas')->count())->toBe($antes);
});

it('GET /temas lista los temas al personal y no a un visitante', function () {
    $this->getJson('/api/v1/temas')->assertUnauthorized();

    Sanctum::actingAs(tmDocente());
    $this->getJson('/api/v1/temas')
        ->assertOk()
        ->assertJsonFragment(['nombre' => 'Animales'])
        ->assertJsonStructure([['id', 'nombre']]);
});

it('la columna tipo hace el viaje completo: por defecto cuento, y una actividad se queda como actividad', function () {
    Sanctum::actingAs(tmDocente());

    $this->postJson('/api/v1/cuentos', tmPayload())->assertCreated()->assertJsonPath('tipo', 'cuento');
    $id = $this->postJson('/api/v1/cuentos', tmPayload(['tipo' => 'actividad']))->assertCreated()->assertJsonPath('tipo', 'actividad')->json('id');

    $this->patchJson("/api/v1/cuentos/{$id}", ['titulo' => 'Otro nombre'])->assertOk()->assertJsonPath('tipo', 'actividad');
    expect(DB::table('cuentos')->where('id', $id)->value('tipo'))->toBe('actividad');
    $this->postJson('/api/v1/cuentos', tmPayload(['tipo' => 'otra']))->assertUnprocessable()->assertJsonValidationErrors('tipo');
});

it('guarda hasta 3 temas al crear y los devuelve', function () {
    Sanctum::actingAs(tmDocente());
    [$animales, $comida] = tmIds('Animales', 'Comida');

    $this->postJson('/api/v1/cuentos', tmPayload(['temas' => [$animales, $comida]]))
        ->assertCreated()
        ->assertJsonCount(2, 'temas')
        ->assertJsonPath('temas.0.nombre', 'Animales')
        ->assertJsonPath('temas.1.nombre', 'Comida');

    $this->postJson('/api/v1/cuentos', tmPayload())->assertCreated()->assertJsonPath('temas', []);
});

it('rechaza más de 3 temas, temas repetidos o ids que no existen', function () {
    Sanctum::actingAs(tmDocente());
    $cuatro = tmIds('Animales', 'Familia', 'Emociones', 'Cuerpo');

    $this->postJson('/api/v1/cuentos', tmPayload(['temas' => $cuatro]))->assertUnprocessable()->assertJsonValidationErrors('temas');
    $this->postJson('/api/v1/cuentos', tmPayload(['temas' => ['01HZZZZZZZZZZZZZZZZZZZZZZZ']]))->assertUnprocessable()->assertJsonValidationErrors('temas.0');
    $this->postJson('/api/v1/cuentos', tmPayload(['temas' => [$cuatro[0], $cuatro[0]]]))->assertUnprocessable();
    expect(DB::table('cuentos')->count())->toBe(0);
});

it('al editar se cambian los temas y, si no se mandan, se conservan', function () {
    Sanctum::actingAs(tmDocente());
    [$animales, $familia] = tmIds('Animales', 'Familia');
    $id = $this->postJson('/api/v1/cuentos', tmPayload(['temas' => [$animales]]))->json('id');

    $this->patchJson("/api/v1/cuentos/{$id}", ['titulo' => 'Sin tocar temas'])->assertOk()->assertJsonPath('temas.0.nombre', 'Animales');
    $this->patchJson("/api/v1/cuentos/{$id}", ['temas' => [$familia]])->assertOk()->assertJsonCount(1, 'temas')->assertJsonPath('temas.0.nombre', 'Familia');
    $this->patchJson("/api/v1/cuentos/{$id}", ['temas' => [$animales, $familia, tmIds('Juegos')[0], tmIds('Cuerpo')[0]]])->assertUnprocessable();
    $this->patchJson("/api/v1/cuentos/{$id}", ['temas' => []])->assertOk()->assertJsonPath('temas', []);
});

it('el listado y el catálogo público traen los temas', function () {
    $autora = Sanctum::actingAs(tmDocente());
    $id = $this->postJson('/api/v1/cuentos', tmPayload(['temas' => tmIds('Naturaleza')]))->json('id');

    $this->getJson('/api/v1/cuentos')->assertOk()->assertJsonPath('0.temas.0.nombre', 'Naturaleza');

    $revisora = tmDocente(true);
    $this->postJson("/api/v1/cuentos/{$id}/enviar")->assertOk();
    Sanctum::actingAs($revisora);
    $this->postJson("/api/v1/cuentos/{$id}/aprobar")->assertOk();

    app('auth')->forgetGuards();
    $this->getJson('/api/v1/cuentos/publicados')->assertOk()->assertJsonPath('0.temas.0.nombre', 'Naturaleza');
    expect($autora->id)->not->toBe($revisora->id);
});

it('una actividad pasa por enviar y aprobar igual que un cuento', function () {
    Sanctum::actingAs(tmDocente());
    $id = $this->postJson('/api/v1/cuentos', tmPayload(['tipo' => 'actividad']))->assertCreated()->assertJsonPath('estado', 'borrador')->json('id');

    // Un borrador no llega a los niños.
    app('auth')->forgetGuards();
    $this->getJson('/api/v1/cuentos/publicados')->assertOk()->assertJsonCount(0);

    Sanctum::actingAs(User::query()->find(DB::table('cuentos')->where('id', $id)->value('autor_id')));
    $this->postJson("/api/v1/cuentos/{$id}/enviar")->assertOk()->assertJsonPath('estado', 'en_revision')->assertJsonPath('tipo', 'actividad');

    Sanctum::actingAs(tmDocente(true));
    $this->postJson("/api/v1/cuentos/{$id}/aprobar")->assertOk()->assertJsonPath('estado', 'publicado')->assertJsonPath('tipo', 'actividad');

    app('auth')->forgetGuards();
    $this->getJson('/api/v1/cuentos/publicados')->assertOk()->assertJsonCount(1)->assertJsonPath('0.tipo', 'actividad');
});
