<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Curso;
use App\Models\Estudiante;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Estudiantes del curso. La docente ve y gestiona los de sus cursos; el admin ve todos.
 * Solo datos mínimos (nombre e inicial del apellido). No hay borrado: se desactiva y su historial queda.
 * A petición del apoderado, el admin puede anonimizar a un niño dado de baja (ver `anonimizar`).
 */
class EstudianteController extends Controller
{
    private const TEMAS = ['suave', 'alto-contraste', 'calida', 'monocromatica'];

    private const APOYOS = ['vozLenta', 'sinMovimiento', 'barrido', 'pocasOpciones', 'sinTienda'];

    /** Actividades de la zona de calma que la docente puede dejar disponibles para un niño. */
    public const ACTIVIDADES_CALMA = ['respirar', 'burbujas', 'luciernagas', 'dibujar', 'sonidos'];

    /** Pasos de la agenda "Primero – Después" del menú del niño. */
    public const PASOS_AGENDA = ['leer', 'hablar', 'estrellas'];

    /** Voces que la app sabe usar (VozId del frontend). */
    private const VOCES = ['catalina-cl'];

    public function index(Request $request): JsonResponse
    {
        $filtros = $request->validate([
            'curso_id' => ['sometimes', 'string'],
            'estado' => ['sometimes', 'in:activos,bajas'],
        ]);
        $estudiantes = $this->visibles($request->user())
            ->with('curso:id,unidades_abiertas')
            ->where('activo', ($filtros['estado'] ?? 'activos') === 'activos')
            ->when(isset($filtros['curso_id']), fn (Builder $q) => $q->where('curso_id', $filtros['curso_id']))
            ->orderBy('nombre')
            ->orderBy('inicial_apellido')
            ->get();

        return response()->json($estudiantes->map(fn (Estudiante $e) => $this->presentar($e))->all());
    }

    public function store(Request $request): JsonResponse
    {
        $datos = $this->validar($request, creando: true);
        // Sin curso indicado, va al curso del año de quien lo agrega (se crea si no existe).
        $curso = isset($datos['curso_id']) ? $this->cursoPermitido($request->user(), $datos['curso_id']) : Curso::delAnioPara($request->user());
        unset($datos['curso_id'], $datos['apoyos']); // los apoyos se ajustan al editar

        $estudiante = DB::transaction(function () use ($datos, $curso, $request) {
            $estudiante = Estudiante::create([...$datos, 'curso_id' => $curso->id, 'activo' => true]);
            $this->registrar($request, 'estudiante.crear', $estudiante);

            return $estudiante;
        });

        return response()->json($this->presentar($estudiante->refresh()->load('curso:id,unidades_abiertas')), 201);
    }

    public function update(Request $request, string $estudiante): JsonResponse
    {
        $modelo = $this->visibles($request->user())->findOrFail($estudiante);
        $datos = $this->validar($request, creando: false);
        if (isset($datos['curso_id'])) {
            $datos['curso_id'] = $this->cursoPermitido($request->user(), $datos['curso_id'])->id;
        }

        $apoyos = $datos['apoyos'] ?? null;
        unset($datos['apoyos']);
        // Solo los nombres de lo que cambió; el texto de la nota y los motivos no van al registro.
        $camposAjustes = array_values(array_intersect(['tema_visual', 'personaje', 'voz', 'calma', 'agenda', 'nota_docente', 'apoyos'], [...array_keys($datos), ...($apoyos !== null ? ['apoyos'] : [])]));

        DB::transaction(function () use ($modelo, $datos, $apoyos, $camposAjustes, $request) {
            $modelo->update($datos);
            // Un niño dado de baja pierde sus sesiones abiertas al instante.
            if (array_key_exists('activo', $datos) && ! $datos['activo']) {
                $modelo->tokens()->delete();
            }
            if ($apoyos !== null) {
                $this->guardarApoyos($modelo, $apoyos);
            }
            // Un cambio hecho a mano manda: deshacer un cierre de semestre ya no lo toca.
            if (array_key_exists('activo', $datos) || array_key_exists('curso_id', $datos)) {
                DB::table('periodo_bajas')->where('estudiante_id', $modelo->id)->delete();
            }
            $accion = match (true) {
                array_key_exists('activo', $datos) && ! $datos['activo'] => 'estudiante.desactivar',
                array_key_exists('activo', $datos) => 'estudiante.reactivar',
                default => 'estudiante.editar',
            };
            $this->registrar($request, $accion, $modelo, $camposAjustes);
        });

        return response()->json($this->presentar($modelo->refresh()->load('curso:id,unidades_abiertas')));
    }

