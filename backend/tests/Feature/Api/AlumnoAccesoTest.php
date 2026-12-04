<?php

use App\Models\Curso;
use App\Models\Estudiante;
use App\Models\Ingreso;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

beforeEach(fn () => RateLimiter::clear('alumno-login'));

function aulaConDocente(): array
{
    $docente = User::factory()->create(['rol' => 'docente']);
    $curso = Curso::create(['nombre' => 'Kínder '.fake()->unique()->lexify('???'), 'anio' => (int) now()->year, 'docente_id' => $docente->id]);
    $alumno = Estudiante::create(['curso_id' => $curso->id, 'nombre' => 'Luz', 'inicial_apellido' => 'R']);

    return [$docente, $curso, $alumno];
}

function emitirCodigo($test, User $docente, Estudiante $alumno): string
{
    Sanctum::actingAs($docente);

    return $test->postJson("/api/v1/estudiantes/{$alumno->id}/codigo")->assertOk()->json('codigo');
}

/** Los tests de alumno usan el token real en el encabezado, sin la sesión simulada de la docente. */
function conTokenAlumno($test, string $token)
{
    app('auth')->forgetGuards();

    return $test->withHeader('Authorization', 'Bearer '.$token);
}

it('la docente genera el código y el niño entra con él: token y lugar casa', function () {
    [$docente, , $alumno] = aulaConDocente();
    $codigo = emitirCodigo($this, $docente, $alumno);

    expect($codigo)->toMatch('/^\d{6}$/');
    app('auth')->forgetGuards();

    $login = $this->postJson('/api/v1/alumno/login', ['codigo' => $codigo])->assertOk()
        ->assertJsonPath('estudiante.id', $alumno->id)
        ->assertJsonStructure(['token', 'ingreso_id', 'estudiante' => ['id', 'nombre', 'inicial_apellido', 'curso_id', 'tema_visual', 'personaje']]);

    conTokenAlumno($this, $login->json('token'))->getJson('/api/v1/alumno/yo')->assertOk()
        ->assertJsonPath('lugar', 'casa')
        ->assertJsonPath('ingreso_id', $login->json('ingreso_id'))
        ->assertJsonMissingPath('sesion_aula');

    expect(DB::table('audit_logs')->where('accion', 'estudiante.codigo')->count())->toBe(1);
});

it('rechaza código inexistente, bloqueado e inactivo', function () {
    [$docente, , $alumno] = aulaConDocente();
    $codigo = emitirCodigo($this, $docente, $alumno);
    app('auth')->forgetGuards();
    $otro = $codigo === '000000' ? '000001' : '000000';

    $this->postJson('/api/v1/alumno/login', ['codigo' => $otro])->assertStatus(422)->assertJsonStructure(['message']);

    $alumno->forceFill(['bloqueado_hasta' => now()->addMinutes(5)])->save();
    $this->postJson('/api/v1/alumno/login', ['codigo' => $codigo])->assertStatus(423)->assertJsonPath('segundos', fn ($s) => $s > 0 && $s <= 300);

    $alumno->forceFill(['bloqueado_hasta' => null, 'activo' => false])->save();
    $this->postJson('/api/v1/alumno/login', ['codigo' => $codigo])->assertStatus(422);
});

it('un token de alumno recibe 403 en las rutas de personal', function () {
    [$docente, , $alumno] = aulaConDocente();
    $codigo = emitirCodigo($this, $docente, $alumno);
    app('auth')->forgetGuards();
    $token = $this->postJson('/api/v1/alumno/login', ['codigo' => $codigo])->json('token');

    foreach ([
        ['getJson', '/api/v1/estudiantes'],
        ['getJson', '/api/v1/cuentos'],
        ['getJson', '/api/v1/user'],
        ['getJson', '/api/v1/usuarios'],
        ['getJson', '/api/v1/cursos'],
        ['postJson', '/api/v1/audio'],
        ['postJson', '/api/v1/cuentos/generar'],
        ['postJson', '/api/v1/cuentos/calentar'],
        ['postJson', '/api/v1/auth/logout'],
        ['postJson', '/api/v1/auth/cambiar-clave'],
        ['postJson', "/api/v1/estudiantes/{$alumno->id}/codigo"],
    ] as [$metodo, $ruta]) {
        conTokenAlumno($this, $token)->{$metodo}($ruta)->assertForbidden();
    }
});

it('un token de docente no sirve en las rutas del alumno', function () {
    [$docente] = aulaConDocente();
    Sanctum::actingAs($docente);

    $this->getJson('/api/v1/alumno/yo')->assertForbidden();
    $this->postJson('/api/v1/alumno/salir')->assertForbidden();
});

it('una docente de otro curso no puede generar código', function () {
    [, $curso, $alumno] = aulaConDocente();
    Sanctum::actingAs(User::factory()->create(['rol' => 'docente']));

    $this->postJson("/api/v1/estudiantes/{$alumno->id}/codigo")->assertNotFound()->assertJsonMissing(['codigo']);
    expect(Estudiante::find($alumno->id)->codigo_acceso_hash)->toBeNull();
});

it('sin la clave del servidor, los endpoints de código responden 503', function () {
    [$docente, , $alumno] = aulaConDocente();
    config(['app.codigo_acceso_clave' => null]);
    Sanctum::actingAs($docente);

    $this->postJson("/api/v1/estudiantes/{$alumno->id}/codigo")->assertStatus(503)->assertJsonStructure(['message']);
    $this->postJson('/api/v1/alumno/login', ['codigo' => '123456'])->assertStatus(503);
});

