<?php

use App\Http\Controllers\Api\V1\AlumnoAccesoController;
use App\Models\Curso;
use App\Models\Estudiante;
use App\Models\Ingreso;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

require_once __DIR__.'/ayudasActividad.php';

uses(RefreshDatabase::class);

/** Un lote con los cinco tipos: un cuento por clave de la app y otro por ULID, y un pictograma de cada forma. */
function actLote(?string $ingreso = null): array
{
    [$porClave, $porUlid] = actCuentos();
    [$picClave, $picUlid] = actPictogramas();
    $ahora = now()->subMinute()->toIso8601String();
    $extra = $ingreso ? ['ingreso_id' => $ingreso] : [];

    return [
        'progresos' => [['cuento' => $porClave->clave_app, 'pagina_actual' => 3, 'completado' => false, 'ultimo_acceso_at' => $ahora]],
        'lecturas' => [['id' => '01J00000000000000000000001', 'cuento' => $porUlid->id, 'pagina_hasta' => 2, 'palabras_escuchadas' => 14, 'ocurrido_at' => $ahora] + $extra],
        'juegos' => [['id' => '01J00000000000000000000002', 'cuento' => $porClave->clave_app, 'aciertos' => 3, 'total' => 4, 'descanso' => true,
            'dificiles' => ['sapo', 'pepe', 'sapo'], 'ocurrido_at' => $ahora] + $extra],
        'calma' => [['id' => '01J00000000000000000000003', 'animo' => 'mejor', 'segundos' => 90, 'actividades' => ['respirar', 'burbujas'], 'ocurrido_at' => $ahora] + $extra],
        'tablero' => [['id' => '01J00000000000000000000004', 'pictogramas' => [$picClave->clave_app, $picUlid->id, $picClave->clave_app], 'ocurrido_at' => $ahora] + $extra],
    ];
}

function actConteos(): array
{
    return collect(['progresos', 'lecturas', 'sesiones_juego', 'juego_palabras_dificiles', 'momentos_calma', 'calma_actividades', 'usos_tablero', 'uso_tablero_pictogramas'])
        ->mapWithKeys(fn ($t) => [$t => DB::table($t)->count()])->all();
}

it('acepta un lote con los cinco tipos y lo guarda colgado del ingreso del token', function () {
    [, , $alumno, $token, $ingreso] = actEscenario();

    actComoAlumno($this, $token)->postJson('/api/v1/alumno/registros', actLote())
        ->assertOk()->assertExactJson(['aceptados' => 5, 'rechazados' => []]);

    expect(actConteos())->toBe([
        'progresos' => 1, 'lecturas' => 1, 'sesiones_juego' => 1, 'juego_palabras_dificiles' => 2,
        'momentos_calma' => 1, 'calma_actividades' => 2, 'usos_tablero' => 1, 'uso_tablero_pictogramas' => 3,
    ]);
    expect(DB::table('lecturas')->value('ingreso_id'))->toBe($ingreso)
        ->and(DB::table('progresos')->value('estudiante_id'))->toBe($alumno->id);
    // La frase conserva el orden y los repetidos.
    [$picClave, $picUlid] = actPictogramas();
    expect(DB::table('uso_tablero_pictogramas')->orderBy('orden')->pluck('pictograma_id')->all())->toBe([$picClave->id, $picUlid->id, $picClave->id]);
});

it('reenviar el mismo lote es idempotente: mismas filas y todo cuenta como aceptado', function () {
    [, , , $token] = actEscenario();
    $lote = actLote();

    actComoAlumno($this, $token)->postJson('/api/v1/alumno/registros', $lote)->assertOk();
    $antes = actConteos();
    actComoAlumno($this, $token)->postJson('/api/v1/alumno/registros', $lote)->assertOk()
        ->assertExactJson(['aceptados' => 5, 'rechazados' => []]);

    expect(actConteos())->toBe($antes);
});

