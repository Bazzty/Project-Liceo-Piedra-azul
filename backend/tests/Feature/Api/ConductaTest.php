<?php

use App\Models\Curso;
use App\Models\Estudiante;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

require_once __DIR__.'/ayudasActividad.php';

uses(RefreshDatabase::class);

/** Otra docente con su propio curso y un niño, para probar que no se cruzan. */
function condOtraDocente(): User
{
    $otra = User::factory()->create(['rol' => 'docente']);
    Curso::create(['nombre' => 'Ajeno '.Str::random(6), 'anio' => (int) now()->year, 'docente_id' => $otra->id]);

    return $otra;
}

function condUrlPausas(Estudiante $e): string
{
    return "/api/v1/estudiantes/{$e->id}/pausas";
}

// ---- Pausas ----------------------------------------------------------------------------------------------

it('pone y quita las pausas, se ven en /alumno/yo y en el listado, y vencen solas', function () {
    $this->freezeTime();
    [$docente, , $luz, $token] = actEscenario();

    actComoDocente($this, $docente);
    $r = $this->putJson(condUrlPausas($luz), ['tienda' => 30])->assertOk();
    expect(array_keys($r->json()))->toBe(['tienda', 'juegos'])
        ->and($r->json('tienda'))->toBe(now()->addMinutes(30)->toIso8601String())
        ->and($r->json('juegos'))->toBeNull();

    $this->putJson(condUrlPausas($luz), ['juegos' => 60])->assertOk()
        ->assertJsonPath('juegos', now()->addMinutes(60)->toIso8601String())
        ->assertJsonPath('tienda', now()->addMinutes(30)->toIso8601String()); // la otra clave no se toca

    // El listado del personal y /alumno/yo la muestran.
    $lista = $this->getJson('/api/v1/estudiantes')->assertOk()->json();
    $fila = collect($lista)->firstWhere('id', $luz->id);
    expect($fila['pausas'])->toBe(['tienda' => now()->addMinutes(30)->toIso8601String(), 'juegos' => now()->addMinutes(60)->toIso8601String()]);
    actComoAlumno($this, $token)->getJson('/api/v1/alumno/yo')->assertOk()
        ->assertJsonPath('estudiante.pausas.tienda', now()->addMinutes(30)->toIso8601String())
        ->assertJsonPath('estudiante.pausas.juegos', now()->addMinutes(60)->toIso8601String());

    // Pasados 31 minutos, la de la tienda venció; la de los juegos sigue.
    $this->travel(31)->minutes();
    actComoAlumno($this, $token)->getJson('/api/v1/alumno/yo')->assertOk()
        ->assertJsonPath('estudiante.pausas.tienda', null)->assertJsonPath('estudiante.pausas.juegos', fn ($v) => $v !== null);
    actComoDocente($this, $docente)->getJson('/api/v1/estudiantes')->assertOk();
    $this->travel(30)->minutes();
    actComoAlumno($this, $token)->getJson('/api/v1/alumno/yo')->assertOk()->assertJsonPath('estudiante.pausas', ['tienda' => null, 'juegos' => null]);
    $this->travelBack();

    // Quitar: null. Lo que ya estaba vencido se muestra null en la respuesta.
    actComoDocente($this, $docente)->putJson(condUrlPausas($luz), ['tienda' => 15, 'juegos' => 15])->assertOk();
    $this->putJson(condUrlPausas($luz), ['tienda' => null])->assertOk()->assertJsonPath('tienda', null)
        ->assertJsonPath('juegos', now()->addMinutes(15)->toIso8601String());
    expect(Estudiante::find($luz->id)->tienda_pausada_hasta)->toBeNull();

    // No se tocó nada de lo ganado: solo cambian las dos columnas.
    expect(DB::table('audit_logs')->where('accion', 'estudiante.pausa')->count())->toBe(4);
});

