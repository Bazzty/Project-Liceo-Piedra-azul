<?php

use App\Models\Curso;
use App\Models\Estudiante;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

function tableroDeAula(string $rol = 'docente'): array
{
    $docente = User::factory()->create(['rol' => $rol]);
    $curso = Curso::create(['nombre' => 'Kínder '.fake()->unique()->lexify('???'), 'anio' => (int) now()->year, 'docente_id' => $docente->id]);
    $alumno = Estudiante::create(['curso_id' => $curso->id, 'nombre' => 'Luz', 'inicial_apellido' => 'R']);

    return [$docente, $alumno];
}

/** El niño entra con su token real (un Estudiante no es una cuenta de personal, Sanctum::actingAs no lo admite). */
function comoAlumno($test, Estudiante $alumno): void
{
    app('auth')->forgetGuards();
    $test->withHeader('Authorization', 'Bearer '.$alumno->createToken('alumno', ['alumno'])->plainTextToken);
}

function celdaPalabra(int $orden, string $pic, string $texto, array $extra = []): array
{
    return $extra + ['orden' => $orden, 'tipo' => 'palabra', 'pictograma' => $pic, 'texto_mostrado' => $texto, 'categoria' => 'basicas'];
}

function arbolDePrueba(array $cambios = []): array
{
    return $cambios + [
        'nombre' => 'Tablero de Luz',
        'volver_al_elegir' => false,
        'celdas' => [
            celdaPalabra(1, 'pic-yo', 'yo', ['es_nucleo' => true]),
            celdaPalabra(2, 'pic-quiero', 'quiero', ['es_nucleo' => true, 'texto_hablado' => 'Yo quiero']),
            [
                'orden' => 3, 'tipo' => 'carpeta', 'pictograma' => 'pic-agua', 'texto_mostrado' => 'Necesidades', 'categoria' => 'necesidades',
                'carpeta' => [
                    'nombre' => 'Necesidades',
                    'volver_al_elegir' => true,
                    'celdas' => [
                        celdaPalabra(1, 'pic-agua', 'agua', ['categoria' => 'necesidades', 'texto_hablado' => 'Quiero agua', 'audio_path' => '/audio/tablero/agua.mp3', 'audio_texto' => 'Quiero agua']),
                        celdaPalabra(2, 'pic-comer', 'comer', ['categoria' => 'necesidades']),
                    ],
                ],
            ],
        ],
    ];
}

function conTablero(string $tabla): int
{
    return DB::table($tabla)->count();
}

it('la plantilla general viene sembrada, con núcleo y carpetas', function () {
    Sanctum::actingAs(User::factory()->create(['rol' => 'docente']));

    $r = $this->getJson('/api/v1/tableros/plantilla')->assertOk()
        ->assertJsonPath('es_plantilla', true)
        ->assertJsonPath('nombre', 'Plantilla general');

    $celdas = collect($r->json('celdas'));
    expect($celdas->where('tipo', 'carpeta')->count())->toBe(5)
        ->and($celdas->where('es_nucleo', true)->count())->toBe(8)
        ->and($celdas->where('tipo', 'carpeta')->every(fn ($c) => count($c['carpeta']['celdas']) > 0 && $c['imagen'] !== null))->toBeTrue()
        ->and($celdas->pluck('orden')->all())->toBe(range(1, 13));
});

