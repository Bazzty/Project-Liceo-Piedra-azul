<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Cuento;
use App\Models\Estudiante;
use App\Models\Ingreso;
use App\Models\Pictograma;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Lo que la app del niño envía al servidor (lecturas, juegos, calma, tablero y progreso) y lo que lee de vuelta
 * (progreso y tareas). Todo cuelga del ingreso del token. El envío es idempotente: la cola sin conexión puede
 * reintentar el mismo lote sin duplicar nada.
 */
class AlumnoActividadController extends Controller
{
    public const MAX_ITEMS = 200;

    private const TOLERANCIA_RELOJ_MIN = 5;

    private const CLAVES = ['progresos', 'lecturas', 'juegos', 'calma', 'tablero'];

    /** Nombre en singular de cada clave, como aparece en `rechazados[].tipo`. */
    private const TIPOS = ['progresos' => 'progreso', 'lecturas' => 'lectura', 'juegos' => 'juego', 'calma' => 'calma', 'tablero' => 'tablero'];

    public function registrar(Request $request): JsonResponse
    {
        /** @var Estudiante $alumno */
        $alumno = $request->user();
        $this->limitarTamano($request);

        $request->validate(array_fill_keys(self::CLAVES, ['sometimes', 'nullable', 'array']));

        // Cada ítem se valida por separado: uno mal formado se rechaza (y se informa) sin tumbar el resto del lote.
        $invalidos = [];
        $datos = [];
        foreach (self::CLAVES as $clave) {
            foreach ((array) $request->input($clave, []) as $item) {
                $valido = is_array($item) ? $this->validarItem($clave, $item) : null;
                if ($valido === null) {
                    $invalidos[] = ['tipo' => self::TIPOS[$clave], ...$this->referencia($item), 'motivo' => 'datos no válidos'];

                    continue;
                }
                $datos[$clave][] = $valido;
            }
        }

        return DB::transaction(function () use ($request, $alumno, $datos, $invalidos) {
            $rechazados = $invalidos;
            $aceptados = 0;
            $limite = now()->addMinutes(self::TOLERANCIA_RELOJ_MIN);
            $ingresosValidos = $this->ingresosDelAlumno($request, $alumno, $datos);
            $ingresoDelToken = AlumnoAccesoController::ingresoDelToken($request);
            $cuentos = $this->resolverCuentos($datos);
            $pictogramas = $this->resolverPictogramas($datos);

            // Devuelve el ingreso del ítem, o null si se rechazó (y lo anota).
            $ingresoDe = function (array $item, string $tipo, array $ref) use ($ingresosValidos, $ingresoDelToken, $limite, &$rechazados): ?string {
                $ingreso = $item['ingreso_id'] ?? $ingresoDelToken;
                if ($ingreso === null || ! isset($ingresosValidos[$ingreso])) {
                    $rechazados[] = ['tipo' => $tipo, ...$ref, 'motivo' => 'ingreso no válido'];

                    return null;
                }
                if (Carbon::parse($item['ocurrido_at'])->greaterThan($limite)) {
                    $rechazados[] = ['tipo' => $tipo, ...$ref, 'motivo' => 'fecha en el futuro'];

                    return null;
                }

                return $ingreso;
            };

            // ---- Progresos: una fila por (niño, cuento); completado nunca vuelve a falso.
            $porCuento = [];
            foreach ($datos['progresos'] ?? [] as $p) {
                $cuentoId = $cuentos[$p['cuento']] ?? null;
                if (! $cuentoId) {
                    $rechazados[] = ['tipo' => 'progreso', 'cuento' => $p['cuento'], 'motivo' => 'cuento desconocido'];

                    continue;
                }
                $fecha = Carbon::parse($p['ultimo_acceso_at']);
                if ($fecha->greaterThan($limite)) {
                    $rechazados[] = ['tipo' => 'progreso', 'cuento' => $p['cuento'], 'motivo' => 'fecha en el futuro'];

                    continue;
                }
                $aceptados++;
                $actual = $porCuento[$cuentoId] ?? ['completado' => false, 'pagina' => null, 'fecha' => null];
                $actual['completado'] = $actual['completado'] || filter_var($p['completado'], FILTER_VALIDATE_BOOLEAN);
                if ($actual['fecha'] === null || $fecha->greaterThanOrEqualTo($actual['fecha'])) {
                    $actual['fecha'] = $fecha;
                    $actual['pagina'] = $p['pagina_actual'] ?? $actual['pagina'];
                }
                $porCuento[$cuentoId] = $actual;
            }
            foreach ($porCuento as $cuentoId => $p) {
                DB::statement(<<<'SQL'
                    INSERT INTO progresos (id, estudiante_id, cuento_id, pagina_actual, completado, ultimo_acceso_at, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, now(), now())
                    ON CONFLICT (estudiante_id, cuento_id) DO UPDATE SET
                        completado = progresos.completado OR EXCLUDED.completado,
                        pagina_actual = CASE WHEN EXCLUDED.ultimo_acceso_at >= progresos.ultimo_acceso_at
                            THEN COALESCE(EXCLUDED.pagina_actual, progresos.pagina_actual) ELSE progresos.pagina_actual END,
                        ultimo_acceso_at = GREATEST(progresos.ultimo_acceso_at, EXCLUDED.ultimo_acceso_at),
                        updated_at = now()
                    SQL, [(string) Str::ulid(), $alumno->id, $cuentoId, $p['pagina'], $p['completado'], $p['fecha']->toIso8601String()]);
            }

            // ---- Lecturas
            $existentes = $this->existentes('lecturas', array_column($datos['lecturas'] ?? [], 'id'));
            foreach ($datos['lecturas'] ?? [] as $l) {
                $ref = ['id' => $l['id']];
                if (! $this->esDelAlumno($existentes, $l['id'], $alumno, 'lectura', $rechazados, $aceptados)) {
                    continue;
                }
                $cuentoId = $cuentos[$l['cuento']] ?? null;
                if (! $cuentoId) {
                    $rechazados[] = ['tipo' => 'lectura', ...$ref, 'motivo' => 'cuento desconocido'];

                    continue;
                }
                if (! ($ingreso = $ingresoDe($l, 'lectura', $ref))) {
                    continue;
                }
                DB::table('lecturas')->insertOrIgnore([
                    'id' => $l['id'], 'ingreso_id' => $ingreso, 'cuento_id' => $cuentoId,
                    'pagina_hasta' => $l['pagina_hasta'], 'palabras_escuchadas' => $l['palabras_escuchadas'],
                    'ocurrido_at' => Carbon::parse($l['ocurrido_at'])->toIso8601String(),
                ]);
                $existentes[$l['id']] = $alumno->id;
                $aceptados++;
            }

            // ---- Juegos (con sus palabras difíciles)
            $existentes = $this->existentes('sesiones_juego', array_column($datos['juegos'] ?? [], 'id'));
            foreach ($datos['juegos'] ?? [] as $j) {
                $ref = ['id' => $j['id']];
                if (! $this->esDelAlumno($existentes, $j['id'], $alumno, 'juego', $rechazados, $aceptados)) {
                    continue;
                }
                $cuentoId = $cuentos[$j['cuento']] ?? null;
                if (! $cuentoId) {
                    $rechazados[] = ['tipo' => 'juego', ...$ref, 'motivo' => 'cuento desconocido'];

                    continue;
                }
                if (! ($ingreso = $ingresoDe($j, 'juego', $ref))) {
                    continue;
                }
                $nuevo = DB::table('sesiones_juego')->insertOrIgnore([
                    'id' => $j['id'], 'ingreso_id' => $ingreso, 'cuento_id' => $cuentoId,
                    'aciertos' => $j['aciertos'], 'total' => $j['total'],
                    'descanso' => filter_var($j['descanso'], FILTER_VALIDATE_BOOLEAN),
                    'ocurrido_at' => Carbon::parse($j['ocurrido_at'])->toIso8601String(),
                ]);
                if ($nuevo) {
                    $palabras = collect($j['dificiles'] ?? [])->map(fn ($w) => trim((string) $w))->filter()->unique()->values();
                    if ($palabras->isNotEmpty()) {
                        DB::table('juego_palabras_dificiles')->insert($palabras->map(fn ($w) => ['sesion_juego_id' => $j['id'], 'palabra' => $w])->all());
                    }
                }
                $existentes[$j['id']] = $alumno->id;
                $aceptados++;
            }

            // ---- Calma (con sus actividades)
            $existentes = $this->existentes('momentos_calma', array_column($datos['calma'] ?? [], 'id'));
            foreach ($datos['calma'] ?? [] as $c) {
                $ref = ['id' => $c['id']];
                if (! $this->esDelAlumno($existentes, $c['id'], $alumno, 'calma', $rechazados, $aceptados)) {
                    continue;
                }
                if (! ($ingreso = $ingresoDe($c, 'calma', $ref))) {
                    continue;
                }
                $nuevo = DB::table('momentos_calma')->insertOrIgnore([
                    'id' => $c['id'], 'ingreso_id' => $ingreso, 'animo' => $c['animo'] ?? null, 'emocion' => $c['emocion'] ?? null, 'origen' => $c['origen'] ?? null, 'segundos' => $c['segundos'],
                    'ocurrido_at' => Carbon::parse($c['ocurrido_at'])->toIso8601String(),
                ]);
                if ($nuevo) {
                    $acts = collect($c['actividades'] ?? [])->unique()->values();
                    if ($acts->isNotEmpty()) {
                        DB::table('calma_actividades')->insert($acts->map(fn ($a) => ['momento_calma_id' => $c['id'], 'actividad' => $a])->all());
                    }
                }
                $existentes[$c['id']] = $alumno->id;
                $aceptados++;
            }

            // ---- Tablero (la frase en orden)
            $existentes = $this->existentes('usos_tablero', array_column($datos['tablero'] ?? [], 'id'));
            foreach ($datos['tablero'] ?? [] as $t) {
                $ref = ['id' => $t['id']];
                if (! $this->esDelAlumno($existentes, $t['id'], $alumno, 'tablero', $rechazados, $aceptados)) {
                    continue;
                }
                $ids = array_map(fn ($r) => $pictogramas[$r] ?? null, $t['pictogramas']);
                if (in_array(null, $ids, true)) {
                    $rechazados[] = ['tipo' => 'tablero', ...$ref, 'motivo' => 'pictograma desconocido'];

                    continue;
                }
                if (! ($ingreso = $ingresoDe($t, 'tablero', $ref))) {
                    continue;
                }
                $nuevo = DB::table('usos_tablero')->insertOrIgnore([
                    'id' => $t['id'], 'ingreso_id' => $ingreso, 'ocurrido_at' => Carbon::parse($t['ocurrido_at'])->toIso8601String(),
                ]);
                if ($nuevo) {
                    DB::table('uso_tablero_pictogramas')->insert(array_map(
                        fn ($pid, $i) => ['uso_tablero_id' => $t['id'], 'orden' => $i + 1, 'pictograma_id' => $pid],
                        $ids,
                        array_keys($ids),
                    ));
                }
                $existentes[$t['id']] = $alumno->id;
                $aceptados++;
            }

            return response()->json(['aceptados' => $aceptados, 'rechazados' => $rechazados]);
        });
    }

