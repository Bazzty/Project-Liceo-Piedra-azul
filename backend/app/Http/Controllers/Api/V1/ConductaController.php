<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Curso;
use App\Models\Estudiante;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Herramientas de la docente para acompañar a un niño: pausar la tienda o los juegos (sin quitar lo ganado),
 * registro de conducta (privado, solo personal) y reconocimientos (monedas extra por buena conducta).
 * Al registro de conducta no accede ninguna ruta del alumno.
 */
class ConductaController extends Controller
{
    public const MAX_LISTA = 200;

    /** Monedas extra que un niño puede recibir en un día (hora de Santiago). */
    public const TOPE_DIARIO = 10;

    /** Minutos desde que se da un reconocimiento durante los que se puede deshacer. */
    public const MINUTOS_PARA_DESHACER = 10;

    // ---- Pausas -----------------------------------------------------------------------------------------

    public function pausas(Request $request, string $estudiante): JsonResponse
    {
        $alumno = $this->estudianteVisible($request, $estudiante);
        $reglas = ['sometimes', 'nullable', 'integer', 'min:5', 'max:1440'];
        $datos = $request->validate(['tienda' => $reglas, 'juegos' => $reglas], [
            'tienda.integer' => 'Los minutos de la tienda deben ser un número entero.',
            'tienda.min' => 'La pausa de la tienda debe ser de al menos 5 minutos.',
            'tienda.max' => 'La pausa de la tienda puede durar hasta 1440 minutos (un día).',
            'juegos.integer' => 'Los minutos de los juegos deben ser un número entero.',
            'juegos.min' => 'La pausa de los juegos debe ser de al menos 5 minutos.',
            'juegos.max' => 'La pausa de los juegos puede durar hasta 1440 minutos (un día).',
        ]);

        $campos = array_values(array_intersect(['tienda', 'juegos'], array_keys($datos)));
        if (! $campos) {
            throw ValidationException::withMessages(['tienda' => 'Indica la pausa de la tienda o la de los juegos.']);
        }

        $cambios = [];
        foreach ($campos as $campo) {
            $cambios[$campo === 'tienda' ? 'tienda_pausada_hasta' : 'juegos_pausados_hasta'] = $datos[$campo] === null ? null : now()->addMinutes((int) $datos[$campo]);
        }

        DB::transaction(function () use ($alumno, $cambios, $campos, $request) {
            $alumno->forceFill($cambios)->save();
            $this->registrar($request, 'estudiante.pausa', $alumno->id, ['campos' => $campos]);
        });

        return response()->json($alumno->pausas());
    }

    // ---- Registro de conducta ---------------------------------------------------------------------------

    public function conductaIndex(Request $request, string $estudiante): JsonResponse
    {
        $alumno = $this->estudianteVisible($request, $estudiante);
        $filas = DB::table('registros_conducta as r')
            ->leftJoin('usuarios as u', 'u.id', '=', 'r.autor_id')
            ->where('r.estudiante_id', $alumno->id)
            ->orderByDesc('r.ocurrido_at')->orderByDesc('r.id')
            ->limit(self::MAX_LISTA)
            ->get(['r.id', 'r.ocurrido_at', 'r.que_paso', 'r.que_ayudo', 'r.autor_id', 'u.nombre as autor_nombre']);

        return response()->json($filas->map(fn ($f) => $this->presentarConducta($f, $request))->all());
    }

    public function conductaStore(Request $request, string $estudiante): JsonResponse
    {
        $alumno = $this->estudianteVisible($request, $estudiante);
        $this->recortar($request, ['que_paso', 'que_ayudo']);
        $datos = $request->validate([
            'ocurrido_at' => ['required', 'date'],
            'que_paso' => ['required', 'string', 'min:3', 'max:1000'],
            'que_ayudo' => ['nullable', 'string', 'max:1000'],
        ], [
            'ocurrido_at.required' => 'Indica cuándo ocurrió.',
            'ocurrido_at.date' => 'La fecha no es válida.',
            'que_paso.required' => 'Cuenta qué pasó.',
            'que_paso.min' => 'Cuenta qué pasó con al menos 3 caracteres.',
            'que_paso.max' => 'Lo que pasó puede tener hasta 1000 caracteres.',
            'que_ayudo.max' => 'Lo que ayudó puede tener hasta 1000 caracteres.',
        ]);

        $ocurrido = Carbon::parse($datos['ocurrido_at']);
        if ($ocurrido->gt(now()->addMinutes(5))) {
            throw ValidationException::withMessages(['ocurrido_at' => 'La fecha no puede ser futura.']);
        }
        if ($ocurrido->lt(now()->subDays(366))) {
            throw ValidationException::withMessages(['ocurrido_at' => 'La fecha no puede ser de hace más de un año.']);
        }
        $queAyudo = isset($datos['que_ayudo']) ? trim($datos['que_ayudo']) : '';

        $id = (string) Str::ulid();
        DB::transaction(function () use ($id, $alumno, $ocurrido, $datos, $queAyudo, $request) {
            DB::table('registros_conducta')->insert([
                'id' => $id,
                'estudiante_id' => $alumno->id,
                'autor_id' => $request->user()->getKey(),
                'ocurrido_at' => $this->marca($ocurrido),
                'que_paso' => trim($datos['que_paso']),
                'que_ayudo' => $queAyudo === '' ? null : $queAyudo,
                'created_at' => $this->marca(now()),
            ]);
            // El texto del registro no se copia a la auditoría: solo el id.
            $this->registrar($request, 'conducta.crear', $alumno->id, ['registro_id' => $id]);
        });

        $fila = DB::table('registros_conducta as r')
            ->leftJoin('usuarios as u', 'u.id', '=', 'r.autor_id')
            ->where('r.id', $id)
            ->first(['r.id', 'r.ocurrido_at', 'r.que_paso', 'r.que_ayudo', 'r.autor_id', 'u.nombre as autor_nombre']);

        return response()->json($this->presentarConducta($fila, $request), 201);
    }

