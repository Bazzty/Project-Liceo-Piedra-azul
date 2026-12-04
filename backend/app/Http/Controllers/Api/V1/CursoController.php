<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Curso;
use App\Models\Estudiante;
use App\Models\FechaCurso;
use App\Models\Periodo;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Cursos (nombre y año), sus periodos (semestres) y sus fechas importantes.
 * La docente gestiona sus cursos; el admin, todos.
 */
class CursoController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $cursos = Curso::visiblesPara($request->user())
            ->with(['docente:id,nombre', 'docentes:id,nombre'])
            ->withCount(['estudiantes as estudiantes_activos' => fn ($q) => $q->where('activo', true)])
            ->orderByDesc('anio')
            ->orderBy('nombre')
            ->get();

        return response()->json($cursos->map(fn (Curso $c) => $this->presentarCurso($c))->all());
    }

    public function store(Request $request): JsonResponse
    {
        $usuario = $request->user();
        $request->merge(['nombre' => is_string($request->input('nombre')) ? trim($request->input('nombre')) : $request->input('nombre')]);
        $datos = $request->validate([
            'nombre' => ['required', 'string', 'max:60'],
            'anio' => ['required', 'integer', 'between:2020,2100'],
            // Solo el admin puede crear un curso a nombre de otra docente.
            'docente_id' => [$usuario->rol === 'admin' ? 'sometimes' : 'prohibited', Rule::exists('usuarios', 'id')->where('rol', 'docente')->where('activo', true)],
        ], $this->mensajesCurso());
        $datos['docente_id'] ??= $usuario->getKey();

        if (Curso::where('nombre', $datos['nombre'])->where('anio', $datos['anio'])->exists()) {
            throw ValidationException::withMessages(['nombre' => 'Ya existe un curso con ese nombre en ese año.']);
        }

        $curso = DB::transaction(function () use ($datos, $request) {
            $curso = Curso::create($datos);
            $this->registrar($request, 'curso.crear', ['curso_id' => $curso->id]);

            return $curso;
        });

        return response()->json($this->presentarCurso($curso->load('docente:id,nombre')->loadCount(['estudiantes as estudiantes_activos' => fn ($q) => $q->where('activo', true)])), 201);
    }

    public function calendario(Request $request, string $curso): JsonResponse
    {
        $modelo = Curso::visiblesPara($request->user())->findOrFail($curso);

        return response()->json([
            'periodos' => $modelo->periodos()->orderBy('inicio')->get()->map(fn (Periodo $p) => $this->presentarPeriodo($p))->all(),
            'fechas' => $modelo->fechas()->orderBy('fecha')->orderByRaw('hora NULLS FIRST')->get()->map(fn (FechaCurso $f) => $this->presentarFecha($f))->all(),
        ]);
    }

    public function crearPeriodo(Request $request, string $curso): JsonResponse
    {
        $modelo = Curso::visiblesPara($request->user())->findOrFail($curso);
        $datos = $this->validarPeriodo($request, true);

        $periodo = DB::transaction(function () use ($modelo, $datos, $request) {
            $periodo = $modelo->periodos()->create($datos);
            $this->registrar($request, 'periodo.crear', ['curso_id' => $modelo->id, 'periodo_id' => $periodo->id]);

            return $periodo;
        });

        return response()->json($this->presentarPeriodo($periodo), 201);
    }

    /** Abre o cierra las unidades de «Leer» del curso. Siempre queda al menos una abierta. */
    public function cambiarUnidades(Request $request, string $curso): JsonResponse
    {
        $modelo = Curso::visiblesPara($request->user())->findOrFail($curso);
        $datos = $request->validate([
            'unidades' => ['required', 'array', 'min:1', 'max:5'],
            'unidades.*' => ['string', 'in:u1,u2,u3,u4,u5', 'distinct'],
        ], [
            'unidades.required' => 'Deja al menos una unidad abierta.',
            'unidades.min' => 'Deja al menos una unidad abierta.',
            'unidades.*.in' => 'La unidad elegida no existe.',
            'unidades.*.distinct' => 'Hay una unidad repetida.',
        ]);
        $nuevas = collect($datos['unidades'])->unique()->sort()->values()->all();

        DB::transaction(function () use ($modelo, $nuevas, $request) {
            $antes = $modelo->unidades_abiertas ?? ['u1'];
            $modelo->update(['unidades_abiertas' => $nuevas]);
            $this->registrar($request, 'curso.unidades', ['curso_id' => $modelo->id, 'antes' => $antes, 'despues' => $nuevas]);
        });

        return response()->json($this->presentarCurso($modelo->load(['docente:id,nombre', 'docentes:id,nombre'])->loadCount(['estudiantes as estudiantes_activos' => fn ($q) => $q->where('activo', true)])));
    }

    public function editarPeriodo(Request $request, string $periodo): JsonResponse
    {
        $modelo = $this->periodoVisible($request->user(), $periodo);
        if ($modelo->cerrado_en) {
            throw ValidationException::withMessages(['periodo' => 'Este semestre está cerrado: deshaz el cierre para cambiar sus fechas.']);
        }
        $datos = $this->validarPeriodo($request, false, $modelo);
        DB::transaction(function () use ($modelo, $datos, $request) {
            $modelo->update($datos);
            $this->registrar($request, 'periodo.editar', ['curso_id' => $modelo->curso_id, 'periodo_id' => $modelo->id]);
        });

        return response()->json($this->presentarPeriodo($modelo));
    }

    /**
     * Cierra el periodo con la clave de quien lo pide. Solo quedan de baja quienes vienen en `salen`: un estudiante
     * que la lista no mostraba nunca se da de baja por omisión. Nadie se borra y se anota quién salió, para deshacer.
     */
    public function cerrarPeriodo(Request $request, string $periodo): JsonResponse
    {
        $this->periodoVisible($request->user(), $periodo);
        $datos = $request->validate(['salen' => ['present', 'array'], 'salen.*' => ['string']], [
            'salen.present' => 'Indica qué estudiantes dejan el curso.',
        ]);
        $this->confirmarClave($request);

        [$modelo, $bajas] = DB::transaction(function () use ($periodo, $datos, $request) {
            $modelo = Periodo::lockForUpdate()->findOrFail($periodo);
            if ($modelo->cerrado_en) {
                throw ValidationException::withMessages(['periodo' => 'Este semestre ya estaba cerrado. Cierra esta ventana para ver el estado actual.']);
            }
            $bajas = Estudiante::where('curso_id', $modelo->curso_id)
                ->where('activo', true)
                ->whereIn('id', $datos['salen'])
                ->pluck('id');
            Estudiante::whereIn('id', $bajas)->update(['activo' => false, 'updated_at' => now()]);
            DB::table('personal_access_tokens')->where('tokenable_type', (new Estudiante)->getMorphClass())->whereIn('tokenable_id', $bajas)->delete();
            DB::table('periodo_bajas')->insert($bajas->map(fn ($id) => ['periodo_id' => $modelo->id, 'estudiante_id' => $id])->all());
            $modelo->update(['cerrado_en' => now()]);
            $this->registrar($request, 'periodo.cerrar', [
                'curso_id' => $modelo->curso_id,
                'periodo_id' => $modelo->id,
                'bajas' => $bajas->count(),
            ]);

            return [$modelo, $bajas];
        });

        return response()->json(['periodo' => $this->presentarPeriodo($modelo), 'bajas' => $bajas->count()]);
    }

    /** Deshace el último cierre del curso (dentro del plazo): vuelven quienes salieron en ese cierre. */
    public function reabrirPeriodo(Request $request, string $periodo): JsonResponse
    {
        $this->periodoVisible($request->user(), $periodo);
        $this->confirmarClave($request);

        [$modelo, $vuelven] = DB::transaction(function () use ($periodo, $request) {
            $modelo = Periodo::lockForUpdate()->findOrFail($periodo);
            $error = match (true) {
                ! $modelo->cerrado_en => 'Este semestre ya está abierto: no hay cierre que deshacer. Cierra esta ventana para ver el estado actual.',
                ! $modelo->reabribleHasta() => 'Ya pasaron los '.Periodo::DIAS_PARA_DESHACER.' días para deshacer este cierre.',
                Periodo::where('curso_id', $modelo->curso_id)->where('cerrado_en', '>', $modelo->cerrado_en)->exists() => 'Solo se puede deshacer el último cierre del curso.',
                default => null,
            };
            if ($error) {
                throw ValidationException::withMessages(['periodo' => $error]);
            }
            $vuelven = Estudiante::where('curso_id', $modelo->curso_id)
                ->where('activo', false)
                ->whereIn('id', DB::table('periodo_bajas')->where('periodo_id', $modelo->id)->select('estudiante_id'))
                ->pluck('id');
            Estudiante::whereIn('id', $vuelven)->update(['activo' => true, 'updated_at' => now()]);
            DB::table('periodo_bajas')->where('periodo_id', $modelo->id)->delete();
            $modelo->update(['cerrado_en' => null]);
            $this->registrar($request, 'periodo.reabrir', [
                'curso_id' => $modelo->curso_id,
                'periodo_id' => $modelo->id,
                'vuelven' => $vuelven->count(),
            ]);

            return [$modelo, $vuelven];
        });

        return response()->json(['periodo' => $this->presentarPeriodo($modelo), 'vuelven' => $vuelven->count()]);
    }

    public function crearFecha(Request $request, string $curso): JsonResponse
    {
        $modelo = Curso::visiblesPara($request->user())->findOrFail($curso);
        $request->merge(['titulo' => is_string($request->input('titulo')) ? trim($request->input('titulo')) : $request->input('titulo')]);
        $datos = $request->validate([
            'fecha' => ['required', 'date_format:Y-m-d'],
            'hora' => ['nullable', 'date_format:H:i'],
            'titulo' => ['required', 'string', 'max:80'],
        ], [
            'fecha.required' => 'Elige la fecha.',
            'fecha.date_format' => 'La fecha no es válida.',
            'hora.date_format' => 'La hora no es válida.',
            'titulo.required' => 'Escribe qué pasa ese día.',
            'titulo.max' => 'El texto no puede pasar de 80 caracteres.',
        ]);

        $fecha = DB::transaction(function () use ($modelo, $datos, $request) {
            $fecha = $modelo->fechas()->create($datos);
            $this->registrar($request, 'fecha.crear', ['curso_id' => $modelo->id, 'fecha_id' => $fecha->id]);

            return $fecha;
        });

        return response()->json($this->presentarFecha($fecha), 201);
    }

    public function borrarFecha(Request $request, string $fecha): JsonResponse
    {
        $modelo = FechaCurso::whereIn('curso_id', Curso::visiblesPara($request->user())->select('id'))->findOrFail($fecha);
        DB::transaction(function () use ($modelo, $request) {
            $modelo->delete();
            $this->registrar($request, 'fecha.borrar', ['curso_id' => $modelo->curso_id, 'fecha_id' => $modelo->id]);
        });

        return response()->json(null, 204);
    }

    /** Un 422 y no un 401: la sesión es válida, lo que falla es la confirmación. */
    private function confirmarClave(Request $request): void
    {
        $clave = $request->validate(['clave' => ['required', 'string']], ['clave.required' => 'Escribe tu contraseña.'])['clave'];
        if (! Hash::check($clave, $request->user()->getAuthPassword())) {
            throw ValidationException::withMessages(['clave' => 'La contraseña no es correcta.']);
        }
    }

    private function periodoVisible(User $usuario, string $id): Periodo
    {
        return Periodo::whereIn('curso_id', Curso::visiblesPara($usuario)->select('id'))->findOrFail($id);
    }

    /** @return array<string, mixed> */
    private function validarPeriodo(Request $request, bool $creando, ?Periodo $actual = null): array
    {
        $requerido = $creando ? 'required' : 'sometimes';
        $request->merge(['nombre' => is_string($request->input('nombre')) ? trim($request->input('nombre')) : $request->input('nombre')]);
        $datos = $request->validate([
            'nombre' => [$requerido, 'string', 'max:40'],
            'inicio' => [$requerido, 'date_format:Y-m-d'],
            'fin' => [$requerido, 'date_format:Y-m-d'],
        ], [
            'nombre.required' => 'Escribe el nombre del periodo (por ejemplo, «Primer semestre»).',
            'inicio.required' => 'Elige la fecha de inicio.',
            'fin.required' => 'Elige la fecha de término.',
            'inicio.date_format' => 'La fecha de inicio no es válida.',
            'fin.date_format' => 'La fecha de término no es válida.',
        ]);

        $inicio = $datos['inicio'] ?? $actual?->inicio?->format('Y-m-d');
        $fin = $datos['fin'] ?? $actual?->fin?->format('Y-m-d');
        if ($inicio && $fin && $fin <= $inicio) {
            throw ValidationException::withMessages(['fin' => 'La fecha de término debe ser posterior a la de inicio.']);
        }

        return $datos;
    }

    /** @return array<string, string> */
    private function mensajesCurso(): array
    {
        return [
            'nombre.required' => 'Escribe el nombre del curso.',
            'nombre.max' => 'El nombre no puede pasar de 60 caracteres.',
            'anio.required' => 'Indica el año.',
            'anio.integer' => 'El año no es válido.',
            'anio.between' => 'El año no es válido.',
            'docente_id.prohibited' => 'No puedes crear cursos para otra docente.',
            'docente_id.exists' => 'La docente elegida no existe.',
        ];
    }

    /** @return array<string, mixed> */
    private function presentarCurso(Curso $c): array
    {
        return [
            'id' => $c->id,
            'nombre' => $c->nombre,
            'anio' => $c->anio,
            'docente' => $c->docente ? ['id' => $c->docente->id, 'nombre' => $c->docente->nombre] : null,
            'docentes' => $c->relationLoaded('docentes') ? $c->docentes->map(fn ($d) => ['id' => $d->id, 'nombre' => $d->nombre])->values()->all() : [],
            'estudiantes_activos' => (int) ($c->estudiantes_activos ?? 0),
            'unidades_abiertas' => $c->unidades_abiertas ?? ['u1'],
        ];
    }

    /** @return array<string, mixed> */
    private function presentarPeriodo(Periodo $p): array
    {
        return [
            'id' => $p->id,
            'curso_id' => $p->curso_id,
            'nombre' => $p->nombre,
            'inicio' => $p->inicio->format('Y-m-d'),
            'fin' => $p->fin->format('Y-m-d'),
            'cerrado' => $p->cerrado_en !== null,
            'reabrible_hasta' => $p->reabribleHasta()?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    private function presentarFecha(FechaCurso $f): array
    {
        return ['id' => $f->id, 'curso_id' => $f->curso_id, 'fecha' => $f->fecha->format('Y-m-d'), 'hora' => $f->hora ? substr((string) $f->hora, 0, 5) : null, 'titulo' => $f->titulo];
    }

    /** @param array<string, mixed> $detalle */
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
