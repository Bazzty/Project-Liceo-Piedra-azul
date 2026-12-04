<?php

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;

uses(RefreshDatabase::class);

beforeEach(fn () => quitarContenidoDeLaApp());

it('crea un admin con clave temporal', function () {
    $this->artisan('admin:crear', ['email' => 'Admin@PiedraAzul.cl', 'nombre' => 'Admin Liceo'])
        ->expectsOutputToContain('Administrador creado: admin@piedraazul.cl')
        ->expectsOutputToContain('no se vuelve a mostrar')
        ->assertSuccessful();

    $admin = User::where('email', 'admin@piedraazul.cl')->firstOrFail();
    expect($admin->rol)->toBe('admin')
        ->and($admin->activo)->toBeTrue()
        ->and($admin->debe_cambiar_clave)->toBeTrue()
        ->and($admin->nombre)->toBe('Admin Liceo');
});

it('no toca una cuenta que ya existe', function () {
    $existente = User::factory()->create(['email' => 'admin@piedraazul.cl', 'rol' => 'docente', 'nombre' => 'Original']);
    $hash = $existente->password;

    $this->artisan('admin:crear', ['email' => 'ADMIN@piedraazul.cl', 'nombre' => 'Otro'])->assertFailed();

    $existente->refresh();
    expect($existente->rol)->toBe('docente')
        ->and($existente->nombre)->toBe('Original')
        ->and($existente->password)->toBe($hash)
        ->and(Hash::check('password', $existente->password))->toBeTrue()
        ->and(User::count())->toBe(1);
});

it('rechaza un correo inválido', function () {
    $this->artisan('admin:crear', ['email' => 'no-es-correo', 'nombre' => 'X'])->assertFailed();
    expect(User::count())->toBe(0);
});