    /** Progreso del niño en cada cuento que ya abrió. */
    public function progresos(Request $request): JsonResponse
    {
        $filas = DB::table('progresos as p')
            ->join('cuentos as c', 'c.id', '=', 'p.cuento_id')
            ->where('p.estudiante_id', $request->user()->getKey())
            ->orderBy('p.ultimo_acceso_at')
            ->get(['c.id as cuento_id', 'c.clave_app', 'p.completado', 'p.pagina_actual', 'p.ultimo_acceso_at']);

        return response()->json($filas->map(fn ($f) => [
            'cuento' => $f->clave_app ?? $f->cuento_id,
            'completado' => (bool) $f->completado,
            'pagina_actual' => $f->pagina_actual,
            'ultimo_acceso_at' => Carbon::parse($f->ultimo_acceso_at)->toIso8601String(),
        ])->all());
    }

    /** Tareas de su curso (para todos o que lo incluyen), sin las vencidas hace más de 7 días. */
    public function tareas(Request $request): JsonResponse
    {
        /** @var Estudiante $alumno */
        $alumno = $request->user();
        $hoy = now(TareaController::ZONA)->startOfDay();

        $filas = DB::table('tareas as t')
            ->join('cuentos as c', 'c.id', '=', 't.cuento_id')
            ->where('t.curso_id', $alumno->curso_id)
            ->where(fn ($q) => $q->where('t.para_todo_el_curso', true)
                ->orWhereExists(fn ($s) => $s->selectRaw('1')->from('tarea_estudiante as te')
                    ->whereColumn('te.tarea_id', 't.id')->where('te.estudiante_id', $alumno->id)))
            ->where(fn ($q) => $q->whereNull('t.limite')->orWhere('t.limite', '>=', $hoy->copy()->subDays(7)->toDateString()))
            ->orderBy('t.created_at')
            ->select(['t.id', 'c.id as cuento_id', 'c.clave_app', 'c.titulo', 't.limite', 't.nota'])
            ->selectRaw('EXISTS (SELECT 1 FROM progresos p WHERE p.estudiante_id = ? AND p.cuento_id = t.cuento_id AND p.completado) AS hecha', [$alumno->id])
            ->get();

        return response()->json($filas->map(fn ($f) => [
            'id' => $f->id,
            'cuento' => $f->clave_app ?? $f->cuento_id,
            'titulo' => $f->titulo,
            'limite' => $f->limite,
            'nota' => $f->nota,
            'hecha' => (bool) $f->hecha,
        ])->all());
    }

