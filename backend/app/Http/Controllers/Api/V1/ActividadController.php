<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Curso;
use App\Models\Estudiante;
use Carbon\Carbon;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Lo que la docente lee de la actividad de sus niños: ficha de un estudiante y resumen del curso.
 * Solo lectura; los datos los envía la app del niño (AlumnoActividadController).
 */
class ActividadController extends Controller
{
    private const DIAS_FICHA = 90;

    /** Tope de filas por tipo en la ficha, de lo más reciente hacia atrás. */
    private const MAX_FILAS = 500;

    /** Actividad de un estudiante desde una fecha (por defecto hace 90 días). */
    public function estudiante(Request $request, string $estudiante): JsonResponse
    {
        $alumno = Estudiante::whereIn('curso_id', Curso::visiblesPara($request->user())->select('id'))->findOrFail($estudiante);
        $filtros = $request->validate(['desde' => ['sometimes', 'date_format:Y-m-d']]);
        $desde = isset($filtros['desde'])
            ? Carbon::createFromFormat('Y-m-d', $filtros['desde'], TareaController::ZONA)->startOfDay()
            : now()->subDays(self::DIAS_FICHA);

        $iso = fn ($v) => $v === null ? null : Carbon::parse($v)->toIso8601String();
        $cuentoRef = fn ($f) => $f->clave_app ?? $f->cuento_id;

        $progresos = DB::table('progresos as p')->join('cuentos as c', 'c.id', '=', 'p.cuento_id')
            ->where('p.estudiante_id', $alumno->id)->orderByDesc('p.ultimo_acceso_at')
            ->get(['p.cuento_id', 'c.clave_app', 'c.titulo', 'p.completado', 'p.pagina_actual', 'p.ultimo_acceso_at']);

        $ingresos = DB::table('ingresos')->where('estudiante_id', $alumno->id)->where('inicio_at', '>=', $desde)
            ->orderByDesc('inicio_at')->limit(self::MAX_FILAS)->get(['id', 'lugar', 'inicio_at', 'fin_at']);

        $lecturas = $this->delAlumno('lecturas', $alumno, $desde)
            ->join('cuentos as c', 'c.id', '=', 'x.cuento_id')
            ->get(['x.id', 'x.ingreso_id', 'i.lugar', 'x.cuento_id', 'c.clave_app', 'c.titulo', 'x.pagina_hasta', 'x.palabras_escuchadas', 'x.ocurrido_at']);

        $juegos = $this->delAlumno('sesiones_juego', $alumno, $desde)
            ->join('cuentos as c', 'c.id', '=', 'x.cuento_id')
            ->get(['x.id', 'x.ingreso_id', 'i.lugar', 'x.cuento_id', 'c.clave_app', 'c.titulo', 'x.aciertos', 'x.total', 'x.descanso', 'x.ocurrido_at']);
        $dificiles = $this->agrupar('juego_palabras_dificiles', 'sesion_juego_id', 'palabra', $juegos->pluck('id'));

        $calma = $this->delAlumno('momentos_calma', $alumno, $desde)
            ->get(['x.id', 'x.ingreso_id', 'i.lugar', 'x.animo', 'x.emocion', 'x.origen', 'x.segundos', 'x.ocurrido_at']);
        $actividades = $this->agrupar('calma_actividades', 'momento_calma_id', 'actividad', $calma->pluck('id'));

        $tablero = $this->delAlumno('usos_tablero', $alumno, $desde)->get(['x.id', 'x.ingreso_id', 'i.lugar', 'x.ocurrido_at']);
        $palabras = DB::table('uso_tablero_pictogramas as up')->join('pictogramas as pg', 'pg.id', '=', 'up.pictograma_id')
            ->whereIn('up.uso_tablero_id', $tablero->pluck('id'))->orderBy('up.orden')
            ->get(['up.uso_tablero_id', 'pg.id as pictograma_id', 'pg.clave_app', 'pg.palabra'])->groupBy('uso_tablero_id');

        return response()->json([
            'desde' => $desde->toIso8601String(),
            'progresos' => $progresos->map(fn ($f) => [
                'cuento' => $cuentoRef($f), 'titulo' => $f->titulo, 'completado' => (bool) $f->completado,
                'pagina_actual' => $f->pagina_actual, 'ultimo_acceso_at' => $iso($f->ultimo_acceso_at),
            ])->all(),
            'ingresos' => $ingresos->map(fn ($f) => [
                'id' => $f->id, 'lugar' => $f->lugar, 'inicio_at' => $iso($f->inicio_at), 'fin_at' => $iso($f->fin_at),
            ])->all(),
            'lecturas' => $lecturas->map(fn ($f) => [
                'id' => $f->id, 'ingreso_id' => $f->ingreso_id, 'lugar' => $f->lugar, 'cuento' => $cuentoRef($f), 'titulo' => $f->titulo,
                'pagina_hasta' => $f->pagina_hasta, 'palabras_escuchadas' => $f->palabras_escuchadas, 'ocurrido_at' => $iso($f->ocurrido_at),
            ])->all(),
            'juegos' => $juegos->map(fn ($f) => [
                'id' => $f->id, 'ingreso_id' => $f->ingreso_id, 'lugar' => $f->lugar, 'cuento' => $cuentoRef($f), 'titulo' => $f->titulo,
                'aciertos' => $f->aciertos, 'total' => $f->total, 'descanso' => (bool) $f->descanso,
                'dificiles' => $dificiles[$f->id] ?? [], 'ocurrido_at' => $iso($f->ocurrido_at),
            ])->all(),
            'calma' => $calma->map(fn ($f) => [
                'id' => $f->id, 'ingreso_id' => $f->ingreso_id, 'lugar' => $f->lugar, 'animo' => $f->animo, 'emocion' => $f->emocion, 'origen' => $f->origen, 'segundos' => $f->segundos,
                'actividades' => $actividades[$f->id] ?? [], 'ocurrido_at' => $iso($f->ocurrido_at), 'fecha' => $iso($f->ocurrido_at),
            ])->all(),
            'tablero' => $tablero->map(fn ($f) => [
                'id' => $f->id, 'ingreso_id' => $f->ingreso_id, 'lugar' => $f->lugar, 'ocurrido_at' => $iso($f->ocurrido_at),
                'pictogramas' => ($palabras[$f->id] ?? collect())->map(fn ($p) => $p->clave_app ?? $p->pictograma_id)->values()->all(),
                'palabras' => ($palabras[$f->id] ?? collect())->pluck('palabra')->values()->all(),
            ])->all(),
        ]);
    }

