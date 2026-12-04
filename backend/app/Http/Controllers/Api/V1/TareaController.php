<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Cuento;
use App\Models\Curso;
use App\Models\Estudiante;
use App\Models\Tarea;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Tareas de la docente: un cuento para todo el curso o para algunos niños. El estado de cada niño
 * (hecha, pendiente, atrasada) no se guarda: se calcula con su progreso y el límite.
 */
class TareaController extends Controller
{
    /** Zona en la que se entiende «hoy» para los límites (el servidor trabaja en UTC). */
    public const ZONA = 'America/Santiago';

    public function index(Request $request, string $curso): JsonResponse
    {
        $modelo = Curso::visiblesPara($request->user())->findOrFail($curso);
        $tareas = Tarea::where('curso_id', $modelo->id)->latest('created_at')->latest('id')->get();

        return response()->json($this->presentar($modelo, $tareas));
    }

    public function store(Request $request, string $curso): JsonResponse
    {
        $modelo = Curso::visiblesPara($request->user())->findOrFail($curso);
        $datos = $request->validate([
            'cuento' => ['required', 'string', 'max:100'],
            'para_todo_el_curso' => ['required', 'boolean'],
            'estudiante_ids' => ['nullable', 'array', 'max:200'],
            'estudiante_ids.*' => ['ulid', 'distinct'],
            'limite' => ['nullable', 'date_format:Y-m-d'],
            'nota' => ['nullable', 'string', 'max:300'],
        ], [
            'cuento.required' => 'Elige un cuento.',
            'limite.date_format' => 'La fecha límite no es válida.',
            'nota.max' => 'La nota puede tener hasta 300 caracteres.',
        ]);

        $paraTodos = filter_var($datos['para_todo_el_curso'], FILTER_VALIDATE_BOOLEAN);
        $ids = $paraTodos ? [] : array_values($datos['estudiante_ids'] ?? []);
        if (! $paraTodos) {
            if (! $ids) {
                throw ValidationException::withMessages(['estudiante_ids' => 'Elige al menos un estudiante.']);
            }
            if (Estudiante::where('curso_id', $modelo->id)->whereIn('id', $ids)->count() !== count($ids)) {
                throw ValidationException::withMessages(['estudiante_ids' => 'Hay estudiantes que no son de este curso.']);
            }
        }
        if (! empty($datos['limite']) && $datos['limite'] < now(self::ZONA)->toDateString()) {
            throw ValidationException::withMessages(['limite' => 'La fecha límite no puede ser anterior a hoy.']);
        }
        $cuento = Cuento::resolver($datos['cuento'], soloPublicados: true);
        if (! $cuento) {
            throw ValidationException::withMessages(['cuento' => 'No encontramos ese cuento publicado.']);
        }
        $nota = isset($datos['nota']) ? trim($datos['nota']) : null;

        $tarea = DB::transaction(function () use ($modelo, $cuento, $paraTodos, $ids, $datos, $nota, $request) {
            $tarea = Tarea::create([
                'curso_id' => $modelo->id,
                'cuento_id' => $cuento->id,
                'creada_por' => $request->user()->getKey(),
                'para_todo_el_curso' => $paraTodos,
                'limite' => $datos['limite'] ?? null,
                'nota' => $nota === '' ? null : $nota,
            ]);
            if ($ids) {
                DB::table('tarea_estudiante')->insert(array_map(
                    fn ($id) => ['tarea_id' => $tarea->id, 'estudiante_id' => $id, 'curso_id' => $modelo->id],
                    $ids,
                ));
            }
            $this->registrar($request, 'tarea.crear', ['curso_id' => $modelo->id, 'tarea_id' => $tarea->id, 'cuento_id' => $cuento->id]);

            return $tarea;
        });

        return response()->json($this->presentar($modelo, collect([$tarea]))[0], 201);
    }

    public function destroy(Request $request, string $tarea): JsonResponse
    {
        $modelo = Tarea::whereIn('curso_id', Curso::visiblesPara($request->user())->select('id'))->findOrFail($tarea);

        DB::transaction(function () use ($modelo, $request) {
            $modelo->delete();
            $this->registrar($request, 'tarea.borrar', ['curso_id' => $modelo->curso_id, 'tarea_id' => $modelo->id]);
        });

        return response()->json(status: 204);
    }

    /**
     * Cada tarea con el estado de sus destinatarios. Tres consultas en total, sin importar cuántas tareas haya.
     *
     * @param  Collection<int, Tarea>  $tareas
     * @return list<array<string, mixed>>
     */
    private function presentar(Curso $curso, Collection $tareas): array
    {
        if ($tareas->isEmpty()) {
            return [];
        }
        $hoy = now(self::ZONA)->toDateString();
        $cuentos = DB::table('cuentos')->whereIn('id', $tareas->pluck('cuento_id'))->get(['id', 'clave_app', 'titulo'])->keyBy('id');

        $activos = Estudiante::where('curso_id', $curso->id)->where('activo', true)->pluck('id')->map(fn ($id) => (string) $id)->all();

        $destinatarios = [];
        foreach (DB::table('tarea_estudiante')->whereIn('tarea_id', $tareas->pluck('id'))->get(['tarea_id', 'estudiante_id']) as $fila) {
            $destinatarios[(string) $fila->tarea_id][] = (string) $fila->estudiante_id;
        }

        $hechas = [];
        foreach (DB::table('progresos')->where('completado', true)->whereIn('cuento_id', $tareas->pluck('cuento_id')->unique())->get(['estudiante_id', 'cuento_id']) as $fila) {
            $hechas[(string) $fila->cuento_id][(string) $fila->estudiante_id] = true;
        }

        return $tareas->map(function (Tarea $t) use ($cuentos, $activos, $destinatarios, $hechas, $hoy) {
            $cuento = $cuentos->get($t->cuento_id);
            $ids = $t->para_todo_el_curso ? $activos : ($destinatarios[$t->id] ?? []);
            $limite = $t->limite?->toDateString();
            $estudiantes = array_map(function ($id) use ($t, $hechas, $limite, $hoy) {
                $estado = isset($hechas[$t->cuento_id][$id]) ? 'hecha' : ($limite !== null && $limite < $hoy ? 'atrasada' : 'pendiente');

                return ['id' => $id, 'estado' => $estado];
            }, $ids);

            return [
                'id' => $t->id,
                'curso_id' => $t->curso_id,
                'cuento' => $cuento->clave_app ?? $t->cuento_id,
                'titulo' => $cuento?->titulo,
                'para_todo_el_curso' => (bool) $t->para_todo_el_curso,
                'limite' => $limite,
                'nota' => $t->nota,
                'creada_at' => $t->created_at?->toIso8601String(),
                'estudiantes' => $estudiantes,
            ];
        })->values()->all();
    }

    /** @param  array<string, mixed>  $detalle */
    private function registrar(Request $request, string $accion, array $detalle): void
    {
        DB::table('audit_logs')->insert([
            'id' => (string) Str::ulid(),
            'usuario_id' => $request->user()->getKey(),
            'accion' => $accion,
            'ip' => $request->ip(),
            'detalle' => json_encode($detalle),
        ]);
    }
}