    public function conductaDestroy(Request $request, string $registro): JsonResponse
    {
        $fila = DB::table('registros_conducta')
            ->whereIn('estudiante_id', $this->idsVisibles($request))
            ->where('id', $registro)
            ->first(['id', 'estudiante_id', 'autor_id']);
        abort_if($fila === null, 404);
        $this->exigirAutorOAdmin($request, $fila->autor_id);

        DB::transaction(function () use ($fila, $request) {
            DB::table('registros_conducta')->where('id', $fila->id)->delete();
            $this->registrar($request, 'conducta.borrar', $fila->estudiante_id, ['registro_id' => $fila->id]);
        });

        return response()->json(status: 204);
    }

    // ---- Reconocimientos --------------------------------------------------------------------------------

    public function reconocimientosIndex(Request $request, string $estudiante): JsonResponse
    {
        $alumno = $this->estudianteVisible($request, $estudiante);
        $filas = DB::table('reconocimientos as r')
            ->leftJoin('usuarios as u', 'u.id', '=', 'r.autor_id')
            ->where('r.estudiante_id', $alumno->id)
            ->orderByDesc('r.created_at')->orderByDesc('r.id')
            ->limit(self::MAX_LISTA)
            ->get(['r.id', 'r.monedas', 'r.motivo', 'r.created_at', 'r.autor_id', 'u.nombre as autor_nombre']);

        return response()->json($filas->map(fn ($f) => $this->presentarReconocimiento($f, $request))->all());
    }

    public function reconocimientosStore(Request $request, string $estudiante): JsonResponse
    {
        $alumno = $this->estudianteVisible($request, $estudiante);
        $this->recortar($request, ['motivo']);
        $datos = $request->validate([
            'monedas' => ['required', 'integer', 'between:1,5'],
            'motivo' => ['nullable', 'string', 'max:120'],
        ], [
            'monedas.required' => 'Elige cuántas monedas.',
            'monedas.integer' => 'Las monedas deben ser un número entero.',
            'monedas.between' => 'Puedes dar de 1 a 5 monedas por vez.',
            'motivo.max' => 'El motivo puede tener hasta 120 caracteres.',
        ]);
        $monedas = (int) $datos['monedas'];
        $motivo = isset($datos['motivo']) ? trim($datos['motivo']) : '';

        $id = (string) Str::ulid();
        DB::transaction(function () use ($id, $alumno, $monedas, $motivo, $request) {
            // La fila del estudiante se bloquea: dos pedidos simultáneos hacen cola y no pasan el tope.
            $bloqueado = Estudiante::whereKey($alumno->id)->lockForUpdate()->firstOrFail();
            if (! $bloqueado->activo) {
                throw ValidationException::withMessages(['estudiante' => 'Este estudiante no está activo.']);
            }

            $inicio = now(TareaController::ZONA)->startOfDay();
            $fin = $inicio->copy()->addDay()->startOfDay();
            $hoy = (int) DB::table('reconocimientos')
                ->where('estudiante_id', $alumno->id)
                ->whereRaw('created_at >= ?::timestamptz', [$inicio->toIso8601String()])
                ->whereRaw('created_at < ?::timestamptz', [$fin->toIso8601String()])
                ->sum('monedas');
            if ($hoy + $monedas > self::TOPE_DIARIO) {
                throw ValidationException::withMessages(['monedas' => 'Hoy ya recibió el máximo de monedas extra ('.self::TOPE_DIARIO.').']);
            }

            DB::table('reconocimientos')->insert([
                'id' => $id,
                'estudiante_id' => $alumno->id,
                'autor_id' => $request->user()->getKey(),
                'monedas' => $monedas,
                'motivo' => $motivo === '' ? null : $motivo,
                'created_at' => $this->marca(now()),
            ]);
            // Monedas y id sí; el motivo es texto libre y no se copia.
            $this->registrar($request, 'reconocimiento.crear', $alumno->id, ['reconocimiento_id' => $id, 'monedas' => $monedas]);
        });

        $fila = DB::table('reconocimientos as r')
            ->leftJoin('usuarios as u', 'u.id', '=', 'r.autor_id')
            ->where('r.id', $id)
            ->first(['r.id', 'r.monedas', 'r.motivo', 'r.created_at', 'r.autor_id', 'u.nombre as autor_nombre']);

        return response()->json($this->presentarReconocimiento($fila, $request), 201);
    }

