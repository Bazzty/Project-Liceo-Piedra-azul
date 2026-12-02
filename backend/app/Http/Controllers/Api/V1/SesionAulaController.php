<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Curso;
use App\Models\Estudiante;
use App\Models\Ingreso;
use App\Models\SesionAula;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Laravel\Sanctum\PersonalAccessToken;

/** Sesión de aula: la docente abre la clase y deja entrar a cada niño con un toque, sin que escriba código. */
class SesionAulaController extends Controller
{
    private const AGENDA = 'leer,hablar,estrellas';

    public function abrir(Request $request, string $curso): JsonResponse
    {
        $curso = Curso::visiblesPara($request->user())->findOrFail($curso);

        $existente = SesionAula::vigentes()->where('curso_id', $curso->id)->latest('inicio_at')->first();
        if ($existente) {
            return response()->json($this->presentar($existente));
        }

        $datos = $request->validate([
            'agenda_primero' => ['required', 'in:'.self::AGENDA],
            'agenda_despues' => ['required', 'in:'.self::AGENDA, 'different:agenda_primero'],
            'minutos' => ['sometimes', 'integer', 'min:15', 'max:240'],
        ], [
            'agenda_despues.different' => 'La agenda necesita dos actividades distintas.',
        ]);

        try {
            [$sesion, $creada] = DB::transaction(function () use ($datos, $curso, $request) {
                // Se bloquea el curso: dos aperturas a la vez se turnan y la segunda reutiliza la sesión de la primera.
                Curso::whereKey($curso->id)->lockForUpdate()->first();
                $vigente = SesionAula::vigentes()->where('curso_id', $curso->id)->latest('inicio_at')->first();
                if ($vigente) {
                    return [$vigente, false];
                }

                $sesion = SesionAula::create([
                    'curso_id' => $curso->id,
                    'abierta_por' => $request->user()->getKey(),
                    'agenda_primero' => $datos['agenda_primero'],
                    'agenda_despues' => $datos['agenda_despues'],
                    'inicio_at' => now(),
                    'expira_at' => now()->addMinutes($datos['minutos'] ?? 90),
                ]);
                $this->registrar($request, 'sesion_aula.abrir', $sesion);

                return [$sesion, true];
            });
        } catch (QueryException $e) {
            // Red de seguridad: si la restricción de solapamiento de la base igual salta, no es un error del servidor.
            if (($e->errorInfo[0] ?? null) !== '23P01') {
                throw $e;
            }
            $vigente = SesionAula::vigentes()->where('curso_id', $curso->id)->latest('inicio_at')->first();

            return $vigente
                ? response()->json($this->presentar($vigente))
                : response()->json(['message' => 'Ya hay una sesión de aula abierta en este curso. Intenta de nuevo.'], 409);
        }

        return response()->json($this->presentar($sesion->refresh()), $creada ? 201 : 200);
    }

    public function vigente(Request $request, string $curso): JsonResponse
    {
        $curso = Curso::visiblesPara($request->user())->findOrFail($curso);
        $sesion = SesionAula::vigentes()->where('curso_id', $curso->id)->latest('inicio_at')->firstOrFail();

        return response()->json($this->presentar($sesion));
    }

    public function ingreso(Request $request, string $sesion): JsonResponse
    {
        $modelo = $this->delaDocente($request, $sesion);
        if (! $modelo->vigente()) {
            return response()->json(['message' => 'La sesión de aula ya terminó.'], 409);
        }

        $datos = $request->validate(['estudiante_id' => ['required', 'string']]);
        $alumno = Estudiante::where('curso_id', $modelo->curso_id)->where('activo', true)->find($datos['estudiante_id']);
        if (! $alumno) {
            throw ValidationException::withMessages(['estudiante_id' => 'El estudiante no está activo en este curso.']);
        }

        $respuesta = DB::transaction(function () use ($alumno, $modelo, $request) {
            $respuesta = AlumnoAccesoController::abrirIngreso($alumno, 'liceo', $modelo, $modelo->expira_at);
            $this->registrar($request, 'sesion_aula.ingreso', $modelo, $alumno->id);

            return $respuesta;
        });

        return response()->json($respuesta, 201);
    }

    public function cerrar(Request $request, string $sesion): JsonResponse
    {
        $modelo = $this->delaDocente($request, $sesion);
        if ($modelo->cerrada_at !== null) {
            return response()->json($this->presentar($modelo));
        }

        DB::transaction(function () use ($modelo, $request) {
            // Se relee con candado: dos cierres a la vez (o uno contra el vencimiento) no se pisan.
            $modelo = SesionAula::lockForUpdate()->findOrFail($modelo->id);
            if ($modelo->cerrada_at !== null) {
                return;
            }
            // Una sesión ya vencida se cierra en su hora de vencimiento: así su rango en la base no se alarga y no choca
            // con una sesión nueva que se abrió después (la restricción EXCLUDE lo trataría como solapamiento).
            $modelo->update(['cerrada_at' => $modelo->expira_at->isPast() ? $modelo->expira_at : now()]);
            $abiertos = Ingreso::where('sesion_aula_id', $modelo->id)->whereNull('fin_at');
            $nombres = (clone $abiertos)->pluck('id')->map(fn (string $id) => 'ingreso:'.$id)->all();
            $abiertos->update(['fin_at' => now()]);
            // Sin sesión de aula, el niño de la tablet del liceo pierde el acceso al instante.
            PersonalAccessToken::where('tokenable_type', (new Estudiante)->getMorphClass())->whereIn('name', $nombres)->delete();
            $this->registrar($request, 'sesion_aula.cerrar', $modelo);
        });

        return response()->json($this->presentar($modelo->refresh()));
    }

    /** La sesión de un curso que la cuenta puede gestionar; si no, se responde como si no existiera. */
    private function delaDocente(Request $request, string $sesion): SesionAula
    {
        $modelo = SesionAula::findOrFail($sesion);
        Curso::visiblesPara($request->user())->findOrFail($modelo->curso_id);

        return $modelo;
    }

    /** @return array<string, mixed> */
    private function presentar(SesionAula $s): array
    {
        return [
            'id' => $s->id,
            'curso_id' => $s->curso_id,
            'agenda_primero' => $s->agenda_primero,
            'agenda_despues' => $s->agenda_despues,
            'inicio_at' => $s->inicio_at->toIso8601String(),
            'expira_at' => $s->expira_at->toIso8601String(),
            'cerrada_at' => $s->cerrada_at?->toIso8601String(),
        ];
    }

    /** Deja constancia en audit_logs. Solo ids. */
    private function registrar(Request $request, string $accion, SesionAula $sesion, ?string $estudianteId = null): void
    {
        DB::table('audit_logs')->insert([
            'id' => (string) Str::ulid(),
            'usuario_id' => $request->user()->getKey(),
            'estudiante_id' => $estudianteId,
            'accion' => $accion,
            'ip' => $request->ip(),
            'detalle' => json_encode(['curso_id' => $sesion->curso_id, 'sesion_aula_id' => $sesion->id]),
        ]);
    }
}