it('la auditoría de las pausas guarda solo los nombres de las claves cambiadas', function () {
    [$docente, , $luz] = actEscenario();
    actComoDocente($this, $docente)->putJson(condUrlPausas($luz), ['juegos' => 20])->assertOk();

    $log = DB::table('audit_logs')->where('accion', 'estudiante.pausa')->first();
    expect($log->estudiante_id)->toBe($luz->id)->and($log->usuario_id)->toBe($docente->id)
        ->and(json_decode($log->detalle, true))->toBe(['campos' => ['juegos']]);
});

it('valida los minutos de las pausas', function (array $cuerpo, string $campo) {
    [$docente, , $luz] = actEscenario();
    actComoDocente($this, $docente)->putJson(condUrlPausas($luz), $cuerpo)->assertUnprocessable()->assertJsonValidationErrors([$campo]);
    expect(DB::table('audit_logs')->where('accion', 'estudiante.pausa')->count())->toBe(0);
})->with([
    'menos de 5' => [['tienda' => 4], 'tienda'],
    'más de 1440' => [['juegos' => 1441], 'juegos'],
    'no entero' => [['tienda' => 'diez'], 'tienda'],
    'decimal' => [['juegos' => 10.5], 'juegos'],
    'cero' => [['tienda' => 0], 'tienda'],
    'sin ninguna clave' => [[], 'tienda'],
]);

it('acepta los límites de las pausas (5 y 1440 minutos)', function () {
    $this->freezeTime();
    [$docente, , $luz] = actEscenario();
    actComoDocente($this, $docente)->putJson(condUrlPausas($luz), ['tienda' => 5, 'juegos' => 1440])->assertOk()
        ->assertJsonPath('tienda', now()->addMinutes(5)->toIso8601String())
        ->assertJsonPath('juegos', now()->addMinutes(1440)->toIso8601String());
});

// ---- Acceso ----------------------------------------------------------------------------------------------

it('una docente de otro curso recibe 404 en cada endpoint', function () {
    [$docente, , $luz] = actEscenario();
    $otra = condOtraDocente();
    actComoDocente($this, $docente);
    $registro = $this->postJson("/api/v1/estudiantes/{$luz->id}/conducta", ['ocurrido_at' => now()->toIso8601String(), 'que_paso' => 'Se frustró al leer'])->assertCreated()->json('id');
    $reco = $this->postJson("/api/v1/estudiantes/{$luz->id}/reconocimientos", ['monedas' => 2])->assertCreated()->json('id');

    actComoDocente($this, $otra);
    $this->putJson(condUrlPausas($luz), ['tienda' => 10])->assertNotFound();
    $this->getJson("/api/v1/estudiantes/{$luz->id}/conducta")->assertNotFound();
    $this->postJson("/api/v1/estudiantes/{$luz->id}/conducta", ['ocurrido_at' => now()->toIso8601String(), 'que_paso' => 'Intento ajeno'])->assertNotFound();
    $this->deleteJson("/api/v1/conducta/{$registro}")->assertNotFound();
    $this->getJson("/api/v1/estudiantes/{$luz->id}/reconocimientos")->assertNotFound();
    $this->postJson("/api/v1/estudiantes/{$luz->id}/reconocimientos", ['monedas' => 1])->assertNotFound();
    $this->deleteJson("/api/v1/reconocimientos/{$reco}")->assertNotFound();

    expect(DB::table('registros_conducta')->count())->toBe(1)->and(DB::table('reconocimientos')->count())->toBe(1)
        ->and(Estudiante::find($luz->id)->tienda_pausada_hasta)->toBeNull();
});

it('un token de alumno recibe 403 en las rutas del personal', function () {
    [, , $luz, $token] = actEscenario();
    $falso = actUlid();

    foreach ([
        ['putJson', condUrlPausas($luz), ['tienda' => 10]],
        ['getJson', "/api/v1/estudiantes/{$luz->id}/conducta", []],
        ['postJson', "/api/v1/estudiantes/{$luz->id}/conducta", ['ocurrido_at' => now()->toIso8601String(), 'que_paso' => 'Algo']],
        ['deleteJson', "/api/v1/conducta/{$falso}", []],
        ['getJson', "/api/v1/estudiantes/{$luz->id}/reconocimientos", []],
        ['postJson', "/api/v1/estudiantes/{$luz->id}/reconocimientos", ['monedas' => 5]],
        ['deleteJson', "/api/v1/reconocimientos/{$falso}", []],
    ] as [$metodo, $url, $cuerpo]) {
        actComoAlumno($this, $token)->{$metodo}($url, $cuerpo)->assertForbidden();
    }
    expect(DB::table('reconocimientos')->count())->toBe(0);
});