it('un cuento o pictograma desconocido va a rechazados sin romper el resto', function () {
    [, , , $token] = actEscenario();
    $lote = actLote();
    $lote['lecturas'][] = ['id' => actUlid(), 'cuento' => 'cuento-que-no-existe', 'pagina_hasta' => 1, 'palabras_escuchadas' => 0, 'ocurrido_at' => now()->toIso8601String()];
    $lote['progresos'][] = ['cuento' => 'tampoco-existe', 'completado' => true, 'ultimo_acceso_at' => now()->toIso8601String()];
    $malo = actUlid();
    $lote['tablero'][] = ['id' => $malo, 'pictogramas' => ['pictograma-fantasma'], 'ocurrido_at' => now()->toIso8601String()];

    $r = actComoAlumno($this, $token)->postJson('/api/v1/alumno/registros', $lote)->assertOk();

    expect($r->json('aceptados'))->toBe(5)
        ->and($r->json('rechazados'))->toHaveCount(3)
        ->and(collect($r->json('rechazados'))->firstWhere('tipo', 'progreso')['cuento'])->toBe('tampoco-existe')
        ->and(collect($r->json('rechazados'))->firstWhere('tipo', 'tablero')['id'])->toBe($malo);
    expect(DB::table('lecturas')->count())->toBe(1)->and(DB::table('usos_tablero')->count())->toBe(1);
});

it('acepta un ingreso anterior del mismo niño y rechaza el de otro niño', function () {
    [$docente, $curso, $alumno, $token] = actEscenario();
    $anterior = Ingreso::create(['estudiante_id' => $alumno->id, 'lugar' => 'casa', 'inicio_at' => now()->subDays(2), 'fin_at' => now()->subDays(2)->addMinutes(10)]);
    $otro = Estudiante::create(['curso_id' => $curso->id, 'nombre' => 'Teo', 'inicial_apellido' => 'M']);
    $ingresoAjeno = Ingreso::create(['estudiante_id' => $otro->id, 'lugar' => 'casa', 'inicio_at' => now()]);
    [$cuento] = actCuentos();
    $item = fn ($id, $ingreso) => ['id' => $id, 'ingreso_id' => $ingreso, 'cuento' => $cuento->clave_app, 'pagina_hasta' => 1, 'palabras_escuchadas' => 5, 'ocurrido_at' => now()->subDay()->toIso8601String()];
    $propio = actUlid();
    $ajeno = actUlid();

    $r = actComoAlumno($this, $token)->postJson('/api/v1/alumno/registros', ['lecturas' => [$item($propio, $anterior->id), $item($ajeno, $ingresoAjeno->id)]])->assertOk();

    expect($r->json('aceptados'))->toBe(1)
        ->and($r->json('rechazados.0.id'))->toBe($ajeno)
        ->and(DB::table('lecturas')->where('id', $propio)->value('ingreso_id'))->toBe($anterior->id)
        ->and(DB::table('lecturas')->where('id', $ajeno)->exists())->toBeFalse();
});

it('no deja que un niño tome el id de un registro de otro niño', function () {
    [, $curso, , $token] = actEscenario();
    $otro = Estudiante::create(['curso_id' => $curso->id, 'nombre' => 'Teo', 'inicial_apellido' => 'M']);
    $suyo = actAbrirIngreso($otro);
    $lote = actLote();
    actComoAlumno($this, $suyo)->postJson('/api/v1/alumno/registros', $lote)->assertOk()->assertJsonPath('aceptados', 5);

    $r = actComoAlumno($this, $token)->postJson('/api/v1/alumno/registros', $lote)->assertOk();

    expect($r->json('rechazados'))->toHaveCount(4)->and(collect($r->json('rechazados'))->pluck('motivo')->unique()->all())->toBe(['identificador ya usado']);
    expect(DB::table('lecturas')->count())->toBe(1);
});

function actAbrirIngreso(Estudiante $e): string
{
    return AlumnoAccesoController::abrirIngreso($e, 'casa')['token'];
}

