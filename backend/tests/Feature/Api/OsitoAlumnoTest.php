<?php

use App\Models\Estudiante;
use Illuminate\Foundation\Testing\RefreshDatabase;

require_once __DIR__.'/ayudasActividad.php';

uses(RefreshDatabase::class);

function ositoValido(array $cambios = []): array
{
    return array_replace([
        'look' => ['color' => 'cafe', 'gorro' => 'lana'],
        'compradas' => ['color-cafe', 'gorro-lana'],
    ], $cambios);
}

it('guarda el osito del niño y lo devuelve en /alumno/yo', function () {
    [, , $alumno, $token] = actEscenario();

    actComoAlumno($this, $token)->putJson('/api/v1/alumno/osito', ositoValido())->assertOk()
        ->assertJsonPath('osito.look.color', 'cafe')->assertJsonPath('osito.compradas', ['color-cafe', 'gorro-lana']);

    expect($alumno->fresh()->osito['look'])->toBe(['color' => 'cafe', 'gorro' => 'lana']);

    actComoAlumno($this, $token)->getJson('/api/v1/alumno/yo')->assertOk()
        ->assertJsonPath('estudiante.osito.look.gorro', 'lana')
        ->assertJsonPath('estudiante.osito.compradas', ['color-cafe', 'gorro-lana']);
});

it('rechaza artículos o valores desconocidos', function () {
    [, , , $token] = actEscenario();

    actComoAlumno($this, $token)->putJson('/api/v1/alumno/osito', ositoValido(['compradas' => ['color-cafe', 'corona-de-oro']]))->assertUnprocessable();
    actComoAlumno($this, $token)->putJson('/api/v1/alumno/osito', ositoValido(['look' => ['color' => 'negro']]))->assertUnprocessable();
    actComoAlumno($this, $token)->putJson('/api/v1/alumno/osito', ositoValido(['look' => ['color' => 'cafe', 'gorro' => 'corona']]))->assertUnprocessable();
    actComoAlumno($this, $token)->putJson('/api/v1/alumno/osito', ositoValido(['compradas' => ['color-cafe', 'color-cafe']]))->assertUnprocessable();
});

it('las compras ya guardadas no se pueden quitar', function () {
    [, , , $token] = actEscenario();
    actComoAlumno($this, $token)->putJson('/api/v1/alumno/osito', ositoValido())->assertOk();

    actComoAlumno($this, $token)->putJson('/api/v1/alumno/osito', ositoValido(['compradas' => ['color-cafe']]))->assertUnprocessable();
    actComoAlumno($this, $token)->putJson('/api/v1/alumno/osito', ositoValido(['compradas' => ['color-cafe', 'gorro-lana', 'lentes-redondos']]))->assertOk();
});

it('un token de docente no puede guardar el osito', function () {
    [$docente] = actEscenario();
    actComoDocente($this, $docente);

    $this->putJson('/api/v1/alumno/osito', ositoValido())->assertForbidden();
});

it('la docente ve el osito del niño en su ficha', function () {
    [$docente, , $alumno, $token] = actEscenario();
    actComoAlumno($this, $token)->putJson('/api/v1/alumno/osito', ositoValido())->assertOk();

    actComoDocente($this, $docente);
    $fila = collect($this->getJson('/api/v1/estudiantes')->assertOk()->json())->firstWhere('id', $alumno->id);
    expect($fila['osito']['compradas'])->toBe(['color-cafe', 'gorro-lana']);
    expect(Estudiante::find($alumno->id)->osito)->not->toBeNull();
});

it('no deja poner una prenda que no está comprada', function () {
    [, , , $token] = actEscenario();

    actComoAlumno($this, $token)->putJson('/api/v1/alumno/osito', ositoValido(['compradas' => ['color-cafe']]))->assertUnprocessable();
    actComoAlumno($this, $token)->putJson('/api/v1/alumno/osito', ositoValido(['look' => ['color' => 'celeste'], 'compradas' => []]))->assertOk();
});

it('con la tienda en pausa no se compra nada nuevo, pero se puede cambiar la ropa ya comprada', function () {
    [, , $alumno, $token] = actEscenario();
    actComoAlumno($this, $token)->putJson('/api/v1/alumno/osito', ositoValido())->assertOk();
    $alumno->forceFill(['tienda_pausada_hasta' => now()->addMinutes(30)])->save();

    actComoAlumno($this, $token)->putJson('/api/v1/alumno/osito', ositoValido(['compradas' => ['color-cafe', 'gorro-lana', 'lentes-redondos']]))->assertStatus(423);
    actComoAlumno($this, $token)->putJson('/api/v1/alumno/osito', ositoValido(['look' => ['color' => 'cafe']]))->assertOk();

    $this->travel(31)->minutes();
    actComoAlumno($this, $token)->putJson('/api/v1/alumno/osito', ositoValido(['compradas' => ['color-cafe', 'gorro-lana', 'lentes-redondos']]))->assertOk();
});
