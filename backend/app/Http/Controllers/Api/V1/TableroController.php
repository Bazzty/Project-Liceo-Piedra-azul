<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\GuardarTableroRequest;
use App\Models\Curso;
use App\Models\Estudiante;
use App\Models\Tablero;
use App\Tableros\ArbolDeTablero;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Tableros de comunicación en el servidor: la docente edita el de un niño (o la plantilla general) y el niño
 * lo recibe en cualquier equipo. Sin tablero propio, el niño usa la plantilla general.
 */
class TableroController extends Controller
{
    public function __construct(private readonly ArbolDeTablero $arbol) {}

    /** El tablero propio del niño o, si no tiene, la plantilla general (`es_plantilla: true`). */
    public function delEstudiante(Request $request, string $estudiante): JsonResponse
    {
        $modelo = $this->estudianteVisible($request, $estudiante);

        return $this->responder($this->propio($modelo->id) ?? $this->plantilla());
    }

    /** Crea la copia propia del niño (copiada de la plantilla) o la reemplaza por completo. */
    public function guardarDelEstudiante(GuardarTableroRequest $request, string $estudiante): JsonResponse
    {
        $modelo = $this->estudianteVisible($request, $estudiante);

        $tablero = DB::transaction(function () use ($request, $modelo) {
            // El niño se bloquea para que dos guardados a la vez no creen dos copias propias.
            Estudiante::whereKey($modelo->id)->lockForUpdate()->first();
            $propio = $this->propio($modelo->id);
            $tablero = $this->arbol->reemplazar($propio, $request->validated(), $propio ? [] : [
                'es_plantilla' => false,
                'estudiante_id' => $modelo->id,
                'copiado_de_id' => $this->plantilla(false)?->id,
                'creado_por' => $request->user()->getKey(),
            ]);
            $this->registrar($request, 'tablero.guardar', ['estudiante_id' => $modelo->id, 'tablero_id' => $tablero->id]);

            return $tablero;
        });

        return $this->responder($tablero);
    }

    /** Borra la copia propia: el niño vuelve a usar la plantilla general. Responde con esa plantilla. */
    public function restablecerDelEstudiante(Request $request, string $estudiante): JsonResponse
    {
        $modelo = $this->estudianteVisible($request, $estudiante);

        DB::transaction(function () use ($request, $modelo) {
            $propio = $this->propio($modelo->id);
            // Las carpetas y celdas se van en cascada con el principal.
            $propio?->delete();
            $this->registrar($request, 'tablero.restablecer', ['estudiante_id' => $modelo->id, 'tablero_id' => $propio?->id]);
        });

        return $this->responder($this->plantilla());
    }

    public function plantillaGeneral(): JsonResponse
    {
        return $this->responder($this->plantilla());
    }

    /** Solo el admin: cambia la plantilla que ven los niños sin tablero propio. */
    public function guardarPlantilla(GuardarTableroRequest $request): JsonResponse
    {
        $tablero = DB::transaction(function () use ($request) {
            $existente = $this->plantilla(false);
            $tablero = $this->arbol->reemplazar($existente, $request->validated(), $existente ? [] : [
                'es_plantilla' => true,
                'es_general' => true,
                'creado_por' => $request->user()->getKey(),
            ]);
            $this->registrar($request, 'tablero.guardar', ['plantilla' => true, 'tablero_id' => $tablero->id]);

            return $tablero;
        });

        return $this->responder($tablero);
    }

    /** El tablero del niño que inició sesión: el suyo o la plantilla general. */
    public function delAlumno(Request $request): JsonResponse
    {
        /** @var Estudiante $alumno */
        $alumno = $request->user();

        return $this->responder($this->propio($alumno->id) ?? $this->plantilla());
    }

    private function responder(Tablero $principal): JsonResponse
    {
        return response()->json($this->arbol->presentar($principal));
    }

    private function propio(string $estudianteId): ?Tablero
    {
        return Tablero::where('estudiante_id', $estudianteId)->where('es_principal', true)->first();
    }

    /** La plantilla general; si falta y `$obligatoria`, 404. */
    private function plantilla(bool $obligatoria = true): ?Tablero
    {
        $plantilla = Tablero::where('es_general', true)->first();
        if (! $plantilla && $obligatoria) {
            abort(404, 'No hay una plantilla de tablero.');
        }

        return $plantilla;
    }

    /** La docente solo alcanza a los niños de sus cursos; el admin, a todos. Otro curso responde 404. */
    private function estudianteVisible(Request $request, string $id): Estudiante
    {
        $usuario = $request->user();
        $consulta = Estudiante::query();
        if ($usuario->rol === 'docente') {
            $consulta->whereIn('curso_id', Curso::visiblesPara($usuario)->select('id'));
        }

        return $consulta->findOrFail($id);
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
