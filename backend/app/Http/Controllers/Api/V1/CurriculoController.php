<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\EjeCurricular;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/** Cobertura curricular: la ve todo el personal; la corrigen el admin y las docentes con permiso de revisión (PIE). */
class CurriculoController extends Controller
{
    /** Claves de los juegos que existen en la app (frontend/src/shared/config/curriculo.ts). */
    private const JUEGOS = ['escucha', 'lee', 'sonido', 'memoria', 'completa', 'ordena'];

    private const NIVELES = ['A', 'B', 'C', 'D', 'E'];

    public function index(): JsonResponse
    {
        return response()->json(EjeCurricular::orderBy('orden')->get()->map(fn (EjeCurricular $e) => $this->presentar($e))->all());
    }

    public function update(Request $request, string $eje): JsonResponse
    {
        $usuario = $request->user();
        if ($usuario->rol !== 'admin' && ! $usuario->revisa_cuentos) {
            return response()->json(['message' => 'Solo la administración y las docentes con permiso de revisión pueden editar la cobertura.'], 403);
        }

        $modelo = EjeCurricular::findOrFail($eje);
        foreach (['eje', 'oa', 'texto'] as $campo) {
            if (is_string($request->input($campo))) {
                $request->merge([$campo => trim($request->input($campo))]);
            }
        }
        $datos = $request->validate([
            'eje' => ['sometimes', 'required', 'string', 'max:80'],
            'oa' => ['sometimes', 'nullable', 'string', 'max:20'],
            'texto' => ['sometimes', 'required', 'string', 'max:600'],
            'verificado' => ['sometimes', 'boolean'],
            'niveles' => ['sometimes', 'array', 'min:1'],
            'niveles.*' => ['string', Rule::in(self::NIVELES), 'distinct'],
            'juegos' => ['sometimes', 'array'],
            'juegos.*' => ['string', Rule::in(self::JUEGOS), 'distinct'],
        ], [
            'eje.required' => 'Escribe el nombre del eje.',
            'eje.max' => 'El nombre del eje no puede pasar de 80 caracteres.',
            'oa.max' => 'El número de OA no puede pasar de 20 caracteres.',
            'texto.required' => 'Escribe el objetivo.',
            'texto.max' => 'El objetivo no puede pasar de 600 caracteres.',
            'niveles.min' => 'Elige al menos un nivel.',
            'niveles.*.in' => 'Uno de los niveles no existe.',
            'juegos.*.in' => 'Uno de los juegos no existe.',
        ]);
        if (array_key_exists('oa', $datos) && $datos['oa'] === '') {
            $datos['oa'] = null;
        }

        $modelo->fill([...$datos, 'editado_por' => $usuario->id]);
        $cambios = array_keys($modelo->getDirty());
        $modelo->save();

        DB::table('audit_logs')->insert([
            'id' => (string) Str::ulid(),
            'usuario_id' => $usuario->getKey(),
            'accion' => 'curriculo.editar',
            'ip' => $request->ip(),
            'detalle' => json_encode(['eje_id' => $modelo->id, 'campos' => array_values(array_diff($cambios, ['editado_por', 'updated_at']))]),
        ]);

        return response()->json($this->presentar($modelo->fresh()));
    }

    /** @return array<string, mixed> */
    private function presentar(EjeCurricular $e): array
    {
        return [
            'id' => $e->id, 'eje' => $e->eje, 'oa' => $e->oa, 'texto' => $e->texto, 'verificado' => $e->verificado,
            'niveles' => $e->niveles, 'juegos' => $e->juegos, 'actualizado' => $e->updated_at?->toIso8601String(),
        ];
    }
}
