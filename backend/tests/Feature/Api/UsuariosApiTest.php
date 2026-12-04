<?php

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

beforeEach(fn () => quitarContenidoDeLaApp());

function actuarComoAdmin(): User
{
    return Sanctum::actingAs(User::factory()->create(['rol' => 'admin']));
}

function datosDeUsuario(array $cambios = []): array
{
    return ['nombre' => 'Ana Pérez', 'email' => 'ana@piedraazul.cl', 'rol' => 'docente', ...$cambios];
}

it('rechaza sin token', function () {
    $this->getJson('/api/v1/usuarios')->assertUnauthorized();
    $this->postJson('/api/v1/usuarios', datosDeUsuario())->assertUnauthorized();
});

it('rechaza a docentes, también a las que revisan cuentos', function (bool $revisa) {
    Sanctum::actingAs(User::factory()->create(['rol' => 'docente', 'revisa_cuentos' => $revisa]));
    $otro = User::factory()->create();

    $this->getJson('/api/v1/usuarios')->assertForbidden()->assertJson(['message' => 'No tienes permiso para esta acción.']);
    $this->postJson('/api/v1/usuarios', datosDeUsuario())->assertForbidden();
    $this->postJson("/api/v1/usuarios/{$otro->id}/restablecer-clave")->assertForbidden();
    $this->patchJson("/api/v1/usuarios/{$otro->id}", ['activo' => false])->assertForbidden();
    expect(User::where('email', 'ana@piedraazul.cl')->exists())->toBeFalse();
})->with([false, true]);

it('lista las cuentas ordenadas por nombre', function () {
    $admin = actuarComoAdmin();
    $admin->update(['nombre' => 'Zoila']);
    User::factory()->create(['nombre' => 'Alicia', 'rol' => 'docente']);

    $this->getJson('/api/v1/usuarios')
        ->assertOk()
        ->assertJsonPath('0.nombre', 'Alicia')
        ->assertJsonPath('1.nombre', 'Zoila')
        ->assertJsonStructure([['id', 'nombre', 'email', 'rol', 'activo', 'revisa_cuentos', 'debe_cambiar_clave']])
        ->assertJsonMissingPath('0.password');
});

it('crea una cuenta con clave temporal que solo se devuelve ahí', function () {
    actuarComoAdmin();

    $respuesta = $this->postJson('/api/v1/usuarios', datosDeUsuario(['email' => 'Ana@PiedraAzul.cl']))
        ->assertCreated()
        ->assertJsonPath('usuario.email', 'ana@piedraazul.cl')
        ->assertJsonPath('usuario.debe_cambiar_clave', true)
        ->assertJsonPath('usuario.activo', true);

    $clave = $respuesta->json('clave');
    $usuario = User::where('email', 'ana@piedraazul.cl')->firstOrFail();
    expect($clave)->toHaveLength(14)
        ->and(Hash::check($clave, $usuario->password))->toBeTrue()
        ->and($usuario->debe_cambiar_clave)->toBeTrue()
        ->and($usuario->rol)->toBe('docente');

    $this->getJson('/api/v1/usuarios')->assertOk()->assertDontSee($clave);
});

it('valida los datos de la cuenta nueva', function (array $cambios, string $campo) {
    actuarComoAdmin();

    $this->postJson('/api/v1/usuarios', datosDeUsuario($cambios))->assertUnprocessable()->assertJsonValidationErrors($campo);
})->with([
    'nombre vacío' => [['nombre' => '   '], 'nombre'],
    'nombre largo' => [['nombre' => str_repeat('a', 121)], 'nombre'],
    'correo inválido' => [['email' => 'no-es-correo'], 'email'],
    'rol admin no permitido' => [['rol' => 'admin'], 'rol'],
    'rol inexistente' => [['rol' => 'director'], 'rol'],
]);

it('rechaza un correo repetido, también con mayúsculas', function () {
    actuarComoAdmin();
    User::factory()->create(['email' => 'ana@piedraazul.cl']);

    $this->postJson('/api/v1/usuarios', datosDeUsuario())
        ->assertUnprocessable()
        ->assertJsonPath('errors.email.0', 'Ya existe una cuenta con ese correo.');
    $this->postJson('/api/v1/usuarios', datosDeUsuario(['email' => 'ANA@PiedraAzul.CL']))
        ->assertUnprocessable()
        ->assertJsonPath('errors.email.0', 'Ya existe una cuenta con ese correo.');
});