    public function reconocimientosDestroy(Request $request, string $reconocimiento): JsonResponse
    {
        $fila = DB::table('reconocimientos')
            ->whereIn('estudiante_id', $this->idsVisibles($request))
            ->where('id', $reconocimiento)
            ->first(['id', 'estudiante_id', 'autor_id', 'monedas', 'created_at']);
        abort_if($fila === null, 404);
        $this->exigirAutorOAdmin($request, $fila->autor_id);

        if (Carbon::parse($fila->created_at)->addMinutes(self::MINUTOS_PARA_DESHACER)->isPast()) {
            throw ValidationException::withMessages(['reconocimiento' => 'Solo se puede deshacer en los primeros '.self::MINUTOS_PARA_DESHACER.' minutos.']);
        }

        DB::transaction(function () use ($fila, $request) {
            DB::table('reconocimientos')->where('id', $fila->id)->delete();
            $this->registrar($request, 'reconocimiento.borrar', $fila->estudiante_id, ['reconocimiento_id' => $fila->id, 'monedas' => (int) $fila->monedas]);
        });

        return response()->json(status: 204);
    }

    /** Lo que ve el niño de sus monedas extra: sin motivo ni autor. */
    public function delAlumno(Request $request): JsonResponse
    {
        /** @var Estudiante $alumno */
        $alumno = $request->user();
        $filas = DB::table('reconocimientos')
            ->where('estudiante_id', $alumno->id)
            ->orderByDesc('created_at')->orderByDesc('id')
            ->limit(500)
            ->get(['id', 'monedas', 'created_at']);

        return response()->json($filas->map(fn ($f) => [
            'id' => $f->id,
            'monedas' => (int) $f->monedas,
            'creado' => Carbon::parse($f->created_at)->toIso8601String(),
        ])->all());
    }

    // ---- Apoyos -----------------------------------------------------------------------------------------

    /**
     * El estudiante debe ser de un curso de la docente (el admin ve todos); si no, 404.
     * Un niño anonimizado ya no existe para el personal: no se le escribe ni se le lee nada.
     */
    private function estudianteVisible(Request $request, string $estudiante): Estudiante
    {
        return Estudiante::whereIn('curso_id', Curso::visiblesPara($request->user())->select('id'))->whereNull('anonimizado_at')->findOrFail($estudiante);
    }

    /** @return Builder<Estudiante> */
    private function idsVisibles(Request $request)
    {
        return Estudiante::whereIn('curso_id', Curso::visiblesPara($request->user())->select('id'))->whereNull('anonimizado_at')->select('id');
    }

    private function exigirAutorOAdmin(Request $request, ?string $autorId): void
    {
        $usuario = $request->user();
        abort_unless($usuario->rol === 'admin' || ($autorId !== null && $autorId === (string) $usuario->getKey()), 403);
    }

    /** Quita espacios de los textos antes de validarlos (un texto de solo espacios cuenta como vacío). */
    private function recortar(Request $request, array $campos): void
    {
        foreach ($campos as $campo) {
            $valor = $request->input($campo);
            if (is_string($valor)) {
                $valor = trim($valor);
                $request->merge([$campo => $valor === '' ? null : $valor]);
            }
        }
    }

    /** Fecha para guardar: con zona y microsegundos, sin depender de la zona de la sesión de la base. */
    private function marca(Carbon $fecha): string
    {
        return $fecha->format('Y-m-d H:i:s.uP');
    }

    /** @return array<string, mixed> */
    private function presentarConducta(object $f, Request $request): array
    {
        return [
            'id' => $f->id,
            'ocurrido_at' => Carbon::parse($f->ocurrido_at)->toIso8601String(),
            'que_paso' => $f->que_paso,
            'que_ayudo' => $f->que_ayudo,
            'autor' => $f->autor_nombre,
            'propio' => $f->autor_id !== null && $f->autor_id === (string) $request->user()->getKey(),
        ];
    }

    /** @return array<string, mixed> */
    private function presentarReconocimiento(object $f, Request $request): array
    {
        return [
            'id' => $f->id,
            'monedas' => (int) $f->monedas,
            'motivo' => $f->motivo,
            'creado' => Carbon::parse($f->created_at)->toIso8601String(),
            'autor' => $f->autor_nombre,
            'propio' => $f->autor_id !== null && $f->autor_id === (string) $request->user()->getKey(),
        ];
    }

    /** Deja constancia en audit_logs. Solo ids y nombres de campos: nada del contenido. @param  array<string, mixed>  $detalle */
    private function registrar(Request $request, string $accion, string $estudianteId, array $detalle): void
    {
        DB::table('audit_logs')->insert([
            'id' => (string) Str::ulid(),
            'usuario_id' => $request->user()->getKey(),
            'estudiante_id' => $estudianteId,
            'accion' => $accion,
            'ip' => $request->ip(),
            'detalle' => json_encode($detalle),
        ]);
    }
}
