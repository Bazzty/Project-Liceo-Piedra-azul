<?php

use App\Http\Controllers\Api\V1\AlumnoAccesoController;
use App\Models\Curso;
use App\Models\Estudiante;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

require_once __DIR__.'/ayudasActividad.php';

uses(RefreshDatabase::class);

function tareaToken(Estudiante $e): string
{
    return AlumnoAccesoController::abrirIngreso($e, 'casa')['token'];
}

function tareaCompletar($test, string $token, string $cuento): void
{
    actComoAlumno($test, $token)->postJson('/api/v1/alumno/registros', ['progresos' => [
        ['cuento' => $cuento, 'completado' => true, 'ultimo_acceso_at' => now()->subMinute()->toIso8601String()],
    ]])->assertOk()->assertJsonPath('aceptados', 1);
}

it('crea tareas para todo el curso y para dos niños, y cada niño ve solo las suyas', function () {
    [$docente, $curso, $luz, $tokenLuz] = actEscenario('Luz');
    $teo = Estudiante::create(['curso_id' => $curso->id, 'nombre' => 'Teo', 'inicial_apellido' => 'M']);
    $ana = Estudiante::create(['curso_id' => $curso->id, 'nombre' => 'Ana', 'inicial_apellido' => 'P']);
    [$a, $b] = actCuentos();

    actComoDocente($this, $docente);
    $todos = $this->postJson("/api/v1/cursos/{$curso->id}/tareas", ['cuento' => $a->clave_app, 'para_todo_el_curso' => true, 'nota' => ' Lee con calma '])
        ->assertCreated()->assertJsonPath('cuento', $a->clave_app)->assertJsonPath('nota', 'Lee con calma')->assertJsonPath('para_todo_el_curso', true)
        ->assertJsonCount(3, 'estudiantes');
    // Para todo el curso no hay filas en tarea_estudiante.
    expect(DB::table('tarea_estudiante')->count())->toBe(0);

    $dos = $this->postJson("/api/v1/cursos/{$curso->id}/tareas", [
        'cuento' => $b->id, 'para_todo_el_curso' => false, 'estudiante_ids' => [$luz->id, $teo->id], 'limite' => now()->addWeek()->format('Y-m-d'),
    ])->assertCreated()->assertJsonPath('cuento', $b->clave_app)->assertJsonPath('limite', now()->addWeek()->format('Y-m-d'))->assertJsonCount(2, 'estudiantes');
    expect(DB::table('tarea_estudiante')->where('tarea_id', $dos->json('id'))->count())->toBe(2)
        ->and(DB::table('audit_logs')->where('accion', 'tarea.crear')->count())->toBe(2);

    $ver = fn (Estudiante $e, ?string $token = null) => actComoAlumno($this, $token ?? tareaToken($e))->getJson('/api/v1/alumno/tareas')->assertOk()->json();
    expect(collect($ver($luz, $tokenLuz))->pluck('id')->all())->toEqualCanonicalizing([$todos->json('id'), $dos->json('id')])
        ->and(collect($ver($teo))->pluck('id')->all())->toEqualCanonicalizing([$todos->json('id'), $dos->json('id')])
        ->and(collect($ver($ana))->pluck('id')->all())->toBe([$todos->json('id')]);

    $primera = collect($ver($ana))->first();
    expect(array_keys($primera))->toBe(['id', 'cuento', 'titulo', 'limite', 'nota', 'hecha'])
        ->and($primera['hecha'])->toBeFalse()->and($primera['nota'])->toBe('Lee con calma');

    // Un niño de otro curso no ve nada de esto.
    $otroCurso = Curso::create(['nombre' => 'Otro '.Str::random(5), 'anio' => (int) now()->year, 'docente_id' => $docente->id]);
    $ajeno = Estudiante::create(['curso_id' => $otroCurso->id, 'nombre' => 'Iván', 'inicial_apellido' => 'G']);
    expect($ver($ajeno))->toBe([]);
});

it('la tarea queda hecha para el niño cuando completa el cuento, y se ve el estado por niño', function () {
    [$docente, $curso, $luz, $tokenLuz] = actEscenario('Luz');
    $teo = Estudiante::create(['curso_id' => $curso->id, 'nombre' => 'Teo', 'inicial_apellido' => 'M']);
    [$a] = actCuentos();
    actComoDocente($this, $docente)->postJson("/api/v1/cursos/{$curso->id}/tareas", ['cuento' => $a->clave_app, 'para_todo_el_curso' => true])->assertCreated();

    tareaCompletar($this, $tokenLuz, $a->clave_app);

    actComoAlumno($this, $tokenLuz)->getJson('/api/v1/alumno/tareas')->assertOk()->assertJsonPath('0.hecha', true);
    actComoAlumno($this, tareaToken($teo))->getJson('/api/v1/alumno/tareas')->assertOk()->assertJsonPath('0.hecha', false);

    $lista = actComoDocente($this, $docente)->getJson("/api/v1/cursos/{$curso->id}/tareas")->assertOk()->assertJsonCount(1);
    $estados = collect($lista->json('0.estudiantes'))->pluck('estado', 'id')->all();
    expect($estados)->toBe([$luz->id => 'hecha', $teo->id => 'pendiente']);
});