it('regenerar el código revoca los tokens previos y el código viejo ya no entra', function () {
    [$docente, , $alumno] = aulaConDocente();
    $viejo = emitirCodigo($this, $docente, $alumno);
    app('auth')->forgetGuards();
    $token = $this->postJson('/api/v1/alumno/login', ['codigo' => $viejo])->json('token');

    $nuevo = emitirCodigo($this, $docente, $alumno);
    app('auth')->forgetGuards();

    conTokenAlumno($this, $token)->getJson('/api/v1/alumno/yo')->assertUnauthorized();
    $this->flushHeaders();
    if ($nuevo !== $viejo) {
        $this->postJson('/api/v1/alumno/login', ['codigo' => $viejo])->assertStatus(422);
    }
    $this->postJson('/api/v1/alumno/login', ['codigo' => $nuevo])->assertOk();
});

it('limita el login a 10 por minuto por IP', function () {
    foreach (range(1, 10) as $i) {
        $this->postJson('/api/v1/alumno/login', ['codigo' => '000000'])->assertStatus(422);
    }
    $this->postJson('/api/v1/alumno/login', ['codigo' => '000000'])->assertStatus(429);
});

it('un curso entero entra a la vez desde la IP compartida del liceo: los ingresos correctos no gastan el tope', function () {
    [$docente, , $alumno] = aulaConDocente();
    $codigo = emitirCodigo($this, $docente, $alumno);
    app('auth')->forgetGuards();

    foreach (range(1, 35) as $i) {
        $this->postJson('/api/v1/alumno/login', ['codigo' => $codigo])->assertOk();
    }
    // Y unos pocos errores de tipeo en medio tampoco bloquean al resto.
    foreach (range(1, 5) as $i) {
        $this->postJson('/api/v1/alumno/login', ['codigo' => '000000'])->assertStatus(422);
    }
    $this->postJson('/api/v1/alumno/login', ['codigo' => $codigo])->assertOk();
});

it('el tope diario de fallos por IP sigue frenando a quien adivina despacio', function () {
    foreach (range(1, 100) as $i) {
        $this->travel(61)->seconds();
        $this->postJson('/api/v1/alumno/login', ['codigo' => '000000'])->assertStatus(422);
    }
    $this->travel(61)->seconds();
    $this->postJson('/api/v1/alumno/login', ['codigo' => '000000'])->assertStatus(429)->assertHeader('Retry-After');
});

it('desde la IP conocida del liceo, un día de errores de tipeo no deja a todos afuera', function () {
    [$docente, , $alumno] = aulaConDocente();
    $codigo = emitirCodigo($this, $docente, $alumno);
    app('auth')->forgetGuards();
    $this->postJson('/api/v1/alumno/login', ['codigo' => $codigo])->assertOk(); // la IP queda conocida

    foreach (range(1, 150) as $i) {
        $this->travel(61)->seconds();
        $this->postJson('/api/v1/alumno/login', ['codigo' => '000000'])->assertStatus(422);
    }
    $this->postJson('/api/v1/alumno/login', ['codigo' => $codigo])->assertOk();
});

it('desde una IP del liceo (LICEO_IPS) el ingreso queda como «liceo»; desde otra, «casa»', function () {
    [$docente, , $alumno] = aulaConDocente();
    $codigo = emitirCodigo($this, $docente, $alumno);
    app('auth')->forgetGuards();

    config(['app.liceo_ips' => '10.0.0.0/8, 127.0.0.1']);
    $login = $this->postJson('/api/v1/alumno/login', ['codigo' => $codigo])->assertOk()->assertJsonPath('lugar', 'liceo');
    expect(Ingreso::find($login->json('ingreso_id'))->lugar)->toBe('liceo');

    config(['app.liceo_ips' => '10.0.0.0/8']);
    $this->postJson('/api/v1/alumno/login', ['codigo' => $codigo])->assertOk()->assertJsonPath('lugar', 'casa');

    config(['app.liceo_ips' => '']);
    $this->postJson('/api/v1/alumno/login', ['codigo' => $codigo])->assertOk()->assertJsonPath('lugar', 'casa');
});

it('salir deja fin_at y el token deja de servir', function () {
    [$docente, , $alumno] = aulaConDocente();
    $codigo = emitirCodigo($this, $docente, $alumno);
    app('auth')->forgetGuards();
    $login = $this->postJson('/api/v1/alumno/login', ['codigo' => $codigo]);

    conTokenAlumno($this, $login->json('token'))->postJson('/api/v1/alumno/salir')->assertNoContent();
    expect(Ingreso::find($login->json('ingreso_id'))->fin_at)->not->toBeNull();

    app('auth')->forgetGuards();
    conTokenAlumno($this, $login->json('token'))->getJson('/api/v1/alumno/yo')->assertUnauthorized();
});

it('la base guarda solo el HMAC del código', function () {
    [$docente, , $alumno] = aulaConDocente();
    $codigo = emitirCodigo($this, $docente, $alumno);

    $hash = DB::table('estudiantes')->where('id', $alumno->id)->value('codigo_acceso_hash');
    expect($hash)->toMatch('/^[0-9a-f]{64}$/')
        ->and($hash)->toBe(hash_hmac('sha256', $codigo, config('app.codigo_acceso_clave')))
        ->and($hash)->not->toContain($codigo)
        ->and(json_encode(DB::table('audit_logs')->get()))->not->toContain($codigo);
});
