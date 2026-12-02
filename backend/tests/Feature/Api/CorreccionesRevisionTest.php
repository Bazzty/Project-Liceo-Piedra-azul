<?php

use App\Http\Controllers\Api\V1\AlumnoAccesoController;
use App\Models\Cuento;
use App\Models\Estudiante;
use App\Models\SesionAula;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;

require_once __DIR__.'/ayudasActividad.php';

uses(RefreshDatabase::class);

beforeEach(function () {
    RateLimiter::clear('alumno-login');
    RateLimiter::clear(AlumnoAccesoController::CLAVE_FALLOS);
});

// ---- 1. Tope global de intentos fallidos del ingreso con código

it('los intentos fallidos desde distintas IP cuentan en un tope global', function () {
    foreach (['10.0.0.1', '10.0.0.2', '10.0.0.3'] as $ip) {
        $this->withServerVariables(['REMOTE_ADDR' => $ip])->postJson('/api/v1/alumno/login', ['codigo' => '123456'])->assertUnprocessable();
    }

    expect(RateLimiter::attempts(AlumnoAccesoController::CLAVE_FALLOS))->toBe(3);
});

it('superado el tope global, el ingreso responde 429 aunque cambie la IP y aunque el código sea bueno', function () {
    [$docente, , $alumno] = actEscenario();
    actComoDocente($this, $docente);
    $codigo = $this->postJson("/api/v1/estudiantes/{$alumno->id}/codigo")->assertOk()->json('codigo');
    app('auth')->forgetGuards();
    $this->flushHeaders();

    for ($i = 0; $i < AlumnoAccesoController::MAX_FALLOS; $i++) {
        RateLimiter::hit(AlumnoAccesoController::CLAVE_FALLOS, AlumnoAccesoController::VENTANA_FALLOS);
    }

    $this->withServerVariables(['REMOTE_ADDR' => '203.0.113.77'])->postJson('/api/v1/alumno/login', ['codigo' => $codigo])
        ->assertStatus(429)->assertHeader('Retry-After');
});

it('superado el tope global, una IP con un ingreso correcto reciente sigue entrando', function () {
    [$docente, , $alumno] = actEscenario();
    actComoDocente($this, $docente);
    $codigo = $this->postJson("/api/v1/estudiantes/{$alumno->id}/codigo")->assertOk()->json('codigo');
    app('auth')->forgetGuards();
    $this->flushHeaders();

    $conocida = ['REMOTE_ADDR' => '198.51.100.20'];
    $this->withServerVariables($conocida)->postJson('/api/v1/alumno/login', ['codigo' => $codigo])->assertOk();

    for ($i = 0; $i < AlumnoAccesoController::MAX_FALLOS; $i++) {
        RateLimiter::hit(AlumnoAccesoController::CLAVE_FALLOS, AlumnoAccesoController::VENTANA_FALLOS);
    }

    $this->withServerVariables($conocida)->postJson('/api/v1/alumno/login', ['codigo' => $codigo])->assertOk();
    $this->withServerVariables($conocida)->postJson('/api/v1/alumno/login', ['codigo' => '000000'])->assertUnprocessable();
    $this->withServerVariables(['REMOTE_ADDR' => '203.0.113.99'])->postJson('/api/v1/alumno/login', ['codigo' => $codigo])->assertStatus(429);
});

it('los ingresos correctos no gastan el tope global', function () {
    [$docente, , $alumno] = actEscenario();
    actComoDocente($this, $docente);
    $codigo = $this->postJson("/api/v1/estudiantes/{$alumno->id}/codigo")->assertOk()->json('codigo');
    app('auth')->forgetGuards();
    $this->flushHeaders();

    $this->postJson('/api/v1/alumno/login', ['codigo' => $codigo])->assertOk();

    expect(RateLimiter::attempts(AlumnoAccesoController::CLAVE_FALLOS))->toBe(0);
});