it('rechaza ítems con fecha en el futuro', function () {
    [, , , $token] = actEscenario();
    [$cuento] = actCuentos();

    $r = actComoAlumno($this, $token)->postJson('/api/v1/alumno/registros', ['lecturas' => [
        ['id' => actUlid(), 'cuento' => $cuento->clave_app, 'pagina_hasta' => 1, 'palabras_escuchadas' => 0, 'ocurrido_at' => now()->addHour()->toIso8601String()],
        ['id' => actUlid(), 'cuento' => $cuento->clave_app, 'pagina_hasta' => 1, 'palabras_escuchadas' => 0, 'ocurrido_at' => now()->addMinutes(2)->toIso8601String()],
    ]])->assertOk();

    expect($r->json('aceptados'))->toBe(1)->and($r->json('rechazados.0.motivo'))->toBe('fecha en el futuro');
});

it('más de 200 ítems en el lote es 422 y no guarda nada', function () {
    [, , , $token] = actEscenario();
    [$cuento] = actCuentos();
    $lecturas = array_map(fn () => ['id' => actUlid(), 'cuento' => $cuento->clave_app, 'pagina_hasta' => 1, 'palabras_escuchadas' => 0, 'ocurrido_at' => now()->subMinute()->toIso8601String()], range(1, 201));

    actComoAlumno($this, $token)->postJson('/api/v1/alumno/registros', ['lecturas' => $lecturas])->assertStatus(422)->assertJsonValidationErrors('registros');
    expect(DB::table('lecturas')->count())->toBe(0);

    actComoAlumno($this, $token)->postJson('/api/v1/alumno/registros', ['lecturas' => array_slice($lecturas, 0, 200)])->assertOk()->assertJsonPath('aceptados', 200);
});

it('un error de forma rechaza solo ese ítem (200 con su id en rechazados) y acepta el resto', function () {
    [, , , $token] = actEscenario();
    $lote = actLote();
    $lote['juegos'][0]['aciertos'] = 9; // más que el total (4)
    $lote['calma'][0]['animo'] = 'feliz';

    $r = actComoAlumno($this, $token)->postJson('/api/v1/alumno/registros', $lote)->assertOk()->assertJsonPath('aceptados', 3);
    expect(collect($r->json('rechazados'))->map(fn ($x) => [$x['tipo'], $x['id'], $x['motivo']])->all())->toEqualCanonicalizing([
        ['juego', '01J00000000000000000000002', 'datos no válidos'],
        ['calma', '01J00000000000000000000003', 'datos no válidos'],
    ]);
    expect(DB::table('sesiones_juego')->count())->toBe(0)->and(DB::table('lecturas')->count())->toBe(1);

    // Un ítem sin forma de ítem se rechaza sin referencia; un cuerpo que no es una lista sigue siendo 422.
    actComoAlumno($this, $token)->postJson('/api/v1/alumno/registros', ['lecturas' => [['id' => 'no-es-ulid']]])
        ->assertOk()->assertJsonPath('aceptados', 0)->assertJsonPath('rechazados.0.id', 'no-es-ulid');
    actComoAlumno($this, $token)->postJson('/api/v1/alumno/registros', ['lecturas' => 'x'])->assertStatus(422);
});