    /**
     * Resumen del curso en los últimos `dias` días: una fila por estudiante activo y cifras del curso.
     * Cada dato se agrega en SQL para todo el curso a la vez (sin una consulta por niño).
     */
    public function resumen(Request $request, string $curso): JsonResponse
    {
        $modelo = Curso::visiblesPara($request->user())->findOrFail($curso);
        $filtros = $request->validate(['dias' => ['sometimes', 'integer', 'between:1,90']]);
        $dias = (int) ($filtros['dias'] ?? 7);
        $desde = now()->subDays($dias);
        $zona = TareaController::ZONA;
        $hoy = now($zona)->startOfDay();

        $alumnos = Estudiante::where('curso_id', $modelo->id)->where('activo', true)->orderBy('nombre')->orderBy('inicial_apellido')
            ->get(['id', 'nombre', 'inicial_apellido']);
        $ids = $alumnos->pluck('id')->all();

        $porAlumno = fn (Collection $filas, string $campo = 'estudiante_id') => $filas->keyBy($campo);

        $ultimoIngreso = $porAlumno(DB::table('ingresos')->whereIn('estudiante_id', $ids)
            ->selectRaw('DISTINCT ON (estudiante_id) estudiante_id, lugar, inicio_at')->orderBy('estudiante_id')->orderByDesc('inicio_at')->get());

        $lecturas = $porAlumno(DB::table('lecturas as x')->join('ingresos as i', 'i.id', '=', 'x.ingreso_id')
            ->whereIn('i.estudiante_id', $ids)->where('x.ocurrido_at', '>=', $desde)->groupBy('i.estudiante_id')
            ->selectRaw('i.estudiante_id, count(*) as n, coalesce(sum(x.palabras_escuchadas), 0) as palabras')->get());

        $juegos = $porAlumno(DB::table('sesiones_juego as x')->join('ingresos as i', 'i.id', '=', 'x.ingreso_id')
            ->whereIn('i.estudiante_id', $ids)->where('x.ocurrido_at', '>=', $desde)->groupBy('i.estudiante_id')
            ->selectRaw('i.estudiante_id, count(*) as sesiones, sum(x.aciertos) as aciertos, sum(x.total) as total')->get());

        $calma = $porAlumno($this->contar('momentos_calma', $ids, $desde));
        $tablero = $porAlumno($this->contar('usos_tablero', $ids, $desde));

        $completados = $porAlumno(DB::table('progresos as p')->join('cuentos as c', 'c.id', '=', 'p.cuento_id')
            ->join('niveles as nv', 'nv.id', '=', 'c.nivel_id')
            ->whereIn('p.estudiante_id', $ids)->where('p.completado', true)->groupBy('p.estudiante_id')
            ->selectRaw('p.estudiante_id, count(*) as total, count(*) filter (where p.ultimo_acceso_at >= ?) as periodo', [$desde])
            ->selectRaw('(array_agg(nv.codigo order by nv.orden desc))[1] as nivel')->get());

        // Un día con actividad (lectura, juego, tablero o cuento tocado) = una sesión. La calma no cuenta.
        $actividad = DB::query()->fromSub(
            DB::table('progresos')->whereIn('estudiante_id', $ids)->selectRaw('estudiante_id, ultimo_acceso_at as cuando')
                ->unionAll(DB::table('lecturas as x')->join('ingresos as i', 'i.id', '=', 'x.ingreso_id')->whereIn('i.estudiante_id', $ids)->selectRaw('i.estudiante_id, x.ocurrido_at'))
                ->unionAll(DB::table('sesiones_juego as x')->join('ingresos as i', 'i.id', '=', 'x.ingreso_id')->whereIn('i.estudiante_id', $ids)->selectRaw('i.estudiante_id, x.ocurrido_at'))
                ->unionAll(DB::table('usos_tablero as x')->join('ingresos as i', 'i.id', '=', 'x.ingreso_id')->whereIn('i.estudiante_id', $ids)->selectRaw('i.estudiante_id, x.ocurrido_at')),
            'a',
        );
        $ultimaActividad = $porAlumno((clone $actividad)->groupBy('estudiante_id')->selectRaw('estudiante_id, max(cuando) as ultima')->get());
        $primerDia = $hoy->copy()->subDays(6);
        $diasConActividad = (clone $actividad)->where('cuando', '>=', $primerDia->copy()->utc())
            ->selectRaw('distinct estudiante_id, (cuando at time zone ?)::date as dia', [$zona])->get()
            ->groupBy('estudiante_id')->map(fn ($f) => array_flip($f->pluck('dia')->map(fn ($d) => substr((string) $d, 0, 10))->all()));

        $dificiles = DB::table('juego_palabras_dificiles as w')->join('sesiones_juego as x', 'x.id', '=', 'w.sesion_juego_id')
            ->join('ingresos as i', 'i.id', '=', 'x.ingreso_id')
            ->whereIn('i.estudiante_id', $ids)->where('x.ocurrido_at', '>=', $desde)->groupBy('i.estudiante_id', 'w.palabra')
            ->selectRaw('i.estudiante_id, w.palabra, count(*) as veces')->orderByDesc('veces')->orderBy('w.palabra')->get()
            ->groupBy('estudiante_id')->map(fn ($f) => $f->take(3)->pluck('palabra')->all());

        $atrasadas = $porAlumno(DB::table('tareas as t')
            ->join('estudiantes as e', fn ($j) => $j->on('e.curso_id', '=', 't.curso_id')->where('e.activo', true))
            ->where('t.curso_id', $modelo->id)->where('t.limite', '<', $hoy->toDateString())
            ->where(fn ($q) => $q->where('t.para_todo_el_curso', true)->orWhereExists(fn ($s) => $s->selectRaw('1')->from('tarea_estudiante as te')
                ->whereColumn('te.tarea_id', 't.id')->whereColumn('te.estudiante_id', 'e.id')))
            ->whereNotExists(fn ($s) => $s->selectRaw('1')->from('progresos as p')
                ->whereColumn('p.estudiante_id', 'e.id')->whereColumn('p.cuento_id', 't.cuento_id')->where('p.completado', true))
            ->groupBy('e.id')->selectRaw('e.id as estudiante_id, count(*) as n')->get());

        $iso = fn ($v) => $v === null ? null : Carbon::parse($v)->toIso8601String();
        $semana = array_map(fn ($i) => $hoy->copy()->subDays(6 - $i)->toDateString(), range(0, 6));

        $filas = $alumnos->map(function (Estudiante $a) use ($ultimoIngreso, $lecturas, $juegos, $calma, $tablero, $completados, $ultimaActividad, $diasConActividad, $dificiles, $atrasadas, $iso, $semana) {
            $ing = $ultimoIngreso[$a->id] ?? null;
            $dias = $diasConActividad[$a->id] ?? [];

            return [
                'estudiante_id' => $a->id,
                'nombre' => $a->nombre,
                'inicial_apellido' => $a->inicial_apellido,
                'ultimo_ingreso_at' => $iso($ing?->inicio_at),
                'lugar_ultimo' => $ing?->lugar,
                'ultima_actividad_at' => $iso($ultimaActividad[$a->id]->ultima ?? null),
                'cuentos_completados' => (int) ($completados[$a->id]->periodo ?? 0),
                'cuentos_completados_total' => (int) ($completados[$a->id]->total ?? 0),
                'nivel_mas_alto' => $completados[$a->id]->nivel ?? null,
                'lecturas' => (int) ($lecturas[$a->id]->n ?? 0),
                'palabras_escuchadas' => (int) ($lecturas[$a->id]->palabras ?? 0),
                'juegos' => [
                    'sesiones' => (int) ($juegos[$a->id]->sesiones ?? 0),
                    'aciertos' => (int) ($juegos[$a->id]->aciertos ?? 0),
                    'total' => (int) ($juegos[$a->id]->total ?? 0),
                ],
                'momentos_calma' => (int) ($calma[$a->id]->n ?? 0),
                'usos_tablero' => (int) ($tablero[$a->id]->n ?? 0),
                'semana' => array_map(fn ($d) => isset($dias[$d]), $semana),
                'palabras_dificiles' => $dificiles[$a->id] ?? [],
                'tareas_atrasadas' => (int) ($atrasadas[$a->id]->n ?? 0),
            ];
        })->all();

        // Cuentos terminados por día (los últimos 7 días de calendario) y pictogramas más usados del período.
        $porDia = DB::table('progresos as p')->whereIn('p.estudiante_id', $ids)->where('p.completado', true)
            ->where('p.ultimo_acceso_at', '>=', $primerDia->copy()->utc())
            ->selectRaw('(p.ultimo_acceso_at at time zone ?)::date as dia, count(*) as n', [$zona])->groupBy('dia')->pluck('n', 'dia');
        $masUsados = DB::table('uso_tablero_pictogramas as up')->join('usos_tablero as x', 'x.id', '=', 'up.uso_tablero_id')
            ->join('ingresos as i', 'i.id', '=', 'x.ingreso_id')->join('pictogramas as pg', 'pg.id', '=', 'up.pictograma_id')
            ->whereIn('i.estudiante_id', $ids)->where('x.ocurrido_at', '>=', $desde)
            ->groupBy('pg.id', 'pg.clave_app', 'pg.palabra')->orderByRaw('count(*) desc')->orderBy('pg.palabra')->limit(5)
            ->selectRaw('pg.id, pg.clave_app, pg.palabra, count(*) as usos')->get();

        return response()->json([
            'dias' => $dias,
            'desde' => $desde->toIso8601String(),
            'semana' => $semana,
            'estudiantes' => $filas,
            'cuentos_por_dia' => array_map(fn ($d) => ['fecha' => $d, 'valor' => (int) ($porDia[$d] ?? 0)], $semana),
            'pictogramas_mas_usados' => $masUsados->map(fn ($p) => ['pictograma' => $p->clave_app ?? $p->id, 'palabra' => $p->palabra, 'usos' => (int) $p->usos])->all(),
        ]);
    }

