<?php

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

it('GET /user devuelve solo los datos que usa el panel', function () {
    $usuario = User::factory()->create(['email' => 'a@x.cl', 'rol' => 'docente', 'revisa_cuentos' => true]);
    $token = $usuario->createToken('panel-docente')->plainTextToken;

    $respuesta = $this->withToken($token)->getJson('/api/v1/user')->assertOk();

    expect(array_keys($respuesta->json()))->toEqualCanonicalizing(['id', 'nombre', 'email', 'rol', 'debe_cambiar_clave', 'revisa_cuentos']);
    $respuesta->assertJsonPath('rol', 'docente')->assertJsonPath('revisa_cuentos', true)->assertJsonPath('debe_cambiar_clave', false);
});

it('sin token, GET /user responde 401', function () {
    $this->getJson('/api/v1/user')->assertUnauthorized();
});

it('con clave temporal, la API se cierra salvo /user, cambiar-clave y logout', function () {
    $usuario = User::factory()->create(['email' => 'a@x.cl', 'rol' => 'docente', 'debe_cambiar_clave' => true]);
    $token = $usuario->createToken('panel-docente')->plainTextToken;

    $this->withToken($token)->getJson('/api/v1/cursos')
        ->assertForbidden()->assertJsonPath('message', 'Cambia tu contraseña temporal antes de continuar.');
    $this->withToken($token)->getJson('/api/v1/cuentos')->assertForbidden();
    $this->withToken($token)->getJson('/api/v1/user')->assertOk()->assertJsonPath('debe_cambiar_clave', true);
    $this->withToken($token)->postJson('/api/v1/auth/cambiar-clave', [])->assertUnprocessable();
});

it('después de cambiar la clave, la API se abre', function () {
    $usuario = User::factory()->create(['email' => 'a@x.cl', 'rol' => 'docente', 'debe_cambiar_clave' => true]);
    $token = $usuario->createToken('panel-docente')->plainTextToken;

    $this->withToken($token)->postJson('/api/v1/auth/cambiar-clave', [
        'actual' => 'password', 'nueva' => 'otra-clave-larga', 'nueva_confirmation' => 'otra-clave-larga',
    ])->assertNoContent();

    $this->withToken($token)->getJson('/api/v1/cursos')->assertOk();
});

it('una cuenta desactivada con token vivo recibe 401', function () {
    $usuario = User::factory()->create(['email' => 'a@x.cl', 'rol' => 'docente']);
    $token = $usuario->createToken('panel-docente')->plainTextToken;
    $usuario->forceFill(['activo' => false])->save();

    $this->withToken($token)->getJson('/api/v1/user')->assertUnauthorized();
});