it('el progreso nunca vuelve a no completado y gana la página más reciente', function () {
    [, , $alumno, $token] = actEscenario();
    [$cuento] = actCuentos();
    $enviar = fn (array $p) => actComoAlumno($this, $token)->postJson('/api/v1/alumno/registros', ['progresos' => [['cuento' => $cuento->clave_app] + $p]])->assertOk();

    $enviar(['pagina_actual' => 2, 'completado' => false, 'ultimo_acceso_at' => now()->subHours(3)->toIso8601String()]);
    $enviar(['pagina_actual' => 5, 'completado' => true, 'ultimo_acceso_at' => now()->subHours(2)->toIso8601String()]);
    // Llega tarde un envío viejo (cola sin conexión): no pisa ni la página ni el completado.
    $enviar(['pagina_actual' => 1, 'completado' => false, 'ultimo_acceso_at' => now()->subHours(5)->toIso8601String()]);

    $fila = DB::table('progresos')->where('estudiante_id', $alumno->id)->sole();
    expect($fila->completado)->toBeTrue()->and($fila->pagina_actual)->toBe(5)->and(DB::table('progresos')->count())->toBe(1);

    // Uno más reciente sin completar tampoco lo desmarca, pero sí mueve la página.
    $enviar(['pagina_actual' => 7, 'completado' => false, 'ultimo_acceso_at' => now()->subHour()->toIso8601String()]);
    $fila = DB::table('progresos')->sole();
    expect($fila->completado)->toBeTrue()->and($fila->pagina_actual)->toBe(7);

    // Dos progresos del mismo cuento en un lote se combinan.
    actComoAlumno($this, $token)->postJson('/api/v1/alumno/registros', ['progresos' => [
        ['cuento' => $cuento->clave_app, 'pagina_actual' => 9, 'completado' => false, 'ultimo_acceso_at' => now()->subMinutes(10)->toIso8601String()],
        ['cuento' => $cuento->id, 'pagina_actual' => 8, 'completado' => false, 'ultimo_acceso_at' => now()->subMinutes(20)->toIso8601String()],
    ]])->assertOk()->assertJsonPath('aceptados', 2);
    expect(DB::table('progresos')->sole()->pagina_actual)->toBe(9);
});

it('GET /alumno/progresos devuelve el cuento por su referencia local', function () {
    [, , , $token] = actEscenario();
    actComoAlumno($this, $token)->postJson('/api/v1/alumno/registros', actLote())->assertOk();
    [$porClave] = actCuentos();

    actComoAlumno($this, $token)->getJson('/api/v1/alumno/progresos')->assertOk()
        ->assertJsonCount(1)
        ->assertJsonPath('0.cuento', $porClave->clave_app)
        ->assertJsonPath('0.completado', false)
        ->assertJsonPath('0.pagina_actual', 3)
        ->assertJsonStructure([['cuento', 'completado', 'pagina_actual', 'ultimo_acceso_at']]);
});

it('aísla alumno y personal: cada token solo entra a lo suyo', function () {
    [$docente, $curso, $alumno, $token] = actEscenario();

    actComoDocente($this, $docente);
    $this->postJson('/api/v1/alumno/registros', [])->assertForbidden();
    $this->getJson('/api/v1/alumno/progresos')->assertForbidden();
    $this->getJson('/api/v1/alumno/tareas')->assertForbidden();

    actComoAlumno($this, $token);
    $this->getJson("/api/v1/cursos/{$curso->id}/tareas")->assertForbidden();
    $this->postJson("/api/v1/cursos/{$curso->id}/tareas", [])->assertForbidden();
    $this->getJson("/api/v1/cursos/{$curso->id}/resumen")->assertForbidden();
    $this->getJson("/api/v1/estudiantes/{$alumno->id}/actividad")->assertForbidden();
    $this->deleteJson('/api/v1/tareas/'.actUlid())->assertForbidden();

    $this->flushHeaders();
    app('auth')->forgetGuards();
    $this->getJson('/api/v1/alumno/progresos')->assertUnauthorized();
});

it('una docente de otro curso recibe 404 en la actividad y el resumen', function () {
    [, $curso, $alumno] = actEscenario();
    $otra = User::factory()->create(['rol' => 'docente']);
    Curso::create(['nombre' => 'Otro '.Str::random(5), 'anio' => (int) now()->year, 'docente_id' => $otra->id]);

    actComoDocente($this, $otra);
    $this->getJson("/api/v1/estudiantes/{$alumno->id}/actividad")->assertNotFound();
    $this->getJson("/api/v1/cursos/{$curso->id}/resumen")->assertNotFound();

    $admin = User::factory()->create(['rol' => 'admin']);
    actComoDocente($this, $admin)->getJson("/api/v1/estudiantes/{$alumno->id}/actividad")->assertOk();
});

