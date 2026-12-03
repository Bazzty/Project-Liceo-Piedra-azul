<?php

use App\Models\Curso;
use App\Models\Estudiante;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;

require_once __DIR__.'/ayudasActividad.php';

uses(RefreshDatabase::class);

const PNG = 'data:image/png;base64,iVBORw0KGgo=';

function calmaUrl(Estudiante $e): string
{
    return "/api/v1/estudiantes/{$e->id}";
}

it('la docente guarda la configuración de calma y la ve en la ficha y en /alumno/yo', function () {
    [$docente, , $alumno, $token] = actEscenario();
    $config = ['actividades' => ['respirar', 'sonidos'], 'sugerida' => 'sonidos'];

    actComoDocente($this, $docente)->patchJson(calmaUrl($alumno), ['calma' => $config])->assertOk();
    expect($this->patchJson(calmaUrl($alumno), ['calma' => $config])->json('calma'))->toEqual($config)
        ->and($alumno->fresh()->calma)->toEqual($config);

    $yo = actComoAlumno($this, $token)->getJson('/api/v1/alumno/yo')->assertOk();
    expect($yo->json('estudiante.calma'))->toEqual($config);
});

it('la configuración sin sugerida guarda null y calma null la restablece', function () {
    [$docente, , $alumno] = actEscenario();
    actComoDocente($this, $docente)->patchJson(calmaUrl($alumno), ['calma' => ['actividades' => ['dibujar']]])->assertOk();
    expect($alumno->fresh()->calma)->toEqual(['actividades' => ['dibujar'], 'sugerida' => null]);

    $this->patchJson(calmaUrl($alumno), ['calma' => null])->assertOk()->assertJsonPath('calma', null);
    expect($alumno->fresh()->calma)->toBeNull();
});

it('valida la configuración de calma', function (array $calma) {
    [$docente, , $alumno] = actEscenario();

    actComoDocente($this, $docente)->patchJson(calmaUrl($alumno), ['calma' => $calma])->assertUnprocessable();
    expect($alumno->fresh()->calma)->toBeNull();
})->with([
    'sugerida fuera de las actividades' => [['actividades' => ['respirar'], 'sugerida' => 'burbujas']],
    'sin actividades' => [['actividades' => []]],
    'sin la clave actividades' => [['sugerida' => null]],
    'actividad desconocida' => [['actividades' => ['saltar']]],
    'repetidas' => [['actividades' => ['respirar', 'respirar']]],
    'sugerida desconocida' => [['actividades' => ['respirar'], 'sugerida' => 'saltar']],
]);

it('un niño sin configuración devuelve calma null', function () {
    [, , , $token] = actEscenario();
    actComoAlumno($this, $token)->getJson('/api/v1/alumno/yo')->assertOk()->assertJsonPath('estudiante.calma', null);
});

it('guarda emoción y origen del momento de calma y los muestra a la docente', function () {
    [$docente, , $alumno, $token] = actEscenario();
    $item = ['id' => actUlid(), 'animo' => 'mejor', 'emocion' => 'nervioso', 'origen' => 'lectura', 'segundos' => 60,
        'actividades' => ['respirar-flor', 'sonidos'], 'ocurrido_at' => now()->subMinute()->toIso8601String()];

    actComoAlumno($this, $token)->postJson('/api/v1/alumno/registros', ['calma' => [$item]])->assertOk()->assertJsonPath('aceptados', 1);
    expect(DB::table('momentos_calma')->where('id', $item['id'])->first())->toMatchObject(['emocion' => 'nervioso', 'origen' => 'lectura']);

    actComoDocente($this, $docente);
    $c = $this->getJson("/api/v1/estudiantes/{$alumno->id}/actividad")->assertOk()->json('calma.0');
    expect($c)->toMatchArray(['emocion' => 'nervioso', 'origen' => 'lectura', 'animo' => 'mejor', 'segundos' => 60, 'actividades' => ['respirar-flor', 'sonidos']])
        ->and($c['fecha'])->toBeString();
});

it('emoción y origen son opcionales', function () {
    [$docente, , $alumno, $token] = actEscenario();
    $item = ['id' => actUlid(), 'segundos' => 10, 'ocurrido_at' => now()->subMinute()->toIso8601String()];

    actComoAlumno($this, $token)->postJson('/api/v1/alumno/registros', ['calma' => [$item]])->assertOk()->assertJsonPath('aceptados', 1);

    actComoDocente($this, $docente);
    expect($this->getJson("/api/v1/estudiantes/{$alumno->id}/actividad")->json('calma.0'))->toMatchArray(['emocion' => null, 'origen' => null]);
});