    /**
     * Genera el código de tarjeta (6 dígitos). Se ve en claro solo en esta respuesta: en la base queda el HMAC.
     * Un código nuevo anula el anterior y cierra las sesiones abiertas del niño.
     */
    public function codigo(Request $request, string $estudiante): JsonResponse
    {
        $modelo = $this->visibles($request->user())->findOrFail($estudiante);

        if (! Estudiante::claveDeCodigoConfigurada()) {
            return response()->json(['message' => 'Los códigos de tarjeta no están disponibles: falta configurar la clave del servidor.'], 503);
        }

        $codigo = DB::transaction(function () use ($modelo, $request) {
            do {
                $codigo = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
                $hash = Estudiante::hashDeCodigo($codigo);
            } while (Estudiante::where('codigo_acceso_hash', $hash)->exists());

            $modelo->forceFill(['codigo_acceso_hash' => $hash, 'intentos_fallidos' => 0, 'bloqueado_hasta' => null])->save();
            $modelo->tokens()->delete();
            $this->registrar($request, 'estudiante.codigo', $modelo);

            return $codigo;
        });

        return response()->json(['codigo' => $codigo]);
    }

    /**
     * Borra los datos de un niño dado de baja, a petición de su apoderado (Ley 21.719). Solo el admin, con su contraseña.
     * Se borra todo lo suyo (avance, ingresos, dibujos, conducta, monedas, tablero, apoyos, código) y la fila queda vacía,
     * sin nombre, porque la auditoría (de solo inserción) la referencia. No se puede deshacer.
     */
    public function anonimizar(Request $request, string $estudiante): JsonResponse
    {
        $modelo = $this->visibles($request->user())->findOrFail($estudiante);
        $this->confirmarClave($request);
        if ($modelo->activo) {
            throw ValidationException::withMessages(['estudiante' => 'Primero hay que dar de baja al estudiante.']);
        }

        DB::transaction(function () use ($modelo, $request) {
            // ingresos arrastra lecturas, juegos, momentos de calma y usos del tablero (cascada).
            foreach (['estudiante_apoyos', 'tarea_estudiante', 'progresos', 'dibujos', 'ingresos', 'registros_conducta', 'reconocimientos', 'periodo_bajas'] as $tabla) {
                DB::table($tabla)->where('estudiante_id', $modelo->id)->delete();
            }
            // El tablero propio del niño (sus carpetas caen en cascada).
            DB::table('tableros')->where('estudiante_id', $modelo->id)->delete();
            $modelo->tokens()->delete();

            $modelo->forceFill([
                'nombre' => 'Estudiante eliminado',
                'inicial_apellido' => null,
                'personaje' => null,
                'voz' => null,
                'osito' => null,
                'calma' => null,
                'agenda' => null,
                'nota_docente' => null,
                'codigo_acceso_hash' => null,
                'intentos_fallidos' => 0,
                'bloqueado_hasta' => null,
                'tienda_pausada_hasta' => null,
                'juegos_pausados_hasta' => null,
                'anonimizado_at' => now(),
            ])->save();
            $this->registrar($request, 'estudiante.anonimizar', $modelo);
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

    /**
     * La docente solo alcanza a los estudiantes de sus cursos; el admin, a todos.
     *
     * @return Builder<Estudiante>
     */
    private function visibles(User $usuario): Builder
    {
        // Un niño anonimizado ya no existe para el panel: no se lista ni se edita.
        $consulta = Estudiante::query()->whereNull('anonimizado_at');
        if ($usuario->rol === 'docente') {
            // Cursos asignados (curso_docente), no solo los que creó.
            $consulta->whereIn('curso_id', Curso::visiblesPara($usuario)->select('id'));
        }

        return $consulta;
    }

    /**
     * Una fila por apoyo activo: inactivo borra la fila; si ya existía se conserva su "desde" salvo que venga otro.
     *
     * @param  array<int, array<string, mixed>>  $apoyos
     */
    private function guardarApoyos(Estudiante $e, array $apoyos): void
    {
        foreach ($apoyos as $a) {
            $filtro = ['estudiante_id' => $e->id, 'apoyo' => $a['apoyo']];
            if (! $a['activo']) {
                DB::table('estudiante_apoyos')->where($filtro)->delete();

                continue;
            }
            $valores = ['motivo' => $a['motivo'] ?? null, 'updated_at' => now()];
            if (! empty($a['desde'])) {
                $valores['desde'] = $a['desde'];
            }
            if (DB::table('estudiante_apoyos')->where($filtro)->exists()) {
                DB::table('estudiante_apoyos')->where($filtro)->update($valores);
            } else {
                DB::table('estudiante_apoyos')->insert([...$filtro, ...$valores, 'created_at' => now()]);
            }
        }
    }

    /** Un curso que la cuenta puede gestionar; si no, se responde como si no existiera. */
    private function cursoPermitido(User $usuario, string $cursoId): Curso
    {
        $curso = Curso::visiblesPara($usuario)->find($cursoId);
        if (! $curso) {
            throw ValidationException::withMessages(['curso_id' => 'El curso elegido no existe.']);
        }

        return $curso;
    }

    /** @return array<string, mixed> */
    private function validar(Request $request, bool $creando): array
    {
        // Se normaliza antes de validar: nombre sin espacios sobrantes e inicial en mayúscula (lo exige la base).
        $cambios = [];
        if (is_string($request->input('nombre'))) {
            $cambios['nombre'] = trim(preg_replace('/\s+/u', ' ', $request->input('nombre')));
        }
        if (is_string($request->input('inicial_apellido'))) {
            $inicial = trim($request->input('inicial_apellido'));
            $cambios['inicial_apellido'] = $inicial === '' ? null : mb_strtoupper($inicial);
        }
        $request->merge($cambios);

        $requerido = $creando ? 'required' : 'sometimes';

        $datos = $request->validate([
            'nombre' => [$requerido, 'string', 'max:60'],
            'inicial_apellido' => ['sometimes', 'nullable', 'string', 'size:1', 'regex:/^\p{Lu}$/u'],
            'tema_visual' => ['sometimes', 'in:'.implode(',', self::TEMAS)],
            'personaje' => ['sometimes', 'nullable', 'string', 'max:40'],
            'voz' => ['sometimes', 'nullable', 'in:'.implode(',', self::VOCES)],
            'calma' => ['sometimes', 'nullable', 'array'],
            'calma.actividades' => ['required_with:calma', 'array', 'min:1', 'max:5'],
            'calma.actividades.*' => ['string', 'distinct', 'in:'.implode(',', self::ACTIVIDADES_CALMA)],
            'calma.sugerida' => ['nullable', 'string', 'in_array:calma.actividades.*'],
            'agenda' => ['sometimes', 'nullable', 'array', 'size:2'],
            'agenda.*' => ['string', 'distinct', 'in:'.implode(',', self::PASOS_AGENDA)],
            'nota_docente' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'apoyos' => ['sometimes', 'array', 'max:5'],
            'apoyos.*.apoyo' => ['required', 'in:'.implode(',', self::APOYOS)],
            'apoyos.*.activo' => ['required', 'boolean'],
            'apoyos.*.motivo' => ['nullable', 'string', 'max:300'],
            'apoyos.*.desde' => ['nullable', 'date'],
            'activo' => $creando ? ['prohibited'] : ['sometimes', 'boolean'],
            'curso_id' => ['sometimes', 'string'],
        ], [
            'nombre.required' => 'Escribe el nombre.',
            'nombre.max' => 'El nombre no puede pasar de 60 caracteres.',
            'inicial_apellido.size' => 'Escribe solo la inicial del apellido (una letra).',
            'inicial_apellido.regex' => 'La inicial del apellido debe ser una letra.',
            'tema_visual.in' => 'El color elegido no es válido.',
            'voz.in' => 'La voz elegida no es válida.',
            'calma.actividades.min' => 'Deja al menos una actividad de calma.',
            'calma.actividades.*.in' => 'La actividad de calma elegida no es válida.',
            'calma.sugerida.in_array' => 'La actividad sugerida debe estar entre las elegidas.',
            'agenda.size' => 'La agenda lleva dos pasos: primero y después.',
            'agenda.*.distinct' => 'Los dos pasos de la agenda deben ser distintos.',
            'agenda.*.in' => 'El paso de la agenda no es válido.',
            'nota_docente.max' => 'La nota no puede pasar de 2000 caracteres.',
            'apoyos.*.apoyo.in' => 'El apoyo elegido no es válido.',
            'activo.boolean' => 'El valor de activo no es válido.',
        ]);

        // La configuración de calma se guarda solo con sus dos claves; null la restablece (todas, sin sugerencia).
        if (isset($datos['agenda'])) {
            $datos['agenda'] = array_values($datos['agenda']);
        }
        if (isset($datos['calma'])) {
            $datos['calma'] = [
                'actividades' => array_values($datos['calma']['actividades']),
                'sugerida' => $datos['calma']['sugerida'] ?? null,
            ];
        }

        return $datos;
    }

    /** @return array<string, mixed> */
    private function presentar(Estudiante $e): array
    {
        $apoyos = DB::table('estudiante_apoyos')->where('estudiante_id', $e->id)->get()
            ->mapWithKeys(fn ($f) => [$f->apoyo => ['activo' => true, 'motivo' => $f->motivo, 'desde' => $f->desde]])->all();

        return [
            'id' => $e->id,
            'curso_id' => $e->curso_id,
            'nombre' => $e->nombre,
            'inicial_apellido' => $e->inicial_apellido,
            'tema_visual' => $e->tema_visual,
            'personaje' => $e->personaje,
            'voz' => $e->voz,
            'osito' => $e->osito,
            'calma' => $e->calma,
            'agenda' => $e->agenda,
            'nota_docente' => $e->nota_docente,
            'apoyos' => (object) $apoyos,
            'pausas' => $e->pausas(),
            'activo' => $e->activo,
            'unidades_abiertas' => $e->curso?->unidades_abiertas ?? ['u1'],
            'creado' => $e->created_at?->toIso8601String(),
        ];
    }

    /** Deja constancia en audit_logs. Solo ids: el nombre del menor no se copia al registro. */
    private function registrar(Request $request, string $accion, Estudiante $estudiante, array $campos = []): void
    {
        DB::table('audit_logs')->insert([
            'id' => (string) Str::ulid(),
            'usuario_id' => $request->user()->getKey(),
            'estudiante_id' => $estudiante->id,
            'accion' => $accion,
            'ip' => $request->ip(),
            'detalle' => json_encode(['curso_id' => $estudiante->curso_id] + ($campos ? ['campos' => $campos] : [])),
        ]);
    }
}