    /**
     * Valida un ítem suelto del lote. Devuelve sus datos limpios, o null si no son válidos.
     *
     * @param  array<mixed>  $item
     * @return array<string, mixed>|null
     */
    private function validarItem(string $clave, array $item): ?array
    {
        $reglas = match ($clave) {
            'progresos' => [
                'cuento' => ['required', 'string', 'max:100'],
                'pagina_actual' => ['nullable', 'integer', 'min:1', 'max:32000'],
                'completado' => ['required', 'boolean'],
                'ultimo_acceso_at' => ['required', 'date'],
            ],
            'lecturas' => [
                'id' => ['required', 'ulid'],
                'ingreso_id' => ['nullable', 'ulid'],
                'cuento' => ['required', 'string', 'max:100'],
                'pagina_hasta' => ['required', 'integer', 'min:1', 'max:32000'],
                'palabras_escuchadas' => ['required', 'integer', 'min:0', 'max:1000000'],
                'ocurrido_at' => ['required', 'date'],
            ],
            'juegos' => [
                'id' => ['required', 'ulid'],
                'ingreso_id' => ['nullable', 'ulid'],
                'cuento' => ['required', 'string', 'max:100'],
                'aciertos' => ['required', 'integer', 'min:0', 'max:32000', 'lte:total'],
                'total' => ['required', 'integer', 'min:1', 'max:32000'],
                'descanso' => ['required', 'boolean'],
                'dificiles' => ['nullable', 'array', 'max:20'],
                'dificiles.*' => ['nullable', 'string', 'max:60'],
                'ocurrido_at' => ['required', 'date'],
            ],
            'calma' => [
                'id' => ['required', 'ulid'],
                'ingreso_id' => ['nullable', 'ulid'],
                'animo' => ['nullable', 'in:peor,igual,mejor'],
                'segundos' => ['required', 'integer', 'min:0', 'max:3600'],
                'emocion' => ['nullable', 'in:enojado,triste,asustado,cansado,nervioso,bien'],
                'origen' => ['nullable', 'string', 'max:40'],
                'actividades' => ['nullable', 'array', 'max:8'],
                'actividades.*' => ['in:respirar,burbujas,luciernagas,dibujar,sonidos,respirar-flor,respirar-globo,respirar-cuadrada'],
                'ocurrido_at' => ['required', 'date'],
            ],
            default => [
                'id' => ['required', 'ulid'],
                'ingreso_id' => ['nullable', 'ulid'],
                'pictogramas' => ['required', 'array', 'min:1', 'max:30'],
                'pictogramas.*' => ['string', 'max:100'],
                'ocurrido_at' => ['required', 'date'],
            ],
        };

        $validador = Validator::make($item, $reglas);

        return $validador->fails() ? null : $validador->validated();
    }

