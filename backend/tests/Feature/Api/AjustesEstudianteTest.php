<?php

use App\Models\Curso;
use App\Models\Estudiante;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

beforeEach(fn () => RateLimiter::clear('alumno-login'));

function aulaDeAjustes(): array
{
    $docente = User::factory()->create(['rol' => 'docente']);
    $curso = Curso::create(['nombre' => 'Kínder '.fake()->unique()->lexify('???'), 'anio' => (int) now()->year, 'docente_id' => $docente->id]);
    $alumno = Estudiante::create(['curso_id' => $curso->id, 'nombre' => 'Luz', 'inicial_apellido' => 'R']);

    return [$docente, $alumno];
}

function ajustes(): array
{
    return [
        'tema_visual' => 'calida',
        'voz' => 'catalina-cl',
        'nota_docente' => 'Se calma con música suave',
        'apoyos' => [
            ['apoyo' => 'vozLenta', 'activo' => true, 'motivo' => 'Procesa más lento', 'desde' => '2026-03-01'],
            ['apoyo' => 'barrido', 'activo' => true],
        ],
    ];
}

it('la docente cambia color, voz, apoyos y nota y el listado los devuelve', function () {
    [$docente, $alumno] = aulaDeAjustes();
    Sanctum::actingAs($docente);

    $this->patchJson("/api/v1/estudiantes/{$alumno->id}", ajustes())->assertOk()
        ->assertJsonPath('tema_visual', 'calida')
        ->assertJsonPath('apoyos.vozLenta.activo', true);

    $lista = $this->getJson('/api/v1/estudiantes')->assertOk()->json();
    expect($lista[0])->toMatchArray(['tema_visual' => 'calida', 'voz' => 'catalina-cl', 'nota_docente' => 'Se calma con música suave'])
        ->and($lista[0]['apoyos']['vozLenta'])->toMatchArray(['activo' => true, 'motivo' => 'Procesa más lento', 'desde' => '2026-03-01'])
        ->and($lista[0]['apoyos'])->toHaveKey('barrido');

    $registro = DB::table('audit_logs')->where('accion', 'estudiante.editar')->first();
    expect($registro->detalle)->not->toContain('música')->not->toContain('Procesa');
});

it('desactivar un apoyo borra su fila y conserva el desde de los demás', function () {
    [$docente, $alumno] = aulaDeAjustes();
    Sanctum::actingAs($docente);
    $this->patchJson("/api/v1/estudiantes/{$alumno->id}", ajustes())->assertOk();

    $this->patchJson("/api/v1/estudiantes/{$alumno->id}", ['apoyos' => [
        ['apoyo' => 'vozLenta', 'activo' => false],
        ['apoyo' => 'barrido', 'activo' => true, 'motivo' => 'Nuevo'],
    ]])->assertOk();

    expect(DB::table('estudiante_apoyos')->where('estudiante_id', $alumno->id)->pluck('apoyo')->all())->toBe(['barrido']);
});

it('la docente puede ocultarle la tienda del osito a un niño (apoyo sinTienda)', function () {
    [$docente, $alumno] = aulaDeAjustes();
    Sanctum::actingAs($docente);

    $this->patchJson("/api/v1/estudiantes/{$alumno->id}", ['apoyos' => [['apoyo' => 'sinTienda', 'activo' => true]]])
        ->assertOk()->assertJsonPath('apoyos.sinTienda.activo', true);

    expect(DB::table('estudiante_apoyos')->where('estudiante_id', $alumno->id)->pluck('apoyo')->all())->toBe(['sinTienda']);
});

it('el niño ve tema, voz y apoyos como flags y nunca la nota ni los motivos', function () {
    [$docente, $alumno] = aulaDeAjustes();
    Sanctum::actingAs($docente);
    $this->patchJson("/api/v1/estudiantes/{$alumno->id}", ajustes())->assertOk();
    $codigo = $this->postJson("/api/v1/estudiantes/{$alumno->id}/codigo")->json('codigo');
    app('auth')->forgetGuards();

    $login = $this->postJson('/api/v1/alumno/login', ['codigo' => $codigo])->assertOk()
        ->assertJsonPath('estudiante.tema_visual', 'calida')
        ->assertJsonPath('estudiante.voz', 'catalina-cl')
        ->assertJsonPath('estudiante.apoyos.vozLenta', true);
    expect($login->getContent())->not->toContain('música')->not->toContain('Procesa')->not->toContain('nota_docente');

    app('auth')->forgetGuards();
    $yo = $this->withHeader('Authorization', 'Bearer '.$login->json('token'))->getJson('/api/v1/alumno/yo')->assertOk()
        ->assertJsonPath('estudiante.tema_visual', 'calida')
        ->assertJsonPath('estudiante.apoyos.barrido', true);
    expect($yo->getContent())->not->toContain('música')->not->toContain('Procesa')->not->toContain('nota_docente');
});

it('rechaza un tema inválido, un curso ajeno y el token de un alumno', function () {
    [$docente, $alumno] = aulaDeAjustes();
    Sanctum::actingAs($docente);
    $this->patchJson("/api/v1/estudiantes/{$alumno->id}", ['tema_visual' => 'neon'])->assertStatus(422);

    $codigo = $this->postJson("/api/v1/estudiantes/{$alumno->id}/codigo")->json('codigo');

    [$otra] = aulaDeAjustes();
    Sanctum::actingAs($otra);
    $this->patchJson("/api/v1/estudiantes/{$alumno->id}", ['tema_visual' => 'calida'])->assertNotFound();

    app('auth')->forgetGuards();
    $token = $this->postJson('/api/v1/alumno/login', ['codigo' => $codigo])->json('token');
    app('auth')->forgetGuards();
    $this->withHeader('Authorization', 'Bearer '.$token)->patchJson("/api/v1/estudiantes/{$alumno->id}", ['tema_visual' => 'calida'])->assertForbidden();
});