it('calcula atrasada con el límite, y el niño deja de ver tareas vencidas hace más de 7 días', function () {
    [$docente, $curso, $luz, $tokenLuz] = actEscenario('Luz');
    [$a, $b] = actCuentos();
    $crear = fn ($cuento, $dias) => DB::table('tareas')->insert([
        'id' => actUlid(), 'curso_id' => $curso->id, 'cuento_id' => $cuento->id, 'creada_por' => $docente->id,
        'para_todo_el_curso' => true, 'limite' => now('America/Santiago')->subDays($dias)->toDateString(), 'created_at' => now(), 'updated_at' => now(),
    ]);
    $crear($a, 2);  // vencida hace 2 días: visible y atrasada
    $crear($b, 10); // vencida hace 10 días: el niño ya no la ve

    $ids = actComoAlumno($this, $tokenLuz)->getJson('/api/v1/alumno/tareas')->assertOk();
    expect($ids->json())->toHaveCount(1)->and($ids->json('0.cuento'))->toBe($a->clave_app);

    $lista = actComoDocente($this, $docente)->getJson("/api/v1/cursos/{$curso->id}/tareas")->assertOk()->assertJsonCount(2);
    expect(collect($lista->json())->pluck('estudiantes.0.estado')->unique()->all())->toBe(['atrasada']);

    $resumen = $this->getJson("/api/v1/cursos/{$curso->id}/resumen")->assertOk();
    expect($resumen->json('estudiantes.0.tareas_atrasadas'))->toBe(2);

    tareaCompletar($this, $tokenLuz, $a->clave_app);
    actComoDocente($this, $docente);
    expect($this->getJson("/api/v1/cursos/{$curso->id}/resumen")->json('estudiantes.0.tareas_atrasadas'))->toBe(1);
});

it('borra una tarea y lo anota; solo quien ve el curso puede', function () {
    [$docente, $curso, , $tokenLuz] = actEscenario();
    [$a] = actCuentos();
    $id = actComoDocente($this, $docente)->postJson("/api/v1/cursos/{$curso->id}/tareas", ['cuento' => $a->clave_app, 'para_todo_el_curso' => true])->json('id');

    $otra = User::factory()->create(['rol' => 'docente']);
    actComoDocente($this, $otra)->deleteJson("/api/v1/tareas/$id")->assertNotFound();
    actComoDocente($this, $otra)->getJson("/api/v1/cursos/{$curso->id}/tareas")->assertNotFound();
    actComoDocente($this, $otra)->postJson("/api/v1/cursos/{$curso->id}/tareas", ['cuento' => $a->clave_app, 'para_todo_el_curso' => true])->assertNotFound();
    expect(DB::table('tareas')->count())->toBe(1);

    actComoDocente($this, $docente)->deleteJson("/api/v1/tareas/$id")->assertNoContent();
    expect(DB::table('tareas')->count())->toBe(0)->and(DB::table('audit_logs')->where('accion', 'tarea.borrar')->count())->toBe(1);
    $this->deleteJson("/api/v1/tareas/$id")->assertNotFound();

    actComoAlumno($this, $tokenLuz)->getJson('/api/v1/alumno/tareas')->assertOk()->assertJson([]);
});

it('valida la tarea: cuento, destinatarios, curso y fecha', function () {
    [$docente, $curso, $luz] = actEscenario();
    $otroCurso = Curso::create(['nombre' => 'Otro '.Str::random(5), 'anio' => (int) now()->year, 'docente_id' => $docente->id]);
    $ajeno = Estudiante::create(['curso_id' => $otroCurso->id, 'nombre' => 'Iván', 'inicial_apellido' => 'G']);
    [$a] = actCuentos();
    $url = "/api/v1/cursos/{$curso->id}/tareas";
    actComoDocente($this, $docente);

    $this->postJson($url, ['para_todo_el_curso' => true])->assertStatus(422)->assertJsonValidationErrors('cuento');
    $this->postJson($url, ['cuento' => 'no-existe', 'para_todo_el_curso' => true])->assertStatus(422)->assertJsonValidationErrors('cuento');
    $this->postJson($url, ['cuento' => $a->clave_app, 'para_todo_el_curso' => false])->assertStatus(422)->assertJsonValidationErrors('estudiante_ids');
    $this->postJson($url, ['cuento' => $a->clave_app, 'para_todo_el_curso' => false, 'estudiante_ids' => []])->assertStatus(422)->assertJsonValidationErrors('estudiante_ids');
    $this->postJson($url, ['cuento' => $a->clave_app, 'para_todo_el_curso' => false, 'estudiante_ids' => [$luz->id, $ajeno->id]])->assertStatus(422)->assertJsonValidationErrors('estudiante_ids');
    $this->postJson($url, ['cuento' => $a->clave_app, 'para_todo_el_curso' => true, 'limite' => now()->subDays(2)->format('Y-m-d')])->assertStatus(422)->assertJsonValidationErrors('limite');
    $this->postJson($url, ['cuento' => $a->clave_app, 'para_todo_el_curso' => true, 'nota' => str_repeat('a', 301)])->assertStatus(422)->assertJsonValidationErrors('nota');
    expect(DB::table('tareas')->count())->toBe(0);

    // Hoy sí vale como límite.
    $this->postJson($url, ['cuento' => $a->clave_app, 'para_todo_el_curso' => true, 'limite' => now('America/Santiago')->toDateString()])->assertCreated();
});