it('PUT y GET conservan carpetas, núcleo, orden y textos', function () {
    [$docente, $alumno] = tableroDeAula();
    Sanctum::actingAs($docente);

    $this->getJson("/api/v1/estudiantes/{$alumno->id}/tablero")->assertOk()->assertJsonPath('es_plantilla', true);

    $guardado = $this->putJson("/api/v1/estudiantes/{$alumno->id}/tablero", arbolDePrueba())->assertOk()
        ->assertJsonPath('es_plantilla', false)->json();

    $leido = $this->getJson("/api/v1/estudiantes/{$alumno->id}/tablero")->assertOk()->json();
    expect($leido)->toBe($guardado)
        ->and($leido['nombre'])->toBe('Tablero de Luz')
        ->and($leido['volver_al_elegir'])->toBeFalse()
        ->and(array_column($leido['celdas'], 'orden'))->toBe([1, 2, 3])
        ->and($leido['celdas'][0]['es_nucleo'])->toBeTrue()
        ->and($leido['celdas'][1]['texto_hablado'])->toBe('Yo quiero')
        ->and($leido['celdas'][0]['pictograma'])->toBe('pic-yo')
        ->and($leido['celdas'][0]['imagen'])->toBeString();

    $carpeta = $leido['celdas'][2];
    expect($carpeta['tipo'])->toBe('carpeta')
        ->and($carpeta['carpeta']['nombre'])->toBe('Necesidades')
        ->and($carpeta['carpeta']['volver_al_elegir'])->toBeTrue()
        ->and($carpeta['carpeta']['celdas'][0]['audio_path'])->toBe('/audio/tablero/agua.mp3')
        ->and($carpeta['carpeta']['celdas'][0]['audio_texto'])->toBe('Quiero agua')
        ->and($carpeta['carpeta']['celdas'][0]['categoria'])->toBe('necesidades');

    $propio = DB::table('tableros')->where('estudiante_id', $alumno->id)->first();
    expect($propio->copiado_de_id)->toBe(DB::table('tableros')->where('es_general', true)->value('id'));
    expect(DB::table('audit_logs')->where('accion', 'tablero.guardar')->count())->toBe(1);
});

it('un segundo PUT reemplaza el conjunto sin dejar huérfanos', function () {
    [$docente, $alumno] = tableroDeAula();
    Sanctum::actingAs($docente);
    $url = "/api/v1/estudiantes/{$alumno->id}/tablero";

    $this->putJson($url, arbolDePrueba())->assertOk();
    $tablerosAntes = conTablero('tableros');
    $celdasAntes = conTablero('tablero_celdas');

    // Mismo contenido: mismas filas.
    $this->putJson($url, arbolDePrueba())->assertOk();
    expect(conTablero('tableros'))->toBe($tablerosAntes)->and(conTablero('tablero_celdas'))->toBe($celdasAntes);

    // Se quita la carpeta y se reordena: la carpeta y sus celdas desaparecen.
    $simple = ['nombre' => 'Solo palabras', 'celdas' => [celdaPalabra(2, 'pic-yo', 'yo'), celdaPalabra(1, 'pic-quiero', 'quiero')]];
    $r = $this->putJson($url, $simple)->assertOk();
    expect(conTablero('tableros'))->toBe($tablerosAntes - 1)
        ->and(conTablero('tablero_celdas'))->toBe($celdasAntes - 3)
        ->and(array_column($r->json('celdas'), 'texto_mostrado'))->toBe(['quiero', 'yo'])
        ->and(DB::table('tableros')->where('estudiante_id', $alumno->id)->count())->toBe(1);
});

it('rechaza una carpeta dentro de otra carpeta', function () {
    [$docente, $alumno] = tableroDeAula();
    Sanctum::actingAs($docente);
    $arbol = arbolDePrueba();
    $arbol['celdas'][2]['carpeta']['celdas'][] = ['orden' => 3, 'tipo' => 'carpeta', 'pictograma' => null, 'texto_mostrado' => 'Dentro', 'categoria' => 'necesidades', 'carpeta' => ['nombre' => 'X', 'celdas' => []]];

    $r = $this->putJson("/api/v1/estudiantes/{$alumno->id}/tablero", $arbol)->assertStatus(422)
        ->assertJsonValidationErrors(['celdas.2.carpeta.celdas.2.tipo']);
    expect($r->json('errors')['celdas.2.carpeta.celdas.2.tipo'][0])->toBe('Una carpeta no puede contener otras carpetas.');
    expect(DB::table('tableros')->where('estudiante_id', $alumno->id)->exists())->toBeFalse();
});

it('rechaza es_nucleo dentro de una carpeta', function () {
    [$docente, $alumno] = tableroDeAula();
    Sanctum::actingAs($docente);
    $arbol = arbolDePrueba();
    $arbol['celdas'][2]['carpeta']['celdas'][1]['es_nucleo'] = true;

    $this->putJson("/api/v1/estudiantes/{$alumno->id}/tablero", $arbol)->assertStatus(422)
        ->assertJsonValidationErrors(['celdas.2.carpeta.celdas.1.es_nucleo']);
});

