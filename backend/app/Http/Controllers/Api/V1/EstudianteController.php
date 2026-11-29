<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Curso;
use App\Models\Estudiante;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Estudiantes del curso. La docente ve y gestiona los de sus cursos; el admin ve todos.
 * Solo datos mínimos (nombre e inicial del apellido). No hay borrado: se desactiva y su historial queda.
 */
class EstudianteController extends Controller
{
    private const TEMAS = ['suave', 'alto-contraste', 'calida', 'monocromatica'];

    public function index(Request $request): JsonResponse
    {
        $filtros = $request->validate([
            'curso_id' => ['sometimes', 'string'],
            'estado' => ['sometimes', 'in:activos,bajas'],
        ]);
        $estudiantes = $this->visibles($request->user())
            ->with('curso:id,unidades_abiertas')
            ->where('activo', ($filtros['estado'] ?? 'activos') === 'activos')
            ->when(isset($filtros['curso_id']), fn (Builder $q) => $q->where('curso_id', $filtros['curso_id']))
            ->orderBy('nombre')
            ->orderBy('inicial_apellido')
            ->get();

        return response()->json($estudiantes->map(fn (Estudiante $e) => $this->presentar($e))->all());
    }

    public function store(Request $request): JsonResponse
    {
        $datos = $this->validar($request, creando: true);
        // Sin curso indicado, va al curso del año de quien lo agrega (se crea si no existe).
        $curso = isset($datos['curso_id']) ? $this->cursoPermitido($request->user(), $datos['curso_id']) : Curso::delAnioPara($request->user());
        unset($datos['curso_id']);

        $estudiante = DB::transaction(function () use ($datos, $curso, $request) {
            $estudiante = Estudiante::create([...$datos, 'curso_id' => $curso->id, 'activo' => true]);
            $this->registrar($request, 'estudiante.crear', $estudiante);

            return $estudiante;
        });

        return response()->json($this->presentar($estudiante->refresh()->load('curso:id,unidades_abiertas')), 201);
    }

    public function update(Request $request, string $estudiante): JsonResponse
    {
        $modelo = $this->visibles($request->user())->findOrFail($estudiante);
        $datos = $this->validar($request, creando: false);
        if (isset($datos['curso_id'])) {
            $datos['curso_id'] = $this->cursoPermitido($request->user(), $datos['curso_id'])->id;
        }

        DB::transaction(function () use ($modelo, $datos, $request) {
            $modelo->update($datos);
            // Un cambio hecho a mano manda: deshacer un cierre de semestre ya no lo toca.
            if (array_key_exists('activo', $datos) || array_key_exists('curso_id', $datos)) {
                DB::table('periodo_bajas')->where('estudiante_id', $modelo->id)->delete();
            }
            $accion = match (true) {
                array_key_exists('activo', $datos) && ! $datos['activo'] => 'estudiante.desactivar',
                array_key_exists('activo', $datos) && $datos['activo'] => 'estudiante.reactivar',
                default => 'estudiante.editar',
            };
            $this->registrar($request, $accion, $modelo);
        });

        return response()->json($this->presentar($modelo->load('curso:id,unidades_abiertas')));
    }

    /** La docente solo alcanza a los estudiantes de sus cursos; el admin, a todos. */
    private function visibles(User $usuario): Builder
    {
        $consulta = Estudiante::query();
        if ($usuario->rol === 'docente') {
            // Cursos asignados (curso_docente), no solo los que creó.
            $consulta->whereIn('curso_id', Curso::visiblesPara($usuario)->select('id'));
        }

        return $consulta;
    }

    /** Un curso que la cuenta puede gestionar; si no, se responde como si no existiera. */
    private function cursoPermitido(User $usuario, string $cursoId): Curso
    {
        $curso = Curso::visiblesPara($usuario)->find($cursoId);
        if (! $curso) {
            throw ValidationException::withMessages(['curso_id' => 'El curso elegido no existe.']);
        }

        return $curso;
    }

    /** @return array<string, mixed> */
    private function validar(Request $request, bool $creando): array
    {
        // Se normaliza antes de validar: nombre sin espacios sobrantes e inicial en mayúscula (lo exige la base).
        $cambios = [];
        if (is_string($request->input('nombre'))) {
            $cambios['nombre'] = trim(preg_replace('/\s+/u', ' ', $request->input('nombre')));
        }
        if (is_string($request->input('inicial_apellido'))) {
            $inicial = trim($request->input('inicial_apellido'));
            $cambios['inicial_apellido'] = $inicial === '' ? null : mb_strtoupper($inicial);
        }
        $request->merge($cambios);

        $requerido = $creando ? 'required' : 'sometimes';

        return $request->validate([
            'nombre' => [$requerido, 'string', 'max:60'],
            'inicial_apellido' => ['sometimes', 'nullable', 'string', 'size:1', 'regex:/^\p{Lu}$/u'],
            'tema_visual' => ['sometimes', 'in:'.implode(',', self::TEMAS)],
            'personaje' => ['sometimes', 'nullable', 'string', 'max:40'],
            'activo' => $creando ? ['prohibited'] : ['sometimes', 'boolean'],
            'curso_id' => ['sometimes', 'string'],
        ], [
            'nombre.required' => 'Escribe el nombre.',
            'nombre.max' => 'El nombre no puede pasar de 60 caracteres.',
            'inicial_apellido.size' => 'Escribe solo la inicial del apellido (una letra).',
            'inicial_apellido.regex' => 'La inicial del apellido debe ser una letra.',
            'tema_visual.in' => 'El color elegido no es válido.',
            'activo.boolean' => 'El valor de activo no es válido.',
        ]);
    }

    /** @return array<string, mixed> */
    private function presentar(Estudiante $e): array
    {
        return [
            'id' => $e->id,
            'curso_id' => $e->curso_id,
            'nombre' => $e->nombre,
            'inicial_apellido' => $e->inicial_apellido,
            'tema_visual' => $e->tema_visual,
            'personaje' => $e->personaje,
            'activo' => $e->activo,
            'unidades_abiertas' => $e->curso?->unidades_abiertas ?? ['u1'],
            'creado' => $e->created_at?->toIso8601String(),
        ];
    }

    /** Deja constancia en audit_logs. Solo ids: el nombre del menor no se copia al registro. */
    private function registrar(Request $request, string $accion, Estudiante $estudiante): void
    {
        DB::table('audit_logs')->insert([
            'id' => (string) Str::ulid(),
            'usuario_id' => $request->user()->getKey(),
            'estudiante_id' => $estudiante->id,
            'accion' => $accion,
            'ip' => $request->ip(),
            'detalle' => json_encode(['curso_id' => $estudiante->curso_id]),
        ]);
    }
}
