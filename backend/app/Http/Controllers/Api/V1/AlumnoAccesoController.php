<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Estudiante;
use App\Models\Ingreso;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\RateLimiter;
use Laravel\Sanctum\PersonalAccessToken;
use Laravel\Sanctum\TransientToken;
use Symfony\Component\HttpFoundation\IpUtils;

/**
 * Entrada del niño con el código de su tarjeta (6 dígitos), sin cuenta ni contraseña.
 *
 * El código identifica al niño, así que un intento fallido no se puede atribuir a ningún niño en concreto:
 * `intentos_fallidos` y `bloqueado_hasta` solo se LEEN aquí (la docente puede bloquear a un niño). El freno
 * real contra adivinar códigos son los topes de fallos por IP (10 por minuto y 100 por día; más amplios para una IP conocida) y el tope global de fallos (300 por hora, sin importar la IP), que al superarse
 * solo deja pasar a las IP con un ingreso correcto en los últimos 30 días.
 */
class AlumnoAccesoController extends Controller
{
    private const HORAS_TOKEN = 8;

    /** Tope global de intentos fallidos (sin importar la IP) por ventana; con 6 dígitos hay 1.000.000 códigos posibles. */
    public const CLAVE_FALLOS = 'alumno-login:fallos-globales';

    public const MAX_FALLOS = 300;

    public const VENTANA_FALLOS = 3600;

    /** Días que una IP queda como conocida tras un ingreso correcto. */
    public const DIAS_IP_CONOCIDA = 30;

    public static function claveIpConocida(Request $request): string
    {
        return 'alumno-login:ip-conocida:'.hash('sha256', (string) $request->ip());
    }

    /** Fallos por hora que se le toleran a una IP conocida mientras el tope global está superado (la tablet de siempre no necesita más). */
    public const MAX_FALLOS_IP_CONOCIDA = 20;

    private static function claveFallosDeIp(Request $request): string
    {
        return 'alumno-login:fallos-ip:'.hash('sha256', (string) $request->ip());
    }

    /**
     * Topes de FALLOS por IP: [clave, máximo, ventana en segundos]. Solo cuentan los códigos equivocados,
     * así un curso entero entrando a la vez desde la IP compartida del liceo no se queda afuera.
     * Una IP conocida (la del liceo, por donde salen todas las tablets) tolera más: si no, un día de
     * errores de tipeo de muchos niños la dejaría bloqueada hasta el día siguiente. El tope global sigue rigiendo.
     *
     * @return list<array{string, int, int}>
     */
    public static function topesDeFallosPorIp(Request $request): array
    {
        $ip = hash('sha256', (string) $request->ip());
        $conocida = self::ipConocida($request);

        return [
            ['alumno-login:fallos-min:'.$ip, $conocida ? 30 : 10, 60],
            ['alumno-login:fallos-dia:'.$ip, $conocida ? 1000 : 100, 86400],
        ];
    }

    private static function ipConocida(Request $request): bool
    {
        return Cache::has(self::claveIpConocida($request));
    }

