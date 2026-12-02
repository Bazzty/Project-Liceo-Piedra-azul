<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\CategoriaPictograma;
use App\Models\Pictograma;
use App\Tableros\UrlsPermitidas;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/** Catálogo de pictogramas para armar tableros: la docente lista y suma dibujos propios, fotos o de ARASAAC. */
class PictogramaController extends Controller
{
    private const TOPE = 500;

    public function index(Request $request): JsonResponse
    {
        $filtros = $request->validate([
            'categoria' => ['nullable', 'string', 'max:30'],
            'q' => ['nullable', 'string', 'max:80'],
        ]);

        $consulta = Pictograma::with('categoria:id,clave')->where('activo', true)->orderBy('palabra')->orderBy('id');
        if (! empty($filtros['categoria'])) {
            $consulta->whereIn('categoria_id', CategoriaPictograma::where('clave', $filtros['categoria'])->select('id'));
        }
        if (! empty($filtros['q'])) {
            // Se escapan «%», «_» y «\» para que la búsqueda sea por texto y no por patrón.
            $texto = addcslashes($filtros['q'], '%_\\');
            $consulta->where('palabra', 'ilike', "%{$texto}%");
        }

        return response()->json($consulta->limit(self::TOPE)->get()->map(fn (Pictograma $p) => $this->presentar($p))->all());
    }

    public function store(Request $request): JsonResponse
    {
        $datos = $request->validate([
            'palabra' => ['required', 'string', 'max:80'],
            'categoria' => ['required', 'string', Rule::exists('categorias_pictograma', 'clave')],
            'imagen' => ['required', 'string', 'max:300000', 'regex:'.UrlsPermitidas::IMAGEN],
            'alt_text' => ['required', 'string', 'max:200'],
            'origen' => ['required', Rule::in(['propio', 'foto', 'arasaac'])],
            'arasaac_id' => [Rule::requiredIf($request->input('origen') === 'arasaac'), Rule::prohibitedIf($request->input('origen') !== 'arasaac'), 'integer', 'min:1', Rule::unique('pictogramas', 'arasaac_id')],
        ], [
            'palabra.required' => 'Escribe la palabra del pictograma.',
            'alt_text.required' => 'Describe el dibujo para quien no lo ve (texto alternativo).',
            'imagen.regex' => 'La dirección de la imagen no está permitida.',
            'arasaac_id.unique' => 'Ese pictograma de ARASAAC ya está en el catálogo.',
        ]);

        $pictograma = DB::transaction(function () use ($datos, $request) {
            $pictograma = Pictograma::create([
                'palabra' => $datos['palabra'],
                'categoria_id' => CategoriaPictograma::where('clave', $datos['categoria'])->value('id'),
                'origen' => $datos['origen'],
                'arasaac_id' => $datos['arasaac_id'] ?? null,
                'imagen_path' => $datos['imagen'],
                'alt_text' => $datos['alt_text'],
                'subido_por' => $request->user()->getKey(),
            ]);
            DB::table('audit_logs')->insert([
                'id' => (string) Str::ulid(),
                'usuario_id' => $request->user()->getKey(),
                'accion' => 'pictograma.crear',
                'ip' => $request->ip(),
                'detalle' => json_encode(['pictograma_id' => $pictograma->id, 'origen' => $datos['origen']]),
            ]);

            return $pictograma->load('categoria:id,clave');
        });

        return response()->json($this->presentar($pictograma), 201);
    }

    /** @return array<string, mixed> */
    private function presentar(Pictograma $p): array
    {
        return [
            'ref' => $p->clave_app ?? $p->id,
            'palabra' => $p->palabra,
            'categoria' => $p->categoria->clave,
            'imagen' => $p->imagen_path,
            'alt_text' => $p->alt_text,
            'audio' => $p->audio_path,
            'origen' => $p->origen,
        ];
    }
}
