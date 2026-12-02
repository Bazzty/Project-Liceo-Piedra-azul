<?php

use App\Models\Pictograma;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

function pictogramaNuevo(array $extra = []): array
{
    return $extra + [
        'palabra' => 'Pelota roja',
        'categoria' => 'objetos',
        'imagen' => 'data:image/png;base64,iVBORw0KGgo=',
        'alt_text' => 'Una pelota roja de goma',
        'origen' => 'foto',
    ];
}

it('lista los pictogramas activos con su ref, y filtra por categoría y texto', function () {
    Sanctum::actingAs(User::factory()->create(['rol' => 'docente']));

    $todos = $this->getJson('/api/v1/pictogramas')->assertOk()
        ->assertJsonStructure([['ref', 'palabra', 'categoria', 'imagen', 'alt_text', 'audio', 'origen']])->json();
    expect(count($todos))->toBe(42)->and(collect($todos)->pluck('ref'))->toContain('pic-yo');

    $objetos = $this->getJson('/api/v1/pictogramas?categoria=objetos')->assertOk()->json();
    expect($objetos)->not->toBeEmpty()->and(collect($objetos)->pluck('categoria')->unique()->all())->toBe(['objetos']);

    $this->getJson('/api/v1/pictogramas?q=AGU')->assertOk()->assertJsonPath('0.ref', 'pic-agua');
    expect($this->getJson('/api/v1/pictogramas?q=%25')->assertOk()->json())->toBe([]);

    Pictograma::where('clave_app', 'pic-yo')->update(['activo' => false]);
    expect(collect($this->getJson('/api/v1/pictogramas')->json())->pluck('ref'))->not->toContain('pic-yo');
});

it('la docente crea un pictograma propio y queda en el catálogo', function () {
    $docente = Sanctum::actingAs(User::factory()->create(['rol' => 'docente']));

    $r = $this->postJson('/api/v1/pictogramas', pictogramaNuevo())->assertCreated()
        ->assertJson(['palabra' => 'Pelota roja', 'categoria' => 'objetos', 'origen' => 'foto', 'alt_text' => 'Una pelota roja de goma', 'audio' => null]);

    $pictograma = Pictograma::findOrFail($r->json('ref'));
    expect($pictograma->subido_por)->toBe($docente->id)->and($pictograma->clave_app)->toBeNull()->and($pictograma->activo)->toBeTrue();
    expect(collect($this->getJson('/api/v1/pictogramas?q=pelota')->json())->pluck('ref'))->toContain($pictograma->id);
    expect(DB::table('audit_logs')->where('accion', 'pictograma.crear')->count())->toBe(1);

    // Se puede usar en un tablero citándolo por su ref.
    $this->postJson('/api/v1/pictogramas', pictogramaNuevo(['palabra' => 'Gato', 'origen' => 'arasaac', 'arasaac_id' => 2345, 'imagen' => 'https://static.arasaac.org/pictograms/2345/2345_300.png']))
        ->assertCreated()->assertJsonPath('origen', 'arasaac');
});

it('rechaza texto alternativo vacío, URL externa y datos incoherentes', function () {
    Sanctum::actingAs(User::factory()->create(['rol' => 'docente']));

    $this->postJson('/api/v1/pictogramas', pictogramaNuevo(['alt_text' => '']))->assertStatus(422)->assertJsonValidationErrors(['alt_text']);
    $this->postJson('/api/v1/pictogramas', pictogramaNuevo(['alt_text' => '   ']))->assertStatus(422)->assertJsonValidationErrors(['alt_text']);
    $this->postJson('/api/v1/pictogramas', pictogramaNuevo(['imagen' => 'https://otro.sitio/x.png']))->assertStatus(422)->assertJsonValidationErrors(['imagen']);
    $this->postJson('/api/v1/pictogramas', pictogramaNuevo(['imagen' => 'data:text/html;base64,AAAA']))->assertStatus(422)->assertJsonValidationErrors(['imagen']);
    $this->postJson('/api/v1/pictogramas', pictogramaNuevo(['categoria' => 'no-existe']))->assertStatus(422)->assertJsonValidationErrors(['categoria']);
    $this->postJson('/api/v1/pictogramas', pictogramaNuevo(['palabra' => str_repeat('a', 81)]))->assertStatus(422)->assertJsonValidationErrors(['palabra']);
    $this->postJson('/api/v1/pictogramas', pictogramaNuevo(['origen' => 'arasaac']))->assertStatus(422)->assertJsonValidationErrors(['arasaac_id']);
    $this->postJson('/api/v1/pictogramas', pictogramaNuevo(['arasaac_id' => 5]))->assertStatus(422)->assertJsonValidationErrors(['arasaac_id']);
    $this->postJson('/api/v1/pictogramas', pictogramaNuevo(['imagen' => 'data:image/png;base64,'.str_repeat('A', 300001)]))->assertStatus(422)->assertJsonValidationErrors(['imagen']);
});

it('guarda imágenes data:image largas (más de 255 caracteres)', function () {
    Sanctum::actingAs(User::factory()->create(['rol' => 'docente']));
    $imagen = 'data:image/png;base64,'.str_repeat('A', 20000);

    $this->postJson('/api/v1/pictogramas', pictogramaNuevo(['imagen' => $imagen]))->assertCreated()->assertJsonPath('imagen', $imagen);
});

it('las rutas exigen sesión de personal', function () {
    $this->getJson('/api/v1/pictogramas')->assertUnauthorized();
    $this->postJson('/api/v1/pictogramas', pictogramaNuevo())->assertUnauthorized();
});

it('GET /niveles es público y trae los cinco niveles en orden', function () {
    $r = $this->getJson('/api/v1/niveles')->assertOk()->assertJsonCount(5)
        ->assertJsonStructure([['codigo', 'nombre', 'descripcion', 'orden']]);

    expect(array_column($r->json(), 'codigo'))->toBe(['A', 'B', 'C', 'D', 'E'])
        ->and(array_column($r->json(), 'orden'))->toBe([1, 2, 3, 4, 5]);
});
