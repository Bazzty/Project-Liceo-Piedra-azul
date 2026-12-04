<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Curso;
use App\Models\Estudiante;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/** Dibujos de la zona de calma: el niño los guarda y los ve; la docente ve los de su curso. Máximo 60 por niño. */
class DibujoController extends Controller
{
    public const MAX_POR_NINO = 60;

    public const MAX_CARACTERES = 400000;

    public const POR_PAGINA = 12;

    public const MAX_POR_PAGINA = 30;

    public function index(Request $request): JsonResponse
    {
        /** @var Estudiante $alumno */
        $alumno = $request->user();

        return response()->json($this->listar($alumno->id, $request));
    }

    public function store(Request $request): JsonResponse
    {
        /** @var Estudiante $alumno */
        $alumno = $request->user();
        $datos = $request->validate([
            'id' => ['required', 'ulid'],
            'imagen' => ['required', 'string', 'max:'.self::MAX_CARACTERES, 'regex:/^data:image\/(webp|png);base64,/'],
        ]);

        $existente = DB::table('dibujos')->where('id', $datos['id'])->first();
        if ($existente) {
            // Mismo id otra vez: el reintento de la cola. Si es de otro niño, no se revela ni se pisa.
            abort_unless($existente->estudiante_id === $alumno->id, 409, 'Ese identificador ya está en uso.');

            return response()->json($this->presentar($existente), 200);
        }

        DB::transaction(function () use ($alumno, $datos, $request) {
            // Se bloquea la fila del niño: dos subidas a la vez hacen cola y no pasan el cupo.
            Estudiante::whereKey($alumno->id)->lockForUpdate()->first();
            // Con el cupo lleno, el más antiguo deja su lugar.
            $sobran = DB::table('dibujos')->where('estudiante_id', $alumno->id)->count() - (self::MAX_POR_NINO - 1);
            if ($sobran > 0) {
                $viejos = DB::table('dibujos')->where('estudiante_id', $alumno->id)->orderBy('created_at')->orderBy('id')->limit($sobran)->pluck('id');
                DB::table('dibujos')->whereIn('id', $viejos)->delete();
            }
            // insertOrIgnore: un reintento simultáneo con el mismo id no debe dar 500 (el cliente lo trataría como fallo temporal)
            DB::table('dibujos')->insertOrIgnore([
                'id' => $datos['id'], 'estudiante_id' => $alumno->id, 'ingreso_id' => AlumnoAccesoController::ingresoDelToken($request),
                'imagen' => $datos['imagen'], 'created_at' => now(),
            ]);
        });

        return response()->json($this->presentar(DB::table('dibujos')->where('id', $datos['id'])->first()), 201);
    }

    public function destroy(Request $request, string $dibujo): JsonResponse
    {
        /** @var Estudiante $alumno */
        $alumno = $request->user();
        $borrados = DB::table('dibujos')->where('id', $dibujo)->where('estudiante_id', $alumno->id)->delete();
        abort_if($borrados === 0, 404);

        return response()->json(null, 204);
    }

    /** Dibujos de un niño de los cursos de la docente (el admin ve todos). */
    public function delEstudiante(Request $request, string $estudiante): JsonResponse
    {
        // Un niño anonimizado ya no existe para el personal.
        $alumno = Estudiante::whereIn('curso_id', Curso::visiblesPara($request->user())->select('id'))->whereNull('anonimizado_at')->findOrFail($estudiante);

        return response()->json($this->listar($alumno->id, $request));
    }

    /**
     * Una página de dibujos, el más nuevo primero: `limite` (1 a 30, por defecto 12) y `antes` (id del último de la
     * página anterior). Cada imagen pesa hasta 400 KB, así que nunca se mandan todos de una vez.
     *
     * @return list<array{id: string, creado: string|null, imagen: string}>
     */
    private function listar(string $estudianteId, Request $request): array
    {
        $datos = $request->validate([
            'limite' => ['sometimes', 'integer', 'min:1', 'max:'.self::MAX_POR_PAGINA],
            'antes' => ['sometimes', 'ulid'],
        ]);
        $consulta = DB::table('dibujos')->where('estudiante_id', $estudianteId);

        if (isset($datos['antes'])) {
            $ancla = DB::table('dibujos')->where('estudiante_id', $estudianteId)->where('id', $datos['antes'])->first(['id', 'created_at']);
            if ($ancla === null) {
                return []; // el ancla se borró: el cliente vuelve a empezar
            }
            $consulta->where(fn ($q) => $q->where('created_at', '<', $ancla->created_at)
                ->orWhere(fn ($q) => $q->where('created_at', $ancla->created_at)->where('id', '<', $ancla->id)));
        }

        return $consulta->orderByDesc('created_at')->orderByDesc('id')->limit((int) ($datos['limite'] ?? self::POR_PAGINA))->get()
            ->map(fn ($f) => $this->presentar($f))->all();
    }

    /** @return array{id: string, creado: string|null, imagen: string} */
    private function presentar(object $fila): array
    {
        return ['id' => $fila->id, 'creado' => $fila->created_at ? Carbon::parse($fila->created_at)->toIso8601String() : null, 'imagen' => $fila->imagen];
    }
}