    public function login(Request $request): JsonResponse
    {
        if (! Estudiante::claveDeCodigoConfigurada()) {
            return response()->json(['message' => 'El ingreso con código no está disponible por ahora.'], 503);
        }

        // Con el tope global superado solo entran las IP desde las que ya hubo un ingreso correcto (la tablet de siempre);
        // así un ataque no deja sin ingreso a todos los niños. Esas IP siguen sujetas a los topes de fallos por IP.
        // Y aun así con su propio tope de fallos: una IP compartida no puede adivinar códigos sin freno.
        $globalSuperado = RateLimiter::tooManyAttempts(self::CLAVE_FALLOS, self::MAX_FALLOS);
        $ipSuperada = self::ipConocida($request) && RateLimiter::tooManyAttempts(self::claveFallosDeIp($request), self::MAX_FALLOS_IP_CONOCIDA);
        if ($globalSuperado && (! self::ipConocida($request) || $ipSuperada)) {
            $segundos = RateLimiter::availableIn($ipSuperada ? self::claveFallosDeIp($request) : self::CLAVE_FALLOS);

            return response()->json(['message' => 'Hay demasiados intentos. Intenta más tarde.', 'segundos' => $segundos], 429, ['Retry-After' => $segundos]);
        }

        foreach (self::topesDeFallosPorIp($request) as [$clave, $maximo]) {
            if (RateLimiter::tooManyAttempts($clave, $maximo)) {
                $segundos = RateLimiter::availableIn($clave);

                return response()->json(['message' => 'Hay demasiados intentos. Intenta más tarde.', 'segundos' => $segundos], 429, ['Retry-After' => $segundos]);
            }
        }

        $datos = $request->validate(['codigo' => ['required', 'string', 'regex:/^\d{6}$/']], [
            'codigo.required' => 'Escribe el código de tu tarjeta.',
            'codigo.regex' => 'El código no es válido.',
        ]);

        $alumno = Estudiante::where('codigo_acceso_hash', Estudiante::hashDeCodigo($datos['codigo']))->first();

        // Mismo mensaje si no existe o está dado de baja: no se revela cuál fue.
        if (! $alumno || ! $alumno->activo) {
            RateLimiter::hit(self::CLAVE_FALLOS, self::VENTANA_FALLOS);
            RateLimiter::hit(self::claveFallosDeIp($request), self::VENTANA_FALLOS);
            foreach (self::topesDeFallosPorIp($request) as [$clave, , $ventana]) {
                RateLimiter::hit($clave, $ventana);
            }

            return response()->json(['message' => 'No pudimos entrar con ese código.'], 422);
        }

        if ($alumno->bloqueado_hasta?->isFuture()) {
            $segundos = (int) ceil(now()->diffInSeconds($alumno->bloqueado_hasta, true));

            return response()->json(['message' => 'Este código está en pausa. Intenta más tarde.', 'segundos' => $segundos], 423);
        }

        if ($alumno->intentos_fallidos !== 0 || $alumno->bloqueado_hasta !== null) {
            $alumno->forceFill(['intentos_fallidos' => 0, 'bloqueado_hasta' => null])->save();
        }

        Cache::put(self::claveIpConocida($request), true, now()->addDays(self::DIAS_IP_CONOCIDA));

        return response()->json(self::abrirIngreso($alumno, self::lugarDe($request)));
    }

    /** 'liceo' si la IP está en LICEO_IPS (IP o rangos CIDR, separados por coma); si no, 'casa'. */
    public static function lugarDe(Request $request): string
    {
        $redes = array_values(array_filter(array_map('trim', explode(',', (string) config('app.liceo_ips', '')))));
        $ip = (string) $request->ip();

        return $redes !== [] && $ip !== '' && IpUtils::checkIp($ip, $redes) ? 'liceo' : 'casa';
    }

    /** Quién es el alumno del token y dónde entró. */
    public function yo(Request $request): JsonResponse
    {
        /** @var Estudiante $alumno */
        $alumno = $request->user();
        $ingreso = Ingreso::find(self::ingresoDelToken($request));

        return response()->json([
            'estudiante' => $alumno->paraAlumno(),
            'ingreso_id' => $ingreso?->id,
            'lugar' => $ingreso?->lugar,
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
     * El token vence a las 8 h.
     *
     * @return array<string, mixed>
     */
    public static function abrirIngreso(Estudiante $alumno, string $lugar): array
    {
        $ingreso = Ingreso::create([
            'estudiante_id' => $alumno->id,
            'lugar' => $lugar,
            'inicio_at' => now(),
        ]);

        $vence = now()->addHours(self::HORAS_TOKEN);

        // Los tokens vencidos de este alumno se borran aquí en vez de acumularse.
        $alumno->tokens()->where('expires_at', '<', now())->delete();

        return [
            'token' => $alumno->createToken('ingreso:'.$ingreso->id, ['alumno'], $vence)->plainTextToken,
            'ingreso_id' => $ingreso->id,
            'lugar' => $lugar,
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