it('rechaza un pictograma inexistente, una categoría inexistente y órdenes repetidos', function () {
    [$docente, $alumno] = tableroDeAula();
    Sanctum::actingAs($docente);
    $url = "/api/v1/estudiantes/{$alumno->id}/tablero";

    $this->putJson($url, ['nombre' => 'A', 'celdas' => [celdaPalabra(1, 'pic-no-existe', 'x')]])
        ->assertStatus(422)->assertJsonValidationErrors(['celdas.0.pictograma']);
    $this->putJson($url, ['nombre' => 'A', 'celdas' => [celdaPalabra(1, 'pic-yo', 'x', ['categoria' => 'nada'])]])
        ->assertStatus(422)->assertJsonValidationErrors(['celdas.0.categoria']);
    $this->putJson($url, ['nombre' => 'A', 'celdas' => [celdaPalabra(1, 'pic-yo', 'a'), celdaPalabra(1, 'pic-quiero', 'b')]])
        ->assertStatus(422)->assertJsonValidationErrors(['celdas.1.orden']);
    $this->putJson($url, ['nombre' => 'A', 'celdas' => [['orden' => 1, 'tipo' => 'palabra', 'texto_mostrado' => 'x', 'categoria' => 'basicas']]])
        ->assertStatus(422)->assertJsonValidationErrors(['celdas.0.pictograma']);
    expect(DB::table('tableros')->where('estudiante_id', $alumno->id)->exists())->toBeFalse();
});

it('valida largos, cantidades y la dirección del audio', function () {
    [$docente, $alumno] = tableroDeAula();
    Sanctum::actingAs($docente);
    $url = "/api/v1/estudiantes/{$alumno->id}/tablero";

    $this->putJson($url, ['nombre' => str_repeat('a', 41), 'celdas' => []])->assertStatus(422)->assertJsonValidationErrors(['nombre']);
    $this->putJson($url, ['nombre' => 'A', 'celdas' => [celdaPalabra(1, 'pic-yo', str_repeat('a', 61))]])->assertStatus(422)->assertJsonValidationErrors(['celdas.0.texto_mostrado']);
    $this->putJson($url, ['nombre' => 'A', 'celdas' => [celdaPalabra(1, 'pic-yo', 'a', ['texto_hablado' => str_repeat('a', 121)])]])->assertStatus(422)->assertJsonValidationErrors(['celdas.0.texto_hablado']);
    $this->putJson($url, ['nombre' => 'A', 'celdas' => [celdaPalabra(1, 'pic-yo', 'a', ['audio_path' => 'https://otro.sitio/a.mp3', 'audio_texto' => 'a'])]])->assertStatus(422)->assertJsonValidationErrors(['celdas.0.audio_path']);
    $this->putJson($url, ['nombre' => 'A', 'celdas' => [celdaPalabra(1, 'pic-yo', 'a', ['audio_path' => '/audio/a.mp3'])]])->assertStatus(422)->assertJsonValidationErrors(['celdas.0.audio_texto']);

    $muchas = array_map(fn ($i) => celdaPalabra($i, 'pic-yo', 'a'), range(1, 61));
    $this->putJson($url, ['nombre' => 'A', 'celdas' => $muchas])->assertStatus(422)->assertJsonValidationErrors(['celdas']);

    $carpetas = array_map(fn ($i) => ['orden' => $i, 'tipo' => 'carpeta', 'pictograma' => null, 'texto_mostrado' => "C{$i}", 'categoria' => 'basicas', 'carpeta' => ['nombre' => "C{$i}", 'celdas' => []]], range(1, 13));
    $this->putJson($url, ['nombre' => 'A', 'celdas' => $carpetas])->assertStatus(422)->assertJsonValidationErrors(['celdas']);
});

it('el alumno sin tablero propio recibe la plantilla y con tablero recibe el suyo', function () {
    [$docente, $alumno] = tableroDeAula();

    comoAlumno($this, $alumno);
    $this->getJson('/api/v1/alumno/tablero')->assertOk()->assertJsonPath('es_plantilla', true)->assertJsonPath('nombre', 'Plantilla general');

    app('auth')->forgetGuards();
    $this->withHeaders(['Authorization' => '']);
    Sanctum::actingAs($docente);
    $this->putJson("/api/v1/estudiantes/{$alumno->id}/tablero", arbolDePrueba())->assertOk();

    comoAlumno($this, $alumno);
    $this->getJson('/api/v1/alumno/tablero')->assertOk()
        ->assertJsonPath('es_plantilla', false)->assertJsonPath('nombre', 'Tablero de Luz')
        ->assertJsonPath('celdas.2.carpeta.celdas.0.texto_mostrado', 'agua');
});