it('el personal no puede usar /alumno/reconocimientos y sin sesión da 401', function () {
    [$docente] = actEscenario();
    actComoDocente($this, $docente)->getJson('/api/v1/alumno/reconocimientos')->assertForbidden();
    app('auth')->forgetGuards();
    $this->flushHeaders()->getJson('/api/v1/alumno/reconocimientos')->assertUnauthorized();
});

// ---- Registro de conducta --------------------------------------------------------------------------------

it('crea, lista y borra registros de conducta: autor sí, otra docente no, admin sí', function () {
    [$docente, $curso, $luz] = actEscenario();
    // Otra docente del mismo curso (curso_docente).
    $colega = User::factory()->create(['rol' => 'docente']);
    DB::table('curso_docente')->insert(['curso_id' => $curso->id, 'usuario_id' => $colega->id]);
    $admin = User::factory()->create(['rol' => 'admin']);

    actComoDocente($this, $docente);
    $primero = $this->postJson("/api/v1/estudiantes/{$luz->id}/conducta", [
        'ocurrido_at' => now()->subHours(2)->toIso8601String(), 'que_paso' => '  Se negó a leer  ', 'que_ayudo' => '   ',
    ])->assertCreated();
    expect(array_keys($primero->json()))->toBe(['id', 'ocurrido_at', 'que_paso', 'que_ayudo', 'autor', 'propio'])
        ->and($primero->json('que_paso'))->toBe('Se negó a leer')
        ->and($primero->json('que_ayudo'))->toBeNull()
        ->and($primero->json('autor'))->toBe($docente->nombre)
        ->and($primero->json('propio'))->toBeTrue();
    $segundo = $this->postJson("/api/v1/estudiantes/{$luz->id}/conducta", [
        'ocurrido_at' => now()->subMinute()->toIso8601String(), 'que_paso' => 'Pidió ayuda', 'que_ayudo' => 'Pictograma de pausa',
    ])->assertCreated();

    // Más reciente primero; para la colega ninguno es propio.
    $this->getJson("/api/v1/estudiantes/{$luz->id}/conducta")->assertOk()
        ->assertJsonCount(2)->assertJsonPath('0.id', $segundo->json('id'))->assertJsonPath('1.id', $primero->json('id'))
        ->assertJsonPath('0.propio', true)->assertJsonPath('0.que_ayudo', 'Pictograma de pausa');
    actComoDocente($this, $colega)->getJson("/api/v1/estudiantes/{$luz->id}/conducta")->assertOk()
        ->assertJsonPath('0.propio', false)->assertJsonPath('0.autor', $docente->nombre);

    // La colega ve el registro pero no puede borrarlo.
    $this->deleteJson('/api/v1/conducta/'.$segundo->json('id'))->assertForbidden();
    expect(DB::table('registros_conducta')->count())->toBe(2);

    // La autora sí; el admin también.
    actComoDocente($this, $docente)->deleteJson('/api/v1/conducta/'.$segundo->json('id'))->assertNoContent();
    actComoDocente($this, $admin)->deleteJson('/api/v1/conducta/'.$primero->json('id'))->assertNoContent();
    expect(DB::table('registros_conducta')->count())->toBe(0)
        ->and(DB::table('audit_logs')->where('accion', 'conducta.borrar')->count())->toBe(2);

    // Ya no existe: 404.
    $this->deleteJson('/api/v1/conducta/'.$primero->json('id'))->assertNotFound();
});