it('sin TRUSTED_PROXIES se ignora X-Forwarded-For', function () {
    [$docente, $curso] = actEscenario();
    actComoDocente($this, $docente);

    $this->withHeader('X-Forwarded-For', '198.51.100.9')
        ->postJson("/api/v1/cursos/{$curso->id}/sesion-aula", ['agenda_primero' => 'leer', 'agenda_despues' => 'hablar'])->assertCreated();

    expect(DB::table('audit_logs')->where('accion', 'sesion_aula.abrir')->value('ip'))->not->toBe('198.51.100.9');
});

// ---- 2. Sesión de aula: abrir/cerrar sin 500

it('abrir dos veces seguidas deja una sola sesión vigente', function () {
    [$docente, $curso] = actEscenario();
    actComoDocente($this, $docente);
    $cuerpo = ['agenda_primero' => 'leer', 'agenda_despues' => 'hablar'];

    $primera = $this->postJson("/api/v1/cursos/{$curso->id}/sesion-aula", $cuerpo)->assertCreated()->json('id');
    $this->postJson("/api/v1/cursos/{$curso->id}/sesion-aula", $cuerpo)->assertOk()->assertJsonPath('id', $primera);

    expect(SesionAula::where('curso_id', $curso->id)->count())->toBe(1);
});

it('cerrar una sesión ya vencida es posible aunque haya otra más nueva, y cerrar de nuevo es idempotente', function () {
    [$docente, $curso] = actEscenario();
    $vencida = SesionAula::create([
        'curso_id' => $curso->id, 'abierta_por' => $docente->id, 'agenda_primero' => 'leer', 'agenda_despues' => 'hablar',
        'inicio_at' => now()->subHours(3), 'expira_at' => now()->subHour(),
    ]);
    SesionAula::create([
        'curso_id' => $curso->id, 'abierta_por' => $docente->id, 'agenda_primero' => 'leer', 'agenda_despues' => 'hablar',
        'inicio_at' => now()->subMinutes(5), 'expira_at' => now()->addHour(),
    ]);
    actComoDocente($this, $docente);

    $r = $this->postJson("/api/v1/sesiones-aula/{$vencida->id}/cerrar")->assertOk();
    expect($r->json('cerrada_at'))->toBe($vencida->expira_at->toIso8601String());
    $this->postJson("/api/v1/sesiones-aula/{$vencida->id}/cerrar")->assertOk();
    expect(DB::table('audit_logs')->where('accion', 'sesion_aula.cerrar')->count())->toBe(1);
});

// ---- 3. Tope de imágenes data:

it('las imágenes data: de pictogramas se limitan a 150 000 caracteres', function () {
    actComoDocente($this, User::factory()->create(['rol' => 'docente']));
    $imagen = fn (int $n) => 'data:image/png;base64,'.str_repeat('A', $n);
    $cuerpo = fn (string $img) => ['palabra' => 'Pelota', 'categoria' => 'objetos', 'imagen' => $img, 'alt_text' => 'Una pelota', 'origen' => 'foto'];

    $this->postJson('/api/v1/pictogramas', $cuerpo($imagen(160000)))->assertUnprocessable()->assertJsonValidationErrors(['imagen']);
    $this->postJson('/api/v1/pictogramas', $cuerpo($imagen(100000)))->assertCreated();
});

// ---- 4. Lote del alumno: un ítem malo no tumba el resto

