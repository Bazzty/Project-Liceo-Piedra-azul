<?php

use App\Models\Curso;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

function cursoDe(User $docente, string $nombre): Curso
{
    return Curso::create(['nombre' => $nombre, 'anio' => 2026, 'docente_id' => $docente->id]);
}

it('quien crea un curso queda asignada y lo ve', function () {
    $titular = User::factory()->create(['rol' => 'docente']);
    $curso = cursoDe($titular, 'Kínder A');

    Sanctum::actingAs($titular);
    $this->getJson('/api/v1/cursos')->assertOk()->assertJsonPath('0.id', $curso->id)
        ->assertJsonPath('0.docentes.0.id', $titular->id);
});

it('el admin asigna un curso a otra docente activa y ambas lo ven', function () {
    $admin = User::factory()->create(['rol' => 'admin']);
    $titular = User::factory()->create(['rol' => 'docente']);
    $pie = User::factory()->create(['rol' => 'docente', 'revisa_cuentos' => true]);
    $curso = cursoDe($titular, 'Kínder A');
    cursoDe($titular, 'Kínder B');

    Sanctum::actingAs($admin);
    $this->putJson("/api/v1/usuarios/{$pie->id}/cursos", ['curso_ids' => [$curso->id]])
        ->assertOk()->assertJsonPath('curso_ids', [$curso->id])->assertJsonPath('cursos_sin_docente', []);
    $this->getJson('/api/v1/usuarios')->assertOk();

    Sanctum::actingAs($pie);
    $this->getJson('/api/v1/cursos')->assertJsonCount(1)->assertJsonPath('0.nombre', 'Kínder A');
    $this->getJson("/api/v1/cursos/{$curso->id}/calendario")->assertOk();

    Sanctum::actingAs($titular);
    $this->getJson('/api/v1/cursos')->assertJsonCount(2);

    $registro = DB::table('audit_logs')->where('accion', 'usuario.cursos')->first();
    expect(json_decode($registro->detalle, true))->toMatchArray(['usuario_id' => $pie->id, 'agregados' => [$curso->id], 'quitados' => []]);
});

it('quitar un curso deja de mostrarlo y avisa si queda sin docente', function () {
    $admin = User::factory()->create(['rol' => 'admin']);
    $titular = User::factory()->create(['rol' => 'docente']);
    $curso = cursoDe($titular, 'Kínder A');

    Sanctum::actingAs($admin);
    $this->putJson("/api/v1/usuarios/{$titular->id}/cursos", ['curso_ids' => []])
        ->assertOk()->assertJsonPath('cursos_sin_docente', ['Kínder A']);

    Sanctum::actingAs($titular);
    $this->getJson('/api/v1/cursos')->assertJsonCount(0);
    $this->getJson("/api/v1/cursos/{$curso->id}/calendario")->assertNotFound();
});

it('no se asignan cursos a cuentas inactivas ni al admin', function () {
    $admin = User::factory()->create(['rol' => 'admin']);
    $inactiva = User::factory()->create(['rol' => 'docente', 'activo' => false]);
    $curso = cursoDe(User::factory()->create(['rol' => 'docente']), 'Kínder A');

    Sanctum::actingAs($admin);
    $this->putJson("/api/v1/usuarios/{$inactiva->id}/cursos", ['curso_ids' => [$curso->id]])
        ->assertJsonValidationErrors(['curso_ids' => 'Activa la cuenta antes de asignarle cursos.']);
    $this->putJson("/api/v1/usuarios/{$admin->id}/cursos", ['curso_ids' => [$curso->id]])->assertUnprocessable();
    $this->putJson("/api/v1/usuarios/{$inactiva->id}/cursos", ['curso_ids' => ['no-existe']])->assertUnprocessable();
});

it('solo el admin asigna cursos', function () {
    $docente = User::factory()->create(['rol' => 'docente']);
    Sanctum::actingAs($docente);

    $this->putJson("/api/v1/usuarios/{$docente->id}/cursos", ['curso_ids' => []])->assertForbidden();
});

it('la docente asignada ve los estudiantes del curso; si se le quita, deja de verlos', function () {
    $admin = User::factory()->create(['rol' => 'admin']);
    $titular = User::factory()->create(['rol' => 'docente']);
    $pie = User::factory()->create(['rol' => 'docente']);
    $curso = cursoDe($titular, 'Kínder A');
    $curso->estudiantes()->create(['nombre' => 'Niño de prueba', 'activo' => true]);

    Sanctum::actingAs($admin);
    $this->putJson("/api/v1/usuarios/{$pie->id}/cursos", ['curso_ids' => [$curso->id]])->assertOk();

    Sanctum::actingAs($pie);
    $this->getJson('/api/v1/estudiantes')->assertOk()->assertJsonCount(1);

    Sanctum::actingAs($admin);
    $this->putJson("/api/v1/usuarios/{$pie->id}/cursos", ['curso_ids' => []])->assertOk();

    Sanctum::actingAs($pie);
    $this->getJson('/api/v1/estudiantes')->assertOk()->assertJsonCount(0);
});