it('valida el registro de conducta', function (array $cuerpo, string $campo) {
    [$docente, , $luz] = actEscenario();
    actComoDocente($this, $docente)->postJson("/api/v1/estudiantes/{$luz->id}/conducta", $cuerpo)->assertUnprocessable()->assertJsonValidationErrors([$campo]);
    expect(DB::table('registros_conducta')->count())->toBe(0);
})->with([
    'sin fecha' => fn () => [['que_paso' => 'Algo pasó'], 'ocurrido_at'],
    'fecha no válida' => fn () => [['ocurrido_at' => 'ayer', 'que_paso' => 'Algo pasó'], 'ocurrido_at'],
    'futura' => fn () => [['ocurrido_at' => now()->addMinutes(10)->toIso8601String(), 'que_paso' => 'Algo pasó'], 'ocurrido_at'],
    'muy antigua' => fn () => [['ocurrido_at' => now()->subDays(367)->toIso8601String(), 'que_paso' => 'Algo pasó'], 'ocurrido_at'],
    'sin qué pasó' => fn () => [['ocurrido_at' => now()->toIso8601String()], 'que_paso'],
    'qué pasó de solo espacios' => fn () => [['ocurrido_at' => now()->toIso8601String(), 'que_paso' => '    '], 'que_paso'],
    'qué pasó muy corto' => fn () => [['ocurrido_at' => now()->toIso8601String(), 'que_paso' => ' ab '], 'que_paso'],
    'qué pasó muy largo' => fn () => [['ocurrido_at' => now()->toIso8601String(), 'que_paso' => str_repeat('a', 1001)], 'que_paso'],
    'qué ayudó muy largo' => fn () => [['ocurrido_at' => now()->toIso8601String(), 'que_paso' => 'Algo pasó', 'que_ayudo' => str_repeat('a', 1001)], 'que_ayudo'],
]);

it('acepta una fecha dentro de los márgenes (5 minutos adelante, 366 días atrás)', function () {
    [$docente, , $luz] = actEscenario();
    actComoDocente($this, $docente);
    $this->postJson("/api/v1/estudiantes/{$luz->id}/conducta", ['ocurrido_at' => now()->addMinutes(4)->toIso8601String(), 'que_paso' => 'Reciente'])->assertCreated();
    $this->postJson("/api/v1/estudiantes/{$luz->id}/conducta", ['ocurrido_at' => now()->subDays(365)->toIso8601String(), 'que_paso' => 'Hace un año'])->assertCreated();
});

it('la auditoría de conducta y reconocimientos no guarda el texto', function () {
    [$docente, , $luz] = actEscenario();
    actComoDocente($this, $docente);
    $this->postJson("/api/v1/estudiantes/{$luz->id}/conducta", [
        'ocurrido_at' => now()->toIso8601String(), 'que_paso' => 'TEXTO-PRIVADO-UNO', 'que_ayudo' => 'TEXTO-PRIVADO-DOS',
    ])->assertCreated();
    $this->postJson("/api/v1/estudiantes/{$luz->id}/reconocimientos", ['monedas' => 3, 'motivo' => 'MOTIVO-PRIVADO'])->assertCreated();

    $logs = DB::table('audit_logs')->whereIn('accion', ['conducta.crear', 'reconocimiento.crear'])->get();
    expect($logs)->toHaveCount(2);
    foreach ($logs as $log) {
        expect($log->estudiante_id)->toBe($luz->id)->and($log->usuario_id)->toBe($docente->id)
            ->and($log->detalle)->not->toContain('PRIVADO')->and($log->detalle)->not->toContain($luz->nombre);
    }
    $reco = $logs->firstWhere('accion', 'reconocimiento.crear');
    expect(json_decode($reco->detalle, true)['monedas'])->toBe(3);
});