it('un ítem inválido del lote se rechaza por id y los demás se aceptan', function () {
    [, , , $token] = actEscenario();
    [$cuento] = actCuentos();
    $ahora = now()->subMinute()->toIso8601String();
    $bueno = '01J00000000000000000000011';
    $malo = '01J00000000000000000000012';
    $conNulos = '01J00000000000000000000013';

    $r = actComoAlumno($this, $token)->postJson('/api/v1/alumno/registros', [
        'juegos' => [
            ['id' => $bueno, 'cuento' => $cuento->clave_app, 'aciertos' => 2, 'total' => 3, 'descanso' => false, 'ocurrido_at' => $ahora],
            ['id' => $malo, 'cuento' => $cuento->clave_app, 'aciertos' => 5, 'total' => 3, 'descanso' => false, 'ocurrido_at' => $ahora],
            ['id' => $conNulos, 'cuento' => $cuento->clave_app, 'aciertos' => 1, 'total' => 3, 'descanso' => false, 'dificiles' => [null, 'sapo'], 'ocurrido_at' => $ahora],
        ],
        'lecturas' => [['id' => 'no-es-ulid', 'cuento' => $cuento->clave_app, 'pagina_hasta' => 1, 'palabras_escuchadas' => 1, 'ocurrido_at' => $ahora]],
        'progresos' => [['cuento' => $cuento->clave_app, 'pagina_actual' => null, 'completado' => false, 'ultimo_acceso_at' => $ahora]],
    ])->assertOk();

    expect($r->json('aceptados'))->toBe(3);
    expect(collect($r->json('rechazados'))->map(fn ($x) => [$x['tipo'], $x['id']])->all())->toEqualCanonicalizing([['juego', $malo], ['lectura', 'no-es-ulid']]);
    expect(DB::table('sesiones_juego')->pluck('id')->all())->toEqualCanonicalizing([$bueno, $conNulos])
        ->and(DB::table('juego_palabras_dificiles')->pluck('palabra')->all())->toBe(['sapo']);
});

// ---- 5. Desactivar a un niño borra sus tokens

it('desactivar a un estudiante borra sus tokens', function () {
    [$docente, , $alumno, $token] = actEscenario();
    expect($alumno->tokens()->count())->toBe(1);

    actComoDocente($this, $docente);
    $this->patchJson("/api/v1/estudiantes/{$alumno->id}", ['activo' => false])->assertOk();

    expect($alumno->tokens()->count())->toBe(0);
    actComoAlumno($this, $token)->getJson('/api/v1/alumno/yo')->assertUnauthorized();
});

// ---- 6. Tareas solo con cuentos publicados

it('no se asigna como tarea un cuento sin publicar', function () {
    [$docente, $curso] = actEscenario();
    $borrador = Cuento::create([
        'titulo' => 'Borrador', 'nivel_id' => DB::table('niveles')->where('codigo', 'A')->value('id'),
        'autor_id' => $docente->id, 'contenido' => ['paginas' => []],
    ]);
    [$publicado] = actCuentos();
    actComoDocente($this, $docente);

    $this->postJson("/api/v1/cursos/{$curso->id}/tareas", ['cuento' => $borrador->id, 'para_todo_el_curso' => true])
        ->assertUnprocessable()->assertJsonValidationErrors(['cuento']);
    $this->postJson("/api/v1/cursos/{$curso->id}/tareas", ['cuento' => $publicado->clave_app, 'para_todo_el_curso' => true])->assertCreated();
});

// ---- 7. Guardar la plantilla del tablero

it('guardar la plantilla varias veces, incluso sin plantilla previa, deja una sola', function () {
    DB::table('tableros')->delete();
    actComoDocente($this, User::factory()->create(['rol' => 'admin']));
    $arbol = ['nombre' => 'Plantilla', 'volver_al_elegir' => false, 'celdas' => []];

    $this->putJson('/api/v1/tableros/plantilla', $arbol)->assertOk();
    $this->putJson('/api/v1/tableros/plantilla', ['nombre' => 'Otra'] + $arbol)->assertOk()->assertJsonPath('nombre', 'Otra');

    expect(DB::table('tableros')->where('es_general', true)->count())->toBe(1);
});

it('desactivar es el único camino que borra tokens: reactivar no toca los del niño', function () {
    [$docente, , $alumno] = actEscenario();
    actComoDocente($this, $docente);

    $this->patchJson("/api/v1/estudiantes/{$alumno->id}", ['nombre' => 'Luz M'])->assertOk();

    expect(Estudiante::find($alumno->id)->tokens()->count())->toBe(1);
});
