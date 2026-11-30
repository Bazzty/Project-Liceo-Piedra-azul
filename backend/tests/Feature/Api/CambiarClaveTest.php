<?php

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;

uses(RefreshDatabase::class);

function ingresar(string $email, string $clave): string
{
    return test()->postJson('/api/v1/auth/login', ['email' => $email, 'password' => $clave])->assertOk()->json('token');
}

it('el login informa si debe cambiar la clave', function () {
    User::factory()->create(['email' => 'a@x.cl']);
    User::factory()->create(['email' => 'b@x.cl', 'debe_cambiar_clave' => true]);

    $this->postJson('/api/v1/auth/login', ['email' => 'a@x.cl', 'password' => 'password'])
        ->assertOk()->assertJsonPath('usuario.debe_cambiar_clave', false);
    $this->postJson('/api/v1/auth/login', ['email' => 'b@x.cl', 'password' => 'password'])
        ->assertOk()->assertJsonPath('usuario.debe_cambiar_clave', true);
});

it('exige sesión para cambiar la clave', function () {
    $this->postJson('/api/v1/auth/cambiar-clave', [])->assertUnauthorized();
});

it('rechaza la contraseña actual errónea', function () {
    User::factory()->create(['email' => 'a@x.cl', 'debe_cambiar_clave' => true]);
    $token = ingresar('a@x.cl', 'password');

    $this->withToken($token)->postJson('/api/v1/auth/cambiar-clave', [
        'actual' => 'incorrecta', 'nueva' => 'otra-clave-larga', 'nueva_confirmation' => 'otra-clave-larga',
    ])->assertUnprocessable()->assertJsonPath('message', 'La contraseña actual no es correcta.');

    expect(User::where('email', 'a@x.cl')->first()->debe_cambiar_clave)->toBeTrue();
});

it('valida la clave nueva', function (array $datos) {
    User::factory()->create(['email' => 'a@x.cl']);
    $token = ingresar('a@x.cl', 'password');

    $this->withToken($token)->postJson('/api/v1/auth/cambiar-clave', ['actual' => 'password', ...$datos])
        ->assertUnprocessable()->assertJsonValidationErrors('nueva');
})->with([
    'muy corta' => [['nueva' => 'corta', 'nueva_confirmation' => 'corta']],
    'igual a la actual' => [['nueva' => 'password', 'nueva_confirmation' => 'password']],
    'sin confirmar' => [['nueva' => 'otra-clave-larga', 'nueva_confirmation' => 'distinta-larga']],
]);

it('cambia la clave, apaga el aviso y revoca las otras sesiones', function () {
    $usuario = User::factory()->create(['email' => 'a@x.cl', 'debe_cambiar_clave' => true]);
    $otraSesion = ingresar('a@x.cl', 'password');
    $token = ingresar('a@x.cl', 'password');

    $this->withToken($token)->postJson('/api/v1/auth/cambiar-clave', [
        'actual' => 'password', 'nueva' => 'otra-clave-larga', 'nueva_confirmation' => 'otra-clave-larga',
    ])->assertNoContent();

    $usuario->refresh();
    expect($usuario->debe_cambiar_clave)->toBeFalse()
        ->and(Hash::check('otra-clave-larga', $usuario->password))->toBeTrue()
        ->and($usuario->tokens()->count())->toBe(1);

    $this->postJson('/api/v1/auth/login', ['email' => 'a@x.cl', 'password' => 'password'])->assertUnauthorized();
    $this->postJson('/api/v1/auth/login', ['email' => 'a@x.cl', 'password' => 'otra-clave-larga'])
        ->assertOk()->assertJsonPath('usuario.debe_cambiar_clave', false);

    // La sesión desde la que se cambió sigue valiendo; la otra ya no.
    $this->withToken($token)->getJson('/api/v1/user')->assertOk();
    app('auth')->forgetGuards();
    $this->withToken($otraSesion)->getJson('/api/v1/user')->assertUnauthorized();
});