it('el registro de conducta no sale en ninguna ruta del alumno', function () {
    [$docente, , $luz, $token] = actEscenario();
    actComoDocente($this, $docente);
    $this->postJson("/api/v1/estudiantes/{$luz->id}/conducta", ['ocurrido_at' => now()->toIso8601String(), 'que_paso' => 'CONDUCTA-SECRETA', 'que_ayudo' => 'AYUDA-SECRETA'])->assertCreated();
    $this->postJson("/api/v1/estudiantes/{$luz->id}/reconocimientos", ['monedas' => 2, 'motivo' => 'MOTIVO-SECRETO'])->assertCreated();

    foreach (['/api/v1/alumno/yo', '/api/v1/alumno/reconocimientos', '/api/v1/alumno/tareas', '/api/v1/alumno/progresos', '/api/v1/alumno/dibujos'] as $ruta) {
        $cuerpo = actComoAlumno($this, $token)->getJson($ruta)->assertOk()->getContent();
        expect($cuerpo)->not->toContain('SECRET')->and($cuerpo)->not->toContain('conducta');
    }
    expect(array_keys(actComoAlumno($this, $token)->getJson('/api/v1/alumno/yo')->json()))->not->toContain('conducta');
});

// ---- Reconocimientos -------------------------------------------------------------------------------------

it('da reconocimientos, los lista y valida las monedas', function () {
    [$docente, , $luz] = actEscenario();
    actComoDocente($this, $docente);

    $r = $this->postJson("/api/v1/estudiantes/{$luz->id}/reconocimientos", ['monedas' => 2, 'motivo' => '  Ayudó a un compañero  '])->assertCreated();
    expect(array_keys($r->json()))->toBe(['id', 'monedas', 'motivo', 'creado', 'autor', 'propio'])
        ->and($r->json('monedas'))->toBe(2)->and($r->json('motivo'))->toBe('Ayudó a un compañero')
        ->and($r->json('autor'))->toBe($docente->nombre)->and($r->json('propio'))->toBeTrue();
    $this->postJson("/api/v1/estudiantes/{$luz->id}/reconocimientos", ['monedas' => 1, 'motivo' => '   '])->assertCreated()->assertJsonPath('motivo', null);

    $this->getJson("/api/v1/estudiantes/{$luz->id}/reconocimientos")->assertOk()->assertJsonCount(2)->assertJsonPath('0.monedas', 1)->assertJsonPath('1.id', $r->json('id'));

    foreach ([['monedas' => 0], ['monedas' => 6], ['monedas' => 'dos'], ['monedas' => 1.5], [], ['monedas' => 1, 'motivo' => str_repeat('a', 121)]] as $cuerpo) {
        $this->postJson("/api/v1/estudiantes/{$luz->id}/reconocimientos", $cuerpo)->assertUnprocessable();
    }
    expect(DB::table('reconocimientos')->count())->toBe(2);
});

it('un niño anonimizado ya no existe para el personal: pausas, conducta y reconocimientos dan 404', function () {
    [$docente, , $luz] = actEscenario();
    $luz->forceFill(['activo' => false, 'anonimizado_at' => now()])->save();
    actComoDocente($this, $docente);

    $this->putJson(condUrlPausas($luz), ['tienda' => 30])->assertNotFound();
    $this->getJson("/api/v1/estudiantes/{$luz->id}/conducta")->assertNotFound();
    $this->postJson("/api/v1/estudiantes/{$luz->id}/conducta", ['ocurrido_at' => now()->toIso8601String(), 'que_paso' => 'Algo pasó'])->assertNotFound();
    $this->getJson("/api/v1/estudiantes/{$luz->id}/reconocimientos")->assertNotFound();
    $this->getJson("/api/v1/estudiantes/{$luz->id}/dibujos")->assertNotFound();

    expect(DB::table('registros_conducta')->count())->toBe(0)
        ->and(Estudiante::find($luz->id)->tienda_pausada_hasta)->toBeNull();
});

it('un estudiante inactivo no recibe reconocimientos', function () {
    [$docente, , $luz] = actEscenario();
    $luz->forceFill(['activo' => false])->save();
    actComoDocente($this, $docente)->postJson("/api/v1/estudiantes/{$luz->id}/reconocimientos", ['monedas' => 1])->assertUnprocessable();
    expect(DB::table('reconocimientos')->count())->toBe(0);
});