    /** Filas de una tabla que cuelga de ingresos, del niño y desde la fecha, de lo más reciente a lo más antiguo. */
    private function delAlumno(string $tabla, Estudiante $alumno, Carbon $desde): Builder
    {
        return DB::table("$tabla as x")->join('ingresos as i', 'i.id', '=', 'x.ingreso_id')
            ->where('i.estudiante_id', $alumno->id)->where('x.ocurrido_at', '>=', $desde)
            ->orderByDesc('x.ocurrido_at')->limit(self::MAX_FILAS);
    }

    /**
     * Valores de una tabla hija agrupados por el id del padre.
     *
     * @param  Collection<int, string>  $padres
     * @return Collection<string, non-empty-list<string>>
     */
    private function agrupar(string $tabla, string $clave, string $valor, Collection $padres): Collection
    {
        if ($padres->isEmpty()) {
            return collect();
        }

        $mapa = [];
        foreach (DB::table($tabla)->whereIn($clave, $padres)->orderBy($valor)->get([$clave, $valor]) as $fila) {
            $mapa[(string) $fila->{$clave}][] = (string) $fila->{$valor};
        }

        return collect($mapa);
    }

    /** @param  list<string>  $ids */
    private function contar(string $tabla, array $ids, Carbon $desde): Collection
    {
        return DB::table("$tabla as x")->join('ingresos as i', 'i.id', '=', 'x.ingreso_id')
            ->whereIn('i.estudiante_id', $ids)->where('x.ocurrido_at', '>=', $desde)->groupBy('i.estudiante_id')
            ->selectRaw('i.estudiante_id, count(*) as n')->get();
    }
}
