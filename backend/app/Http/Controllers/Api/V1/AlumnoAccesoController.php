<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Estudiante;
use App\Models\Ingreso;
use App\Models\SesionAula;
use Carbon\CarbonInterface;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Laravel\Sanctum\PersonalAccessToken;
use Laravel\Sanctum\TransientToken;

/**
 * Entrada del niño con el código de su tarjeta (5 dígitos), sin cuenta ni contraseña.
 *
 * El código identifica al niño, así que un intento fallido no se puede atribuir a ningún niño en concreto:
 * `intentos_fallidos` y `bloqueado_hasta` solo se LEEN aquí (la docente puede bloquear a un niño). El freno
 * real contra adivinar códigos es el límite `alumno-login` (10 por minuto por IP).
 */
class AlumnoAccesoController extends Controller
{
    private const HORAS_TOKEN = 8;

    public function login(Request $request): JsonResponse
    {
        if (! Estudiante::claveDeCodigoConfigurada()) {
            return response()->json(['message' => 'El ingreso con código no está disponible por ahora.'], 503);
        }

        $datos = $request->validate(['codigo' => ['required', 'string', 'regex:/^\d{5}$/']], [
            'codigo.required' => 'Escribe el código de tu tarjeta.',
            'codigo.regex' => 'El código no es válido.',
        ]);

        $alumno = Estudiante::where('codigo_acceso_hash', Estudiante::hashDeCodigo($datos['codigo']))->first();

        // Mismo mensaje si no existe o está dado de baja: no se revela cuál fue.
        if (! $alumno || ! $alumno->activo) {
            return response()->json(['message' => 'No pudimos entrar con ese código.'], 422);
        }

        if ($alumno->bloqueado_hasta?->isFuture()) {
            $segundos = (int) ceil(now()->diffInSeconds($alumno->bloqueado_hasta, true));

            return response()->json(['message' => 'Este código está en pausa. Intenta más tarde.', 'segundos' => $segundos], 423);
        }

        if ($alumno->intentos_fallidos !== 0 || $alumno->bloqueado_hasta !== null) {
            $alumno->forceFill(['intentos_fallidos' => 0, 'bloqueado_hasta' => null])->save();
        }

        return response()->json(self::abrirIngreso($alumno, 'casa'));
    }

    /** Quién es el alumno del token y, si está en el liceo, la sesión de aula vigente. */
    public function yo(Request $request): JsonResponse
    {
        /** @var Estudiante $alumno */
        $alumno = $request->user();
        $ingreso = Ingreso::with('sesionAula')->find(self::ingresoDelToken($request));

        $sesion = $ingreso?->lugar === 'liceo' && $ingreso->sesionAula?->vigente() ? $ingreso->sesionAula : null;

        return response()->json([
            'estudiante' => $alumno->paraAlumno(),
            'ingreso_id' => $ingreso?->id,
            'lugar' => $ingreso?->lugar,
            'sesion_aula' => $sesion ? [
                'id' => $sesion->id,
                'agenda_primero' => $sesion->agenda_primero,
                'agenda_despues' => $sesion->agenda_despues,
                'expira_at' => $sesion->expira_at->toIso8601String(),
            ] : null,
        ]);
    }

    public function salir(Request $request): JsonResponse
    {
        $ingresoId = self::ingresoDelToken($request);
        if ($ingresoId) {
            Ingreso::where('id', $ingresoId)->whereNull('fin_at')->update(['fin_at' => now()]);
        }
        $request->user()->currentAccessToken()->delete();

        return response()->json(status: 204);
    }

    /**
     * Crea el ingreso y el token del alumno (habilidad `alumno`, nombre «ingreso:{id}»).
     * El token vence a las 8 h o antes si se indica `$venceAntes` (p. ej. cuando termina la sesión de aula).
     *
     * @return array<string, mixed>
     */
    public static function abrirIngreso(Estudiante $alumno, string $lugar, ?SesionAula $sesion = null, ?CarbonInterface $venceAntes = null): array
    {
        $ingreso = Ingreso::create([
            'estudiante_id' => $alumno->id,
            'lugar' => $lugar,
            'sesion_aula_id' => $sesion?->id,
            'inicio_at' => now(),
        ]);

        $vence = now()->addHours(self::HORAS_TOKEN);
        if ($venceAntes && $venceAntes->lessThan($vence)) {
            $vence = $venceAntes;
        }

        // Los tokens vencidos de este alumno se borran aquí en vez de acumularse.
        $alumno->tokens()->where('expires_at', '<', now())->delete();

        return [
            'token' => $alumno->createToken('ingreso:'.$ingreso->id, ['alumno'], $vence)->plainTextToken,
            'ingreso_id' => $ingreso->id,
            'estudiante' => $alumno->paraAlumno(),
        ];
    }

    /** El id del ingreso va en el nombre del token («ingreso:{id}»). */
    public static function ingresoDelToken(Request $request): ?string
    {
        /** @var PersonalAccessToken|TransientToken|null $token */
        $token = $request->user()?->currentAccessToken();
        $nombre = $token instanceof PersonalAccessToken ? (string) $token->name : '';

        return str_starts_with($nombre, 'ingreso:') ? substr($nombre, 8) : null;
    }
}