it('un alumno no ve el tablero de otro: solo recibe el suyo', function () {
    [$docente, $alumno] = tableroDeAula();
    $otro = Estudiante::create(['curso_id' => $alumno->curso_id, 'nombre' => 'Teo', 'inicial_apellido' => 'S']);
    app('auth')->forgetGuards();
    $this->withHeaders(['Authorization' => '']);
    Sanctum::actingAs($docente);
    $this->putJson("/api/v1/estudiantes/{$alumno->id}/tablero", arbolDePrueba())->assertOk();

    comoAlumno($this, $otro);
    $this->getJson('/api/v1/alumno/tablero')->assertOk()->assertJsonPath('es_plantilla', true);
});

it('DELETE vuelve a la plantilla y borra la copia sin dejar filas', function () {
    [$docente, $alumno] = tableroDeAula();
    Sanctum::actingAs($docente);
    $url = "/api/v1/estudiantes/{$alumno->id}/tablero";
    $tablerosBase = conTablero('tableros');
    $celdasBase = conTablero('tablero_celdas');

    $this->putJson($url, arbolDePrueba())->assertOk();
    $this->deleteJson($url)->assertOk()->assertJsonPath('es_plantilla', true);

    expect(conTablero('tableros'))->toBe($tablerosBase)->and(conTablero('tablero_celdas'))->toBe($celdasBase);
    $this->getJson($url)->assertOk()->assertJsonPath('es_plantilla', true);
    expect(DB::table('audit_logs')->where('accion', 'tablero.restablecer')->count())->toBe(1);
});

it('una docente de otro curso recibe 404, el admin sí accede', function () {
    [, $alumno] = tableroDeAula();
    $ajena = User::factory()->create(['rol' => 'docente']);
    $url = "/api/v1/estudiantes/{$alumno->id}/tablero";

    Sanctum::actingAs($ajena);
    $this->getJson($url)->assertNotFound();
    $this->putJson($url, arbolDePrueba())->assertNotFound();
    $this->deleteJson($url)->assertNotFound();

    Sanctum::actingAs(User::factory()->create(['rol' => 'admin']));
    $this->getJson($url)->assertOk();
});

it('un token de alumno recibe 403 en las rutas de la docente y sin sesión 401', function () {
    [, $alumno] = tableroDeAula();
    $url = "/api/v1/estudiantes/{$alumno->id}/tablero";

    $this->getJson($url)->assertUnauthorized();
    $this->getJson('/api/v1/alumno/tablero')->assertUnauthorized();

    comoAlumno($this, $alumno);
    $this->getJson($url)->assertForbidden();
    $this->putJson($url, arbolDePrueba())->assertForbidden();
    $this->deleteJson($url)->assertForbidden();
    $this->getJson('/api/v1/tableros/plantilla')->assertForbidden();
    $this->putJson('/api/v1/tableros/plantilla', arbolDePrueba())->assertForbidden();
    $this->getJson('/api/v1/pictogramas')->assertForbidden();
});

it('un token de docente no sirve en la ruta del alumno', function () {
    Sanctum::actingAs(User::factory()->create(['rol' => 'docente']));
    $this->getJson('/api/v1/alumno/tablero')->assertForbidden();
});

it('solo el admin cambia la plantilla general', function () {
    Sanctum::actingAs(User::factory()->create(['rol' => 'docente']));
    $this->putJson('/api/v1/tableros/plantilla', arbolDePrueba())->assertForbidden();

    $admin = Sanctum::actingAs(User::factory()->create(['rol' => 'admin']));
    $this->putJson('/api/v1/tableros/plantilla', arbolDePrueba(['nombre' => 'Plantilla nueva']))->assertOk()
        ->assertJsonPath('es_plantilla', true)->assertJsonPath('nombre', 'Plantilla nueva');

    expect(DB::table('tableros')->where('es_general', true)->count())->toBe(1);
    $this->getJson('/api/v1/tableros/plantilla')->assertOk()->assertJsonPath('nombre', 'Plantilla nueva')->assertJsonPath('celdas.2.carpeta.nombre', 'Necesidades');
    expect(DB::table('audit_logs')->where('accion', 'tablero.guardar')->where('usuario_id', $admin->id)->count())->toBe(1);
});