it('el tope diario es de 10 monedas y se renueva al día siguiente', function () {
    [$docente, , $luz] = actEscenario();
    actComoDocente($this, $docente);
    $url = "/api/v1/estudiantes/{$luz->id}/reconocimientos";
    $this->travelTo(now('America/Santiago')->setDate(2026, 12, 9)->setTime(10, 0)); // mediodía de Santiago

    $this->postJson($url, ['monedas' => 5])->assertCreated();
    $this->postJson($url, ['monedas' => 5])->assertCreated();
    $this->postJson($url, ['monedas' => 1])->assertUnprocessable()
        ->assertJsonPath('errors.monedas.0', 'Hoy ya recibió el máximo de monedas extra (10).');
    expect(DB::table('reconocimientos')->sum('monedas'))->toBe(10);

    // Otro niño no se ve afectado por el tope de Luz.
    $teo = Estudiante::create(['curso_id' => $luz->curso_id, 'nombre' => 'Teo', 'inicial_apellido' => 'M']);
    $this->postJson("/api/v1/estudiantes/{$teo->id}/reconocimientos", ['monedas' => 5])->assertCreated();

    $this->travel(1)->day();
    $this->postJson($url, ['monedas' => 5])->assertCreated();
    $this->postJson($url, ['monedas' => 5])->assertCreated();
    $this->postJson($url, ['monedas' => 1])->assertUnprocessable();
    $this->travelBack();
});

it('el tope cuenta lo ya dado: 7 + 4 pasa de 10, 7 + 3 no', function () {
    [$docente, , $luz] = actEscenario();
    actComoDocente($this, $docente);
    $url = "/api/v1/estudiantes/{$luz->id}/reconocimientos";
    $this->postJson($url, ['monedas' => 5])->assertCreated();
    $this->postJson($url, ['monedas' => 2])->assertCreated();
    $this->postJson($url, ['monedas' => 4])->assertUnprocessable()->assertJsonValidationErrors(['monedas']);
    $this->postJson($url, ['monedas' => 3])->assertCreated();
});

it('el «día» del tope es el de Santiago: no cambia a medianoche UTC sino a medianoche de Santiago', function () {
    // En diciembre Santiago está en UTC-3: su medianoche son las 03:00 UTC.
    [$docente, , $luz] = actEscenario();
    actComoDocente($this, $docente);
    $url = "/api/v1/estudiantes/{$luz->id}/reconocimientos";

    // 17:00 en Santiago (20:00 UTC del 9 de diciembre): se llena el tope.
    $this->travelTo(Carbon\Carbon::parse('2026-12-09 20:00:00', 'UTC'));
    $this->postJson($url, ['monedas' => 5])->assertCreated();
    $this->postJson($url, ['monedas' => 5])->assertCreated();

    // 22:00 en Santiago: ya es 10 de diciembre en UTC (01:00), pero en Santiago sigue siendo el 9.
    $this->travelTo(Carbon\Carbon::parse('2026-12-10 01:00:00', 'UTC'));
    $this->postJson($url, ['monedas' => 1])->assertUnprocessable();

    // 23:59 en Santiago (02:59 UTC): todavía el mismo día.
    $this->travelTo(Carbon\Carbon::parse('2026-12-10 02:59:00', 'UTC'));
    $this->postJson($url, ['monedas' => 1])->assertUnprocessable();

    // 00:01 del 10 en Santiago (03:01 UTC): día nuevo.
    $this->travelTo(Carbon\Carbon::parse('2026-12-10 03:01:00', 'UTC'));
    $this->postJson($url, ['monedas' => 5])->assertCreated();
    $this->postJson($url, ['monedas' => 5])->assertCreated();
    $this->postJson($url, ['monedas' => 1])->assertUnprocessable();

    // Cerca de medianoche: lo dado a las 23:30 de Santiago cuenta para ese día, no para el siguiente.
    $this->travelTo(Carbon\Carbon::parse('2026-12-11 02:30:00', 'UTC')); // 23:30 del 10
    $this->postJson($url, ['monedas' => 1])->assertUnprocessable(); // el 10 ya estaba lleno
    $this->travelTo(Carbon\Carbon::parse('2026-12-11 03:30:00', 'UTC')); // 00:30 del 11
    $this->postJson($url, ['monedas' => 5])->assertCreated();
    $this->travelTo(Carbon\Carbon::parse('2026-12-12 02:30:00', 'UTC')); // 23:30 del 11
    $this->postJson($url, ['monedas' => 5])->assertCreated();
    $this->postJson($url, ['monedas' => 1])->assertUnprocessable();
    $this->travelBack();
});