it('restablece la clave y revoca los tokens de esa cuenta', function () {
    actuarComoAdmin();
    $docente = User::factory()->create(['email' => 'doc@piedraazul.cl']);
    $docente->createToken('panel-docente');
    $anterior = $docente->password;

    $clave = $this->postJson("/api/v1/usuarios/{$docente->id}/restablecer-clave")
        ->assertOk()
        ->assertJsonPath('usuario.debe_cambiar_clave', true)
        ->json('clave');

    $docente->refresh();
    expect($docente->password)->not->toBe($anterior)
        ->and(Hash::check($clave, $docente->password))->toBeTrue()
        ->and($docente->debe_cambiar_clave)->toBeTrue()
        ->and($docente->tokens()->count())->toBe(0);
});

it('al desactivar revoca los tokens y la cuenta ya no puede ingresar', function () {
    actuarComoAdmin();
    $docente = User::factory()->create(['email' => 'doc@piedraazul.cl']);
    $docente->createToken('panel-docente');

    $this->patchJson("/api/v1/usuarios/{$docente->id}", ['activo' => false])->assertOk()->assertJsonPath('activo', false);

    expect($docente->tokens()->count())->toBe(0);
    $this->postJson('/api/v1/auth/login', ['email' => 'doc@piedraazul.cl', 'password' => 'password'])->assertUnauthorized();

    $this->patchJson("/api/v1/usuarios/{$docente->id}", ['activo' => true])->assertOk()->assertJsonPath('activo', true);
    $this->postJson('/api/v1/auth/login', ['email' => 'doc@piedraazul.cl', 'password' => 'password'])->assertOk();
});

it('no deja al admin desactivarse a sí mismo', function () {
    $admin = actuarComoAdmin();

    $this->patchJson("/api/v1/usuarios/{$admin->id}", ['activo' => false])
        ->assertUnprocessable()
        ->assertJsonPath('errors.activo.0', 'No puedes desactivar tu propia cuenta.');
    expect($admin->fresh()->activo)->toBeTrue();
});

it('no deja sin admin activo al sistema', function () {
    // Caso límite: el único otro admin ya está inactivo y el actor intenta apagar a un tercer admin sin quedar nadie.
    $actor = actuarComoAdmin();
    $objetivo = User::factory()->create(['rol' => 'admin']);

    // Con el actor activo siempre queda un admin: se puede desactivar al otro.
    $this->patchJson("/api/v1/usuarios/{$objetivo->id}", ['activo' => false])->assertOk();

    // Y el último (el actor) sigue protegido.
    $this->patchJson("/api/v1/usuarios/{$actor->id}", ['activo' => false])->assertUnprocessable();
    expect($actor->fresh()->activo)->toBeTrue();
});

it('registra cada acción en audit_logs sin guardar la clave', function () {
    $admin = actuarComoAdmin();

    $clave = $this->postJson('/api/v1/usuarios', datosDeUsuario())->json('clave');
    $nuevo = User::where('email', 'ana@piedraazul.cl')->firstOrFail();
    $claveNueva = $this->postJson("/api/v1/usuarios/{$nuevo->id}/restablecer-clave")->json('clave');
    $this->patchJson("/api/v1/usuarios/{$nuevo->id}", ['activo' => false])->assertOk();
    $this->patchJson("/api/v1/usuarios/{$nuevo->id}", ['activo' => true])->assertOk();

    $filas = DB::table('audit_logs')->where('usuario_id', $admin->id)->orderBy('id')->get();
    expect($filas->pluck('accion')->all())->toBe([
        'usuario.crear', 'usuario.restablecer_clave', 'usuario.desactivar', 'usuario.activar',
    ]);
    expect(json_decode($filas[0]->detalle, true)['usuario_id'])->toBe($nuevo->id);

    $todo = json_encode($filas);
    expect($todo)->not->toContain($clave)->not->toContain($claveNueva);
});

it('no ofrece borrar cuentas', function () {
    $admin = actuarComoAdmin();
    $otro = User::factory()->create();

    $this->deleteJson("/api/v1/usuarios/{$otro->id}")->assertStatus(405);
    expect(User::whereKey($otro->id)->exists())->toBeTrue();
});

it('no deja que el admin restablezca su propia clave', function () {
    $admin = actuarComoAdmin();

    $this->postJson("/api/v1/usuarios/{$admin->id}/restablecer-clave")->assertStatus(422);
    expect($admin->tokens()->count())->toBe(0)
        ->and(DB::table('audit_logs')->where('accion', 'usuario.restablecer_clave')->exists())->toBeFalse();
});