    /**
     * Cómo identifica el cliente un ítem rechazado: por `id` (ULID) o, en el progreso, por `cuento`.
     *
     * @return array<string, string>
     */
    private function referencia(mixed $item): array
    {
        if (is_array($item) && isset($item['id']) && is_string($item['id']) && mb_strlen($item['id']) <= 40) {
            return ['id' => $item['id']];
        }
        if (is_array($item) && isset($item['cuento']) && is_string($item['cuento']) && mb_strlen($item['cuento']) <= 100) {
            return ['cuento' => $item['cuento']];
        }

        return [];
    }

    private function limitarTamano(Request $request): void
    {
        $total = 0;
        foreach (self::CLAVES as $clave) {
            $valor = $request->input($clave);
            $total += is_array($valor) ? count($valor) : 0;
        }
        if ($total > self::MAX_ITEMS) {
            throw ValidationException::withMessages(['registros' => 'Son demasiados registros en un solo envío (máximo '.self::MAX_ITEMS.').']);
        }
    }

    /**
     * Ingresos que se pueden usar: los del propio niño entre el del token y los que piden los ítems.
     *
     * @param  array<string, mixed>  $datos
     * @return array<string, true>
     */
    private function ingresosDelAlumno(Request $request, Estudiante $alumno, array $datos): array
    {
        $ids = [];
        foreach (['lecturas', 'juegos', 'calma', 'tablero'] as $clave) {
            foreach ($datos[$clave] ?? [] as $item) {
                if (! empty($item['ingreso_id'])) {
                    $ids[] = $item['ingreso_id'];
                }
            }
        }
        if ($token = AlumnoAccesoController::ingresoDelToken($request)) {
            $ids[] = $token;
        }
        if (! $ids) {
            return [];
        }

        $validos = [];
        foreach (Ingreso::where('estudiante_id', $alumno->id)->whereIn('id', array_unique($ids))->pluck('id') as $id) {
            $validos[(string) $id] = true;
        }

        return $validos;
    }

