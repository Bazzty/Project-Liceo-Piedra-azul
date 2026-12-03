<?php

namespace App\Providers;

use App\Cuentos\GeneradorDeCuentos;
use App\Cuentos\OllamaGenerador;
use App\Models\Estudiante;
use App\Models\User;
use App\Voz\ElevenLabsProvider;
use App\Voz\PiperProvider;
use App\Voz\ServicioDeAudio;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\ServiceProvider;
use Illuminate\Support\Str;
use Laravel\Sanctum\PersonalAccessToken;
use Laravel\Sanctum\Sanctum;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        $this->app->bind(ServicioDeAudio::class, function () {
            $piper = new PiperProvider(config('services.piper.binario'), config('services.piper.voz'));

            if (config('services.tts.driver') === 'piper') {
                return new ServicioDeAudio($piper, null, Storage::disk('audios'));
            }

            return new ServicioDeAudio(new ElevenLabsProvider(config('services.elevenlabs')), $piper, Storage::disk('audios'));
        });

        $this->app->bind(GeneradorDeCuentos::class, fn () => new OllamaGenerador(config('services.ollama')));
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        // Todo el liceo puede salir por una misma IP: limitar solo por IP lo bloquearía entero. Detrás de un proxy, la IP
        // real depende de TRUSTED_PROXIES; sin eso, el cupo de cada correo lo comparten todos y otro podría agotarlo.
        // Cada correo tiene su cupo (contra adivinar claves) y la IP uno más amplio (contra probar muchos correos).
        RateLimiter::for('login', function (Request $request) {
            // El límite corre antes de validar: un correo que no es texto lo rechaza la validación con un 422.
            $correo = $request->input('email');

            return [
                Limit::perMinute(5)->by(Str::lower(is_string($correo) ? $correo : '').'|'.$request->ip()),
                Limit::perMinute(60)->by((string) $request->ip()),
            ];
        });

        // Cada audio que se sintetiza gasta cuota de la API de voz. Los demás tienen cupo aparte: si contaran en el mismo,
        // al reintentar un cuento de más de 30 páginas las primeras gastarían el cupo y la 31 nunca se generaría.
        RateLimiter::for('audio', function (Request $request) {
            $texto = $request->input('texto');
            $usuario = (string) $request->user()?->getKey();

            return is_string($texto) && ! app(ServicioDeAudio::class)->debeSintetizar($texto)
                ? Limit::perMinute(300)->by('existente|'.$usuario)
                : Limit::perMinute(30)->by('nuevo|'.$usuario);
        });

        // Cada borrador ocupa el servidor de IA durante varios segundos.
        RateLimiter::for('cuento-ia', fn (Request $request) => Limit::perMinute(10)->by((string) $request->user()?->getKey()));

        // El calentamiento no genera nada, pero cada pedido llega al servidor de IA: cupo aparte para no gastar el de los cuentos.
        RateLimiter::for('cuento-calentar', fn (Request $request) => Limit::perMinute(6)->by((string) $request->user()?->getKey()));

        // La administración de usuarios es poco frecuente: un cupo por usuario autenticado basta contra abusos.
        RateLimiter::for('usuarios', fn (Request $request) => Limit::perMinute(30)->by((string) ($request->user()?->getKey() ?? $request->ip())));

        // Estudiantes: el panel los pide al abrirse y al agregar; 60 por minuto cubre el uso normal.
        RateLimiter::for('estudiantes', fn (Request $request) => Limit::perMinute(60)->by((string) ($request->user()?->getKey() ?? $request->ip())));

        // Cuentos de la docente: el editor los guarda y los pide con frecuencia moderada.
        RateLimiter::for('cuentos', fn (Request $request) => Limit::perMinute(60)->by((string) ($request->user()?->getKey() ?? $request->ip())));

        // Catálogo público de las tablets: sin sesión, así que se limita por IP.
        RateLimiter::for('cuentos-publicos', fn (Request $request) => Limit::perMinute(300)->by((string) $request->ip()));

        // Cerrar o reabrir un semestre pide la contraseña: pocos intentos por minuto.
        RateLimiter::for('confirmar-clave', fn (Request $request) => Limit::perMinute(5)->by((string) $request->user()?->getKey()));

        // Login del alumno por código: aquí solo un freno contra inundar el servidor, y cuenta también los ingresos correctos.
        // Es amplio porque en el liceo todas las tablets salen por la misma IP y un curso entero entra a la vez.
        // El freno contra adivinar códigos cuenta solo los FALLOS (10 por minuto y 100 por día por IP, más el tope global):
        // ver AlumnoAccesoController::topesDeFallosPorIp.
        RateLimiter::for('alumno-login', fn (Request $request) => Limit::perMinute(120)->by('min:'.$request->ip()));

        // Tope GLOBAL de intentos fallidos (ver AlumnoAccesoController): aunque se cambie de IP, adivinar un código de 6 dígitos
        // no es práctico. Solo cuentan los fallos, así que el uso normal del liceo no lo gasta.
        // Rutas del alumno: por token (o por IP si algo llega sin usuario).
        RateLimiter::for('alumno', fn (Request $request) => Limit::perMinute(120)->by((string) ($request->user()?->currentAccessToken()?->getKey() ?? $request->ip())));

        // Una cuenta desactivada pierde sus tokens vigentes de inmediato, no cuando vencen.
        Sanctum::authenticateAccessTokensUsing(
            fn (PersonalAccessToken $token, bool $valido) => $valido
                && ($token->tokenable instanceof User || $token->tokenable instanceof Estudiante)
                && $token->tokenable->activo,
        );
    }
}
