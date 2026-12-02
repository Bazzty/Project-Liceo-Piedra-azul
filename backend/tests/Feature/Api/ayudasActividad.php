<?php

use App\Http\Controllers\Api\V1\AlumnoAccesoController;
use App\Models\Curso;
use App\Models\Estudiante;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;

/** Docente con un curso y un niño que ya entró (token real de alumno, como lo emite el login). */
function actEscenario(string $nombre = 'Luz'): array
{
    $docente = User::factory()->create(['rol' => 'docente']);
    $curso = Curso::create(['nombre' => 'Kínder '.Str::random(6), 'anio' => (int) now()->year, 'docente_id' => $docente->id]);
    $alumno = Estudiante::create(['curso_id' => $curso->id, 'nombre' => $nombre, 'inicial_apellido' => 'R']);
    $acceso = AlumnoAccesoController::abrirIngreso($alumno, 'casa');

    return [$docente, $curso, $alumno, $acceso['token'], $acceso['ingreso_id']];
}

/** Dos cuentos de la app: uno se manda por su clave y el otro por su ULID. */
function actCuentos(): array
{
    $filas = DB::table('cuentos')->whereNotNull('clave_app')->whereNull('deleted_at')->orderBy('clave_app')->limit(2)->get(['id', 'clave_app']);

    return [$filas[0], $filas[1]];
}

function actPictogramas(): array
{
    $filas = DB::table('pictogramas')->whereNotNull('clave_app')->orderBy('clave_app')->limit(2)->get(['id', 'clave_app']);

    return [$filas[0], $filas[1]];
}

function actComoAlumno($test, string $token)
{
    app('auth')->forgetGuards();

    return $test->flushHeaders()->withToken($token);
}

function actComoDocente($test, User $usuario)
{
    app('auth')->forgetGuards();
    $test->flushHeaders();
    Sanctum::actingAs($usuario);

    return $test;
}

function actUlid(): string
{
    return (string) Str::ulid();
}
