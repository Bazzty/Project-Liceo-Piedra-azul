<?php

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

function adminActuando(): User
{
    return Sanctum::actingAs(User::factory()->create(['rol' => 'admin']));
}

it('el admin crea una docente con permiso de revisión y la respuesta lo trae', function () {
    adminActuando();

    $this->postJson('/api/v1/usuarios', ['nombre' => 'Rosa Soto', 'email' => 'rosa@piedraazul.cl', 'revisa_cuentos' => true])
        ->assertCreated()
        ->assertJsonPath('usuario.rol', 'docente')
        ->assertJsonPath('usuario.revisa_cuentos', true);

    expect(User::where('email', 'rosa@piedraazul.cl')->firstOrFail()->revisa_cuentos)->toBeTrue();
});

it('sin indicarlo, la docente nueva no revisa cuentos', function () {
    adminActuando();

    $this->postJson('/api/v1/usuarios', ['nombre' => 'Rosa Soto', 'email' => 'rosa@piedraazul.cl', 'rol' => 'docente'])
        ->assertCreated()
        ->assertJsonPath('usuario.revisa_cuentos', false);
});

it('el admin activa y desactiva el permiso y queda en la auditoría', function () {
    adminActuando();
    $docente = User::factory()->create(['rol' => 'docente']);

    $this->patchJson("/api/v1/usuarios/{$docente->id}", ['revisa_cuentos' => true])
        ->assertOk()->assertJsonPath('revisa_cuentos', true)->assertJsonPath('activo', true);
    expect($docente->fresh()->revisa_cuentos)->toBeTrue();

    $this->patchJson("/api/v1/usuarios/{$docente->id}", ['revisa_cuentos' => false])
        ->assertOk()->assertJsonPath('revisa_cuentos', false);
    expect($docente->fresh()->revisa_cuentos)->toBeFalse();

    $filas = DB::table('audit_logs')->where('accion', 'usuario.permiso_revision')->orderBy('id')->get();
    expect($filas)->toHaveCount(2)
        ->and(json_decode($filas[0]->detalle, true)['revisa_cuentos'])->toBeTrue()
        ->and(json_decode($filas[1]->detalle, true)['revisa_cuentos'])->toBeFalse();
});

it('una docente no puede cambiar permisos', function () {
    Sanctum::actingAs(User::factory()->create(['rol' => 'docente', 'revisa_cuentos' => true]));
    $otra = User::factory()->create(['rol' => 'docente']);

    $this->patchJson("/api/v1/usuarios/{$otra->id}", ['revisa_cuentos' => true])->assertForbidden();
    expect($otra->fresh()->revisa_cuentos)->toBeFalse();
});

it('no se da el permiso a un administrador', function () {
    adminActuando();
    $otro = User::factory()->create(['rol' => 'admin']);

    $this->patchJson("/api/v1/usuarios/{$otro->id}", ['revisa_cuentos' => true])
        ->assertUnprocessable()->assertJsonValidationErrors('revisa_cuentos');
    expect($otro->fresh()->revisa_cuentos)->toBeFalse();
});

it('ya no se puede crear una cuenta con rol revisor', function () {
    adminActuando();

    $this->postJson('/api/v1/usuarios', ['nombre' => 'Rosa Soto', 'email' => 'rosa@piedraazul.cl', 'rol' => 'revisor'])
        ->assertUnprocessable()->assertJsonValidationErrors('rol');
    expect(User::where('email', 'rosa@piedraazul.cl')->exists())->toBeFalse();
});

it('el ingreso devuelve si la cuenta revisa cuentos', function () {
    User::factory()->create(['email' => 'rosa@piedraazul.cl', 'password' => 'una-clave-larga', 'rol' => 'docente', 'revisa_cuentos' => true]);

    $this->postJson('/api/v1/auth/login', ['email' => 'rosa@piedraazul.cl', 'password' => 'una-clave-larga'])
        ->assertOk()->assertJsonPath('usuario.revisa_cuentos', true);
});

it('el usuario autenticado trae el permiso en /user', function () {
    Sanctum::actingAs(User::factory()->create(['rol' => 'docente', 'revisa_cuentos' => true]));

    $this->getJson('/api/v1/user')->assertOk()->assertJsonPath('revisa_cuentos', true);
});
