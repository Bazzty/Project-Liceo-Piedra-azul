<?php

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;

uses(RefreshDatabase::class);

function personal(string $rol = 'docente', bool $revisa = false): User
{
    $usuario = User::factory()->create(['rol' => $rol, 'revisa_cuentos' => $revisa]);
    test()->actingAs($usuario, 'sanctum');

    return $usuario;
}

it('el personal ve la propuesta inicial: 4 ejes y solo el OA 3 verificado', function () {
    personal();

    $ejes = $this->getJson('/api/v1/curriculo')->assertOk()->assertJsonCount(4)->json();

    expect($ejes[0])->toMatchArray(['id' => 'fonologica', 'oa' => 'OA 3', 'verificado' => true, 'niveles' => ['A', 'B']]);
    expect(collect($ejes)->where('verificado', true))->toHaveCount(1);
});

it('sin sesión no se ve la cobertura', function () {
    $this->getJson('/api/v1/curriculo')->assertUnauthorized();
});

it('una docente sin permiso de revisión no puede editarla', function () {
    personal('docente', false);

    $this->patchJson('/api/v1/curriculo/comprension', ['oa' => 'OA 6'])->assertForbidden();
});

it('una docente con permiso (PIE) corrige un eje y queda en la auditoría', function () {
    $pie = personal('docente', true);

    $this->patchJson('/api/v1/curriculo/comprension', [
        'oa' => '  OA 6 ', 'verificado' => true, 'niveles' => ['D'], 'juegos' => ['escucha'],
    ])->assertOk()->assertJson(['oa' => 'OA 6', 'verificado' => true, 'niveles' => ['D'], 'juegos' => ['escucha']]);

    $registro = DB::table('audit_logs')->where('accion', 'curriculo.editar')->first();
    expect($registro->usuario_id)->toBe($pie->id);
    expect(json_decode($registro->detalle, true))->toMatchArray(['eje_id' => 'comprension']);
    expect(json_decode($registro->detalle, true)['campos'])->toEqualCanonicalizing(['oa', 'verificado', 'niveles', 'juegos']);
});

it('el admin puede editar; un OA vacío queda sin número', function () {
    personal('admin');

    $this->patchJson('/api/v1/curriculo/fonologica', ['oa' => ''])->assertOk()->assertJsonPath('oa', null);
});

it('valida niveles, juegos y textos', function () {
    personal('admin');

    $this->patchJson('/api/v1/curriculo/vocabulario', ['niveles' => []])->assertJsonValidationErrors(['niveles' => 'Elige al menos un nivel.']);
    $this->patchJson('/api/v1/curriculo/vocabulario', ['niveles' => ['Z']])->assertUnprocessable();
    $this->patchJson('/api/v1/curriculo/vocabulario', ['juegos' => ['ajedrez']])->assertUnprocessable();
    $this->patchJson('/api/v1/curriculo/vocabulario', ['texto' => '   '])->assertJsonValidationErrors(['texto' => 'Escribe el objetivo.']);
    $this->patchJson('/api/v1/curriculo/no-existe', ['oa' => 'OA 1'])->assertNotFound();
});
