<?php

use App\Models\Curso;
use App\Models\Estudiante;
use App\Models\Periodo;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

it('la docente asignada ve y edita los estudiantes del curso; la titular quitada deja de verlos', function () {
    $admin = User::factory()->create(['rol' => 'admin']);
    $titular = User::factory()->create(['rol' => 'docente']);
    $pie = User::factory()->create(['rol' => 'docente']);
    $curso = Curso::create(['nombre' => 'Kínder A', 'anio' => 2026, 'docente_id' => $titular->id]);
    $estudiante = Estudiante::create(['curso_id' => $curso->id, 'nombre' => 'Luz']);

    Sanctum::actingAs($admin);
    $this->putJson("/api/v1/usuarios/{$pie->id}/cursos", ['curso_ids' => [$curso->id]])->assertOk();
    $this->putJson("/api/v1/usuarios/{$titular->id}/cursos", ['curso_ids' => []])->assertOk();

    Sanctum::actingAs($pie);
    $this->getJson('/api/v1/estudiantes')->assertOk()->assertJsonCount(1);
    $this->patchJson("/api/v1/estudiantes/{$estudiante->id}", ['nombre' => 'Sol'])->assertOk();

    Sanctum::actingAs($titular);
    $this->getJson('/api/v1/estudiantes')->assertOk()->assertJsonCount(0);
});

it('un cuento no acepta imágenes de otros sitios, pero sí las de la app, ARASAAC y dibujos guardados', function () {
    Sanctum::actingAs(User::factory()->create(['rol' => 'docente']));
    $pagina = fn (string $url) => ['numeroPagina' => 1, 'textoCompleto' => 'Misi.', 'palabras' => [['texto' => 'Misi', 'pictogramaUrl' => $url]]];
    $cuento = fn (string $url) => ['nivel_codigo' => 'A', 'titulo' => 'Misi', 'contenido' => ['paginas' => [$pagina($url)]]];

    $this->postJson('/api/v1/cuentos', $cuento('https://tracker.example/p.png'))->assertUnprocessable();
    $this->postJson('/api/v1/cuentos', $cuento('//tracker.example/p.png'))->assertUnprocessable();
    $this->postJson('/api/v1/cuentos', $cuento('https://static.arasaac.org/pictograms/1/1_500.png'))->assertCreated();
    $this->postJson('/api/v1/cuentos', $cuento('data:image/webp;base64,QUJD'))->assertCreated();
    $creado = $this->postJson('/api/v1/cuentos', $cuento('/pictogramas/arasaac/gato.png'))->assertCreated();

    // Las reglas por campo no recortan el resto de la página.
    expect($creado->json('contenido.paginas.0.textoCompleto'))->toBe('Misi.')
        ->and($creado->json('contenido.paginas.0.palabras.0.texto'))->toBe('Misi');

    // El navegador lee «\» como «/»: «/\tracker.example» saldría a un tercero.
    $this->postJson('/api/v1/cuentos', $cuento('/\\tracker.example/p.png'))->assertUnprocessable();
    $this->postJson('/api/v1/cuentos', $cuento('/pictogramas/\\tracker.example/p.png'))->assertUnprocessable();

    $muchas = array_fill(0, 61, $pagina('/pictogramas/arasaac/gato.png'));
    $this->postJson('/api/v1/cuentos', ['nivel_codigo' => 'A', 'titulo' => 'Largo', 'contenido' => ['paginas' => $muchas]])->assertUnprocessable();
});