    /**
     * Ids que ya existen en la tabla, con el niño dueño de cada uno.
     *
     * @param  list<string>  $ids
     * @return array<string, string>
     */
    private function existentes(string $tabla, array $ids): array
    {
        if (! $ids) {
            return [];
        }

        return DB::table("$tabla as x")->join('ingresos as i', 'i.id', '=', 'x.ingreso_id')
            ->whereIn('x.id', array_unique($ids))->pluck('i.estudiante_id', 'x.id')->all();
    }

    /**
     * Si el id ya existe y es del niño, el ítem es un reintento: cuenta como aceptado y se omite (devuelve false).
     * Si es de otro niño se rechaza. Si no existe devuelve true y el ítem sigue su camino.
     *
     * @param  array<string, string>  $existentes
     * @param  list<array<string, mixed>>  $rechazados
     */
    private function esDelAlumno(array $existentes, string $id, Estudiante $alumno, string $tipo, array &$rechazados, int &$aceptados): bool
    {
        if (! isset($existentes[$id])) {
            return true;
        }
        if ($existentes[$id] === $alumno->id) {
            $aceptados++;
        } else {
            $rechazados[] = ['tipo' => $tipo, 'id' => $id, 'motivo' => 'identificador ya usado'];
        }

        return false;
    }

    /**
     * Referencias de cuento (clave_app o ULID) -> id.
     *
     * @param  array<string, mixed>  $datos
     * @return array<string, string>
     */
    private function resolverCuentos(array $datos): array
    {
        $refs = [];
        foreach (['progresos', 'lecturas', 'juegos'] as $clave) {
            foreach ($datos[$clave] ?? [] as $item) {
                $refs[] = $item['cuento'];
            }
        }

        return $this->mapaDeRefs(Cuento::query(), array_values(array_unique($refs)));
    }

    /**
     * @param  array<string, mixed>  $datos
     * @return array<string, string>
     */
    private function resolverPictogramas(array $datos): array
    {
        $refs = [];
        foreach ($datos['tablero'] ?? [] as $item) {
            array_push($refs, ...$item['pictogramas']);
        }

        return $this->mapaDeRefs(Pictograma::query(), array_values(array_unique($refs)));
    }

    /**
     * @template TModel of Cuento|Pictograma
     *
     * @param  Builder<TModel>  $consulta
     * @param  list<string>  $refs
     * @return array<string, string>
     */
    private function mapaDeRefs(Builder $consulta, array $refs): array
    {
        if (! $refs) {
            return [];
        }
        $ulids = array_values(array_filter($refs, fn ($r) => Str::isUlid($r)));
        $filas = $consulta->where(fn ($q) => $q->whereIn('clave_app', $refs)->orWhereIn('id', $ulids))->get(['id', 'clave_app']);

        $mapa = [];
        foreach ($filas as $f) {
            if (in_array($f->id, $refs, true)) {
                $mapa[$f->id] = $f->id;
            }
            if ($f->clave_app !== null && in_array($f->clave_app, $refs, true)) {
                $mapa[$f->clave_app] = $f->id;
            }
        }

        return $mapa;
    }
}