it('rechaza por ítem una emoción inválida o un origen demasiado largo', function (array $cambio) {
    [, , , $token] = actEscenario();
    $item = $cambio + ['id' => actUlid(), 'segundos' => 10, 'ocurrido_at' => now()->subMinute()->toIso8601String()];

    $r = actComoAlumno($this, $token)->postJson('/api/v1/alumno/registros', ['calma' => [$item]])->assertOk();
    expect($r->json('aceptados'))->toBe(0)->and($r->json('rechazados.0.tipo'))->toBe('calma');
    expect(DB::table('momentos_calma')->count())->toBe(0);
})->with([
    'emoción' => [['emocion' => 'feliz']],
    'origen' => [['origen' => str_repeat('a', 41)]],
    'actividad' => [['actividades' => ['saltar']]],
]);

function dibujo(array $cambios = []): array
{
    return array_replace(['id' => actUlid(), 'imagen' => PNG], $cambios);
}

it('el niño guarda un dibujo, lo lista y lo borra', function () {
    [, , , $token] = actEscenario();
    $d = dibujo();

    actComoAlumno($this, $token)->postJson('/api/v1/alumno/dibujos', $d)->assertCreated()
        ->assertJsonPath('id', $d['id'])->assertJsonPath('imagen', PNG)->assertJsonStructure(['id', 'creado', 'imagen']);
    $lista = actComoAlumno($this, $token)->getJson('/api/v1/alumno/dibujos')->assertOk()->assertJsonCount(1)->json();
    expect($lista[0])->toHaveKeys(['id', 'creado', 'imagen']);

    actComoAlumno($this, $token)->deleteJson("/api/v1/alumno/dibujos/{$d['id']}")->assertNoContent();
    actComoAlumno($this, $token)->getJson('/api/v1/alumno/dibujos')->assertOk()->assertJsonCount(0);
});

it('repetir el mismo id es idempotente', function () {
    [, , , $token] = actEscenario();
    $d = dibujo();

    actComoAlumno($this, $token)->postJson('/api/v1/alumno/dibujos', $d)->assertCreated();
    actComoAlumno($this, $token)->postJson('/api/v1/alumno/dibujos', $d)->assertOk()->assertJsonPath('id', $d['id']);
    expect(DB::table('dibujos')->count())->toBe(1);
});

it('la lista va del más nuevo al más antiguo', function () {
    [, , , $token] = actEscenario();
    $a = dibujo(['id' => '01J00000000000000000000A01']);
    $b = dibujo(['id' => '01J00000000000000000000A02']);
    actComoAlumno($this, $token)->postJson('/api/v1/alumno/dibujos', $a)->assertCreated();
    DB::table('dibujos')->where('id', $a['id'])->update(['created_at' => now()->subHour()]);
    actComoAlumno($this, $token)->postJson('/api/v1/alumno/dibujos', $b)->assertCreated();

    expect(actComoAlumno($this, $token)->getJson('/api/v1/alumno/dibujos')->json('*.id'))->toBe([$b['id'], $a['id']]);
});

it('la lista va por páginas: 12 por defecto, `antes` sigue desde el último y `limite` tiene tope', function () {
    [$docente, , $alumno, $token] = actEscenario();
    $ids = [];
    for ($i = 0; $i < 15; $i++) {
        // Dos con la misma hora: el id desempata y ninguno se repite ni se salta
        $ids[] = $id = sprintf('01J00000000000000000000B%02d', $i);
        DB::table('dibujos')->insert(['id' => $id, 'estudiante_id' => $alumno->id, 'imagen' => PNG, 'created_at' => now()->subMinutes(min($i, 13))]);
    }
    $esperado = array_merge(array_slice($ids, 0, 13), [$ids[14], $ids[13]]);

    $primera = actComoAlumno($this, $token)->getJson('/api/v1/alumno/dibujos')->assertOk()->assertJsonCount(12)->json('*.id');
    $segunda = actComoAlumno($this, $token)->getJson('/api/v1/alumno/dibujos?antes='.end($primera))->assertOk()->assertJsonCount(3)->json('*.id');
    expect([...$primera, ...$segunda])->toBe($esperado);

    actComoAlumno($this, $token)->getJson('/api/v1/alumno/dibujos?limite=31')->assertUnprocessable();
    actComoAlumno($this, $token)->getJson('/api/v1/alumno/dibujos?limite=5')->assertJsonCount(5);
    // Un ancla que ya no está (o es de otro niño) no rompe nada: lista vacía
    actComoAlumno($this, $token)->getJson('/api/v1/alumno/dibujos?antes='.actUlid())->assertOk()->assertJsonCount(0);

    actComoDocente($this, $docente)->getJson("/api/v1/estudiantes/{$alumno->id}/dibujos")->assertOk()->assertJsonCount(12);
});