it('deshacer un reconocimiento: solo en los primeros 10 minutos, el autor o un admin', function () {
    [$docente, $curso, $luz] = actEscenario();
    $colega = User::factory()->create(['rol' => 'docente']);
    DB::table('curso_docente')->insert(['curso_id' => $curso->id, 'usuario_id' => $colega->id]);
    $admin = User::factory()->create(['rol' => 'admin']);

    actComoDocente($this, $docente);
    $url = "/api/v1/estudiantes/{$luz->id}/reconocimientos";
    $uno = $this->postJson($url, ['monedas' => 3])->assertCreated()->json('id');
    $dos = $this->postJson($url, ['monedas' => 2])->assertCreated()->json('id');

    // Otra docente: 403.
    actComoDocente($this, $colega)->deleteJson("/api/v1/reconocimientos/{$uno}")->assertForbidden();

    // Dentro de los 10 minutos: la autora puede (y recupera cupo del día).
    $this->travel(9)->minutes();
    actComoDocente($this, $docente)->deleteJson("/api/v1/reconocimientos/{$uno}")->assertNoContent();
    expect(DB::table('reconocimientos')->count())->toBe(1);
    $this->postJson($url, ['monedas' => 5])->assertCreated(); // 2 + 5 = 7, y con lo deshecho queda lugar

    // Pasados 11 minutos desde que se dio: ya no.
    $this->travel(2)->minutes();
    $this->deleteJson("/api/v1/reconocimientos/{$dos}")->assertUnprocessable()
        ->assertJsonPath('errors.reconocimiento.0', 'Solo se puede deshacer en los primeros 10 minutos.');
    actComoDocente($this, $admin)->deleteJson("/api/v1/reconocimientos/{$dos}")->assertUnprocessable();
    expect(DB::table('reconocimientos')->where('id', $dos)->exists())->toBeTrue();
    $this->travelBack();

    // El admin sí puede deshacer uno reciente.
    $tres = actComoDocente($this, $docente)->postJson($url, ['monedas' => 1])->assertCreated()->json('id');
    actComoDocente($this, $admin)->deleteJson("/api/v1/reconocimientos/{$tres}")->assertNoContent();
    expect(DB::table('audit_logs')->where('accion', 'reconocimiento.borrar')->count())->toBe(2);
});

it('/alumno/reconocimientos devuelve solo los del propio niño y sin motivo ni autor', function () {
    [$docente, $curso, $luz, $tokenLuz] = actEscenario();
    $teo = Estudiante::create(['curso_id' => $curso->id, 'nombre' => 'Teo', 'inicial_apellido' => 'M']);
    actComoDocente($this, $docente);
    $mio = $this->postJson("/api/v1/estudiantes/{$luz->id}/reconocimientos", ['monedas' => 4, 'motivo' => 'Muy bien'])->assertCreated();
    $this->postJson("/api/v1/estudiantes/{$teo->id}/reconocimientos", ['monedas' => 5, 'motivo' => 'De Teo'])->assertCreated();
    $ultimo = $this->postJson("/api/v1/estudiantes/{$luz->id}/reconocimientos", ['monedas' => 1])->assertCreated();

    $r = actComoAlumno($this, $tokenLuz)->getJson('/api/v1/alumno/reconocimientos')->assertOk()->assertJsonCount(2);
    expect($r->json('0.id'))->toBe($ultimo->json('id'))->and($r->json('1.id'))->toBe($mio->json('id'))
        ->and(array_keys($r->json('0')))->toBe(['id', 'monedas', 'creado'])
        ->and($r->json('1.monedas'))->toBe(4)
        ->and($r->getContent())->not->toContain('Muy bien')->and($r->getContent())->not->toContain('De Teo');
});