it('un semestre cerrado no cambia de fechas y las ediciones del calendario quedan registradas', function () {
    $docente = User::factory()->create(['rol' => 'docente']);
    $curso = Curso::create(['nombre' => 'Kínder A', 'anio' => 2026, 'docente_id' => $docente->id]);
    $periodo = Periodo::create(['curso_id' => $curso->id, 'nombre' => 'Primer semestre', 'inicio' => '2026-03-02', 'fin' => '2026-07-10']);
    Sanctum::actingAs($docente);

    $this->patchJson("/api/v1/periodos/{$periodo->id}", ['nombre' => 'Semestre 1'])->assertOk();
    $fecha = $this->postJson("/api/v1/cursos/{$curso->id}/fechas", ['fecha' => '2026-04-01', 'titulo' => 'Reunión'])->assertCreated()->json('id');
    $this->deleteJson("/api/v1/fechas/{$fecha}")->assertSuccessful();
    expect(DB::table('audit_logs')->whereIn('accion', ['periodo.editar', 'fecha.crear', 'fecha.borrar'])->count())->toBe(3);

    $periodo->update(['cerrado_en' => now()]);
    $this->patchJson("/api/v1/periodos/{$periodo->id}", ['fin' => '2026-08-01'])->assertUnprocessable()->assertJsonValidationErrors('periodo');
});

it('no se crea un curso a nombre de una docente desactivada', function () {
    $inactiva = User::factory()->create(['rol' => 'docente', 'activo' => false]);
    Sanctum::actingAs(User::factory()->create(['rol' => 'admin']));

    $this->postJson('/api/v1/cursos', ['nombre' => 'Kínder B', 'anio' => 2026, 'docente_id' => $inactiva->id])
        ->assertUnprocessable()->assertJsonValidationErrors('docente_id');
});

it('al desactivar a la única docente de un curso se avisa que quedó sin docente activa', function () {
    $sola = User::factory()->create(['rol' => 'docente']);
    $acompanada = User::factory()->create(['rol' => 'docente']);
    $otra = User::factory()->create(['rol' => 'docente']);
    Curso::create(['nombre' => 'Kínder A', 'anio' => 2026, 'docente_id' => $sola->id]);
    Curso::create(['nombre' => 'Kínder B', 'anio' => 2026, 'docente_id' => $acompanada->id])->docentes()->attach($otra->id);
    Sanctum::actingAs(User::factory()->create(['rol' => 'admin']));

    $this->patchJson("/api/v1/usuarios/{$sola->id}", ['activo' => false])->assertOk()->assertJsonPath('cursos_sin_docente', ['Kínder A']);
    $this->patchJson("/api/v1/usuarios/{$acompanada->id}", ['activo' => false])->assertOk()->assertJsonPath('cursos_sin_docente', []);
});

it('el contenido del cuento solo guarda claves conocidas y valida la imagen de cada página', function () {
    Sanctum::actingAs(User::factory()->create(['rol' => 'docente']));
    $cuento = fn (array $pagina) => ['nivel_codigo' => 'A', 'titulo' => 'Misi', 'contenido' => ['paginas' => [$pagina]]];

    $this->postJson('/api/v1/cuentos', $cuento(['numeroPagina' => 1, 'textoCompleto' => 'Misi.', 'palabras' => [], 'imagenPaginaUrl' => 'https://tracker.example/x.png']))
        ->assertUnprocessable();
    $this->postJson('/api/v1/cuentos', ['nivel_codigo' => 'A', 'titulo' => 'Misi', 'contenido' => ['paginas' => ['hola']]])->assertUnprocessable();
    $this->postJson('/api/v1/cuentos', $cuento(['numeroPagina' => 1, 'textoCompleto' => 'Misi.', 'palabras' => ['hola']]))->assertUnprocessable();

    $creado = $this->postJson('/api/v1/cuentos', $cuento([
        'numeroPagina' => 1,
        'textoCompleto' => 'Misi.',
        'rastreo' => 'https://tracker.example/x.png',
        'palabras' => [['texto' => 'Misi', 'otra' => 'x', 'silabas' => [['texto' => 'Mi', 'audioUrl' => '/audio/mi.mp3', 'extra' => 1]]]],
    ]))->assertCreated();

    expect($creado->json('contenido.paginas.0'))->toEqual([
        'numeroPagina' => 1,
        'textoCompleto' => 'Misi.',
        'palabras' => [['texto' => 'Misi', 'silabas' => [['texto' => 'Mi', 'audioUrl' => '/audio/mi.mp3']]]],
    ]);
});
