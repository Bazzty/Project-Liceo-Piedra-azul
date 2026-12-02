<?php

use App\Models\Cuento;
use App\Models\Nivel;
use App\Models\Pictograma;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

function contenidoApp(): array
{
    return json_decode(file_get_contents(database_path('data/contenido-app.json')), true);
}

it('tras migrar existen los cuentos, categorías y pictogramas de la app', function () {
    $json = contenidoApp();

    expect(Cuento::whereNotNull('clave_app')->count())->toBe(count($json['cuentos']))
        ->and(Cuento::whereNotNull('clave_app')->where('estado', 'publicado')->count())->toBe(count($json['cuentos']))
        ->and(Pictograma::whereNotNull('clave_app')->count())->toBe(count($json['pictogramas']))
        ->and(DB::table('categorias_pictograma')->count())->toBe(count($json['categorias']));

    $cuento = Cuento::where('clave_app', $json['cuentos'][0]['clave_app'])->firstOrFail();
    expect($cuento->contenido['paginas'])->not->toBeEmpty();
});

it('publicados devuelve clave_app', function () {
    $clave = contenidoApp()['cuentos'][0]['clave_app'];

    $respuesta = $this->getJson('/api/v1/cuentos/publicados')->assertOk();

    expect(collect($respuesta->json())->pluck('clave_app'))->toContain($clave);
});

it('Cuento::resolver y Pictograma::resolver aceptan ULID y clave_app', function () {
    $cuento = Cuento::whereNotNull('clave_app')->firstOrFail();
    expect(Cuento::resolver($cuento->id)?->id)->toBe($cuento->id)
        ->and(Cuento::resolver($cuento->clave_app)?->id)->toBe($cuento->id)
        ->and(Cuento::resolver('no-existe'))->toBeNull();

    $pictograma = Pictograma::whereNotNull('clave_app')->firstOrFail();
    expect(Pictograma::resolver($pictograma->id)?->id)->toBe($pictograma->id)
        ->and(Pictograma::resolver($pictograma->clave_app)?->id)->toBe($pictograma->id)
        ->and(Pictograma::resolver('no-existe'))->toBeNull();
});

it('un cuento creado por una docente tiene clave_app null', function () {
    $docente = User::factory()->create(['rol' => 'docente']);
    $nivel = Nivel::firstOrFail();

    $cuento = Cuento::create(['titulo' => 'Mío', 'nivel_id' => $nivel->id, 'autor_id' => $docente->id]);

    expect($cuento->fresh()->clave_app)->toBeNull();
});

it('el usuario de sistema del contenido de la app no puede iniciar sesión', function () {
    RateLimiter::clear('login');
    $sistema = User::where('email', 'contenido-app@sistema.invalid')->firstOrFail();
    expect($sistema->activo)->toBeFalse();

    $this->postJson('/api/v1/auth/login', ['email' => 'contenido-app@sistema.invalid', 'password' => 'cualquiera'])
        ->assertStatus(401);
});

it('el autor de los contenidos de la app no aparece ni se puede activar desde el panel de cuentas', function () {
    $sistema = User::where('email', User::EMAIL_SISTEMA)->firstOrFail();
    Sanctum::actingAs(User::factory()->create(['rol' => 'admin']));

    expect(collect($this->getJson('/api/v1/usuarios')->assertOk()->json())->pluck('id'))->not->toContain($sistema->id);
    $this->patchJson("/api/v1/usuarios/{$sistema->id}", ['activo' => true])->assertNotFound();
    $this->postJson("/api/v1/usuarios/{$sistema->id}/restablecer-clave")->assertNotFound();
    $this->putJson("/api/v1/usuarios/{$sistema->id}/cursos", ['curso_ids' => []])->assertNotFound();
});