it('con 60 dibujos, el siguiente borra el más antiguo', function () {
    [, , $alumno, $token] = actEscenario();
    $ids = [];
    for ($i = 0; $i < 60; $i++) {
        $ids[] = $id = actUlid();
        DB::table('dibujos')->insert(['id' => $id, 'estudiante_id' => $alumno->id, 'imagen' => PNG, 'created_at' => now()->subMinutes(100 - $i)]);
    }

    actComoAlumno($this, $token)->postJson('/api/v1/alumno/dibujos', dibujo())->assertCreated();

    expect(DB::table('dibujos')->where('estudiante_id', $alumno->id)->count())->toBe(60)
        ->and(DB::table('dibujos')->where('id', $ids[0])->exists())->toBeFalse()
        ->and(DB::table('dibujos')->where('id', $ids[1])->exists())->toBeTrue();
});

it('rechaza imágenes que no son webp o png en base64, ids malos o demasiado grandes', function (array $cambio) {
    [, , , $token] = actEscenario();

    actComoAlumno($this, $token)->postJson('/api/v1/alumno/dibujos', dibujo($cambio))->assertUnprocessable();
    expect(DB::table('dibujos')->count())->toBe(0);
})->with([
    'texto cualquiera' => [['imagen' => 'hola']],
    'jpeg' => [['imagen' => 'data:image/jpeg;base64,AAAA']],
    'svg' => [['imagen' => 'data:image/svg+xml;base64,AAAA']],
    'url externa' => [['imagen' => 'https://ejemplo.cl/a.png']],
    'id no ulid' => [['id' => 'abc']],
]);

it('la imagen de más de 400000 caracteres se rechaza', function () {
    [, , , $token] = actEscenario();
    $grande = 'data:image/webp;base64,'.str_repeat('A', 400000);

    actComoAlumno($this, $token)->postJson('/api/v1/alumno/dibujos', dibujo(['imagen' => $grande]))->assertUnprocessable();
    actComoAlumno($this, $token)->postJson('/api/v1/alumno/dibujos', dibujo(['imagen' => substr($grande, 0, 400000)]))->assertCreated();
});

it('el dibujo de otro niño no se puede borrar ni ver (404) ni pisar', function () {
    [, , $otro, $tokenOtro] = actEscenario('Ana');
    [, , , $token] = actEscenario('Luz');
    $d = dibujo();
    actComoAlumno($this, $tokenOtro)->postJson('/api/v1/alumno/dibujos', $d)->assertCreated();

    actComoAlumno($this, $token)->deleteJson("/api/v1/alumno/dibujos/{$d['id']}")->assertNotFound();
    actComoAlumno($this, $token)->getJson('/api/v1/alumno/dibujos')->assertOk()->assertJsonCount(0);
    actComoAlumno($this, $token)->postJson('/api/v1/alumno/dibujos', $d)->assertStatus(409);
    expect(DB::table('dibujos')->where('id', $d['id'])->value('estudiante_id'))->toBe($otro->id);
});

it('un token de docente no usa las rutas de dibujos del alumno', function () {
    [$docente] = actEscenario();
    actComoDocente($this, $docente);

    $this->getJson('/api/v1/alumno/dibujos')->assertForbidden();
    $this->postJson('/api/v1/alumno/dibujos', dibujo())->assertForbidden();
});

it('la docente ve los dibujos del niño de su curso, y la de otro curso no lo encuentra (404, como la actividad)', function () {
    [$docente, , $alumno, $token] = actEscenario();
    $d = dibujo();
    actComoAlumno($this, $token)->postJson('/api/v1/alumno/dibujos', $d)->assertCreated();

    actComoDocente($this, $docente)->getJson("/api/v1/estudiantes/{$alumno->id}/dibujos")->assertOk()
        ->assertJsonCount(1)->assertJsonPath('0.id', $d['id'])->assertJsonPath('0.imagen', PNG);

    $ajena = User::factory()->create(['rol' => 'docente']);
    Curso::create(['nombre' => 'Otro curso', 'anio' => (int) now()->year, 'docente_id' => $ajena->id]);
    actComoDocente($this, $ajena)->getJson("/api/v1/estudiantes/{$alumno->id}/dibujos")->assertNotFound();
});

it('un token de alumno no ve los dibujos por la ruta de la docente', function () {
    [, , $alumno, $token] = actEscenario();

    actComoAlumno($this, $token)->getJson("/api/v1/estudiantes/{$alumno->id}/dibujos")->assertForbidden();
});