it('la docente ve en la actividad y el resumen lo que el niño registró', function () {
    [$docente, $curso, $alumno, $token, $ingreso] = actEscenario();
    $sinActividad = Estudiante::create(['curso_id' => $curso->id, 'nombre' => 'Teo', 'inicial_apellido' => 'M']);
    $baja = Estudiante::create(['curso_id' => $curso->id, 'nombre' => 'Ana', 'inicial_apellido' => 'P', 'activo' => false]);
    [$porClave, $porUlid] = actCuentos();
    $lote = actLote();
    $lote['progresos'][0]['completado'] = true;
    actComoAlumno($this, $token)->postJson('/api/v1/alumno/registros', $lote)->assertOk();

    actComoDocente($this, $docente);
    $a = $this->getJson("/api/v1/estudiantes/{$alumno->id}/actividad")->assertOk()
        ->assertJsonStructure(['desde', 'progresos', 'ingresos', 'lecturas', 'juegos', 'calma', 'tablero']);
    expect($a->json('progresos.0'))->toMatchArray(['cuento' => $porClave->clave_app, 'completado' => true, 'pagina_actual' => 3])
        ->and($a->json('progresos.0.titulo'))->toBeString()
        ->and($a->json('ingresos.0.id'))->toBe($ingreso)->and($a->json('ingresos.0.lugar'))->toBe('casa')
        ->and($a->json('lecturas.0'))->toMatchArray(['cuento' => $porUlid->clave_app, 'pagina_hasta' => 2, 'palabras_escuchadas' => 14, 'lugar' => 'casa'])
        ->and($a->json('juegos.0'))->toMatchArray(['aciertos' => 3, 'total' => 4, 'descanso' => true, 'dificiles' => ['pepe', 'sapo']])
        ->and($a->json('calma.0'))->toMatchArray(['animo' => 'mejor', 'segundos' => 90, 'actividades' => ['burbujas', 'respirar']])
        ->and($a->json('tablero.0.palabras'))->toHaveCount(3);

    // Fuera de la ventana `desde` no aparece lo de antes, y el formato se valida.
    $this->getJson("/api/v1/estudiantes/{$alumno->id}/actividad?desde=".now()->addDay()->format('Y-m-d'))->assertOk()->assertJsonPath('lecturas', []);
    $this->getJson("/api/v1/estudiantes/{$alumno->id}/actividad?desde=ayer")->assertStatus(422);

    $r = $this->getJson("/api/v1/cursos/{$curso->id}/resumen?dias=7")->assertOk();
    expect($r->json('estudiantes'))->toHaveCount(2); // la baja no sale
    $fila = collect($r->json('estudiantes'))->firstWhere('estudiante_id', $alumno->id);
    expect($fila)->toMatchArray([
        'lugar_ultimo' => 'casa', 'cuentos_completados' => 1, 'cuentos_completados_total' => 1, 'lecturas' => 1, 'palabras_escuchadas' => 14,
        'momentos_calma' => 1, 'usos_tablero' => 1, 'palabras_dificiles' => ['pepe', 'sapo'], 'tareas_atrasadas' => 0,
    ])->and($fila['juegos'])->toBe(['sesiones' => 1, 'aciertos' => 3, 'total' => 4])
        ->and($fila['ultimo_ingreso_at'])->not->toBeNull()->and($fila['ultima_actividad_at'])->not->toBeNull()
        ->and($fila['semana'])->toHaveCount(7)->and($fila['semana'][6])->toBeTrue()->and($fila['nivel_mas_alto'])->toBeString();
    $vacio = collect($r->json('estudiantes'))->firstWhere('estudiante_id', $sinActividad->id);
    expect($vacio['ultimo_ingreso_at'])->toBeNull()->and($vacio['lecturas'])->toBe(0)->and($vacio['semana'])->toBe(array_fill(0, 7, false));
    expect($r->json('cuentos_por_dia'))->toHaveCount(7)->and(collect($r->json('cuentos_por_dia'))->sum('valor'))->toBe(1)
        ->and($r->json('pictogramas_mas_usados.0.usos'))->toBe(2);
    expect(collect($r->json('estudiantes'))->pluck('estudiante_id')->all())->not->toContain($baja->id);

    $this->getJson("/api/v1/cursos/{$curso->id}/resumen?dias=0")->assertStatus(422);
});
