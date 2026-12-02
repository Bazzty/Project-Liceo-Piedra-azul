<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Cuento;
use App\Models\Nivel;
use App\Models\User;
use App\Models\Validacion;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Cuentos y actividades guardados en el servidor, con su flujo de revisión:
 * borrador -> en revisión -> publicado. Cada cambio de estado es una fila en `validaciones`;
 * el estado del cuento lo actualiza la base de datos, nunca este código.
 */
class CuentoGestionController extends Controller
{
    // Rutas de la app (/...) o de ARASAAC. Sin «\»: el navegador lo lee como «/» y «/\otro.sitio» saldría a un tercero.
    private const URL_AUDIO = '#^(/[^/\s\\\\][^\s\\\\]*|https://(api|static)\.arasaac\.org/[^\s\\\\]*)$#';

    // Lo mismo, más los dibujos guardados como data:image.
    private const URL_IMAGEN = '#^(/[^/\s\\\\][^\s\\\\]*|https://(api|static)\.arasaac\.org/[^\s\\\\]*|data:image/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+)$#';

    public function index(Request $request): JsonResponse
    {
        $cuentos = $this->visiblesPara($request->user())
            ->select('cuentos.*')
            ->join('niveles', 'niveles.id', '=', 'cuentos.nivel_id')
            ->with(['autor:id,nombre', 'nivel:id,codigo', 'temas:id,nombre', 'ultimaValidacion'])
            ->orderBy('niveles.orden')
            ->orderByRaw('cuentos.orden asc nulls last')
            ->orderBy('cuentos.created_at')
            ->get();

        return response()->json($cuentos->map(fn (Cuento $c) => $this->presentar($c))->all());
    }

    /** Catálogo de las tablets de los niños: sin sesión, solo lo publicado y sin datos de la autora. */
    public function publicados(): JsonResponse
    {
        $cuentos = Cuento::query()
            ->select('cuentos.*')
            ->join('niveles', 'niveles.id', '=', 'cuentos.nivel_id')
            ->where('cuentos.estado', 'publicado')
            ->with(['nivel:id,codigo', 'temas:id,nombre'])
            ->orderBy('niveles.orden')
            ->orderByRaw('cuentos.orden asc nulls last')
            ->orderBy('cuentos.created_at')
            ->get();

        return response()->json($cuentos->map(fn (Cuento $c) => $this->presentar($c, false))->all());
    }

    public function store(Request $request): JsonResponse
    {
        $datos = $this->validar($request, true);
        $nivel = Nivel::where('codigo', $datos['nivel_codigo'])->firstOrFail();

        $cuento = DB::transaction(function () use ($datos, $nivel, $request) {
            $cuento = Cuento::create(Arr::except($datos, ['nivel_codigo', 'temas']) + [
                'nivel_id' => $nivel->id,
                'autor_id' => $request->user()->getKey(),
            ]);
            $cuento->temas()->sync($datos['temas'] ?? []);
            $this->registrar($request, 'cuento.crear', $cuento);

            return $cuento;
        });

        return response()->json($this->presentar($this->cargar($cuento->id)), 201);
    }

    public function update(Request $request, string $cuento): JsonResponse
    {
        $usuario = $request->user();
        $this->visible($usuario, $cuento);
        $datos = $this->validar($request, false);
        $this->exigirAutoraOAdmin($usuario, $cuento);

        DB::transaction(function () use ($cuento, $datos, $request) {
            $modelo = Cuento::lockForUpdate()->findOrFail($cuento);
            $this->exigirEstado($modelo, 'borrador', 'Solo se puede editar un cuento en borrador.');
            if (isset($datos['nivel_codigo'])) {
                $datos['nivel_id'] = Nivel::where('codigo', $datos['nivel_codigo'])->firstOrFail()->id;
            }
            $modelo->update(Arr::except($datos, ['nivel_codigo', 'temas']));
            if (array_key_exists('temas', $datos)) {
                $modelo->temas()->sync($datos['temas']);
            }
            $this->registrar($request, 'cuento.editar', $modelo);
        });

        return response()->json($this->presentar($this->cargar($cuento)));
    }

    public function destroy(Request $request, string $cuento): Response
    {
        $usuario = $request->user();
        $this->visible($usuario, $cuento);
        $this->exigirAutoraOAdmin($usuario, $cuento);

        DB::transaction(function () use ($cuento, $request) {
            $modelo = Cuento::lockForUpdate()->findOrFail($cuento);
            $this->exigirEstado($modelo, 'borrador', 'Solo se puede borrar un cuento en borrador.');
            $modelo->delete();
            $this->registrar($request, 'cuento.borrar', $modelo);
        });

        return response()->noContent();
    }

    public function enviar(Request $request, string $cuento): JsonResponse
    {
        $usuario = $request->user();
        $this->visible($usuario, $cuento);
        $this->exigirAutoraOAdmin($usuario, $cuento);

        $this->cambiarEstado($request, $cuento, 'borrador', 'en_revision', 'cuento.enviar', 'Este cuento ya no está en borrador. Actualiza la lista.');

        return response()->json($this->presentar($this->cargar($cuento)));
    }

    public function aprobar(Request $request, string $cuento): JsonResponse
    {
        $usuario = $request->user();
        $this->visible($usuario, $cuento);
        $this->exigirRevisora($usuario, $cuento);

        $this->cambiarEstado($request, $cuento, 'en_revision', 'publicado', 'cuento.aprobar', 'Este cuento ya no está en revisión. Actualiza la lista.');

        return response()->json($this->presentar($this->cargar($cuento)));
    }

    public function devolver(Request $request, string $cuento): JsonResponse
    {
        $usuario = $request->user();
        $this->visible($usuario, $cuento);
        $request->merge(['observacion' => is_string($request->input('observacion')) ? trim($request->input('observacion')) : $request->input('observacion')]);
        $datos = $request->validate(['observacion' => ['required', 'string', 'max:1000']], [
            'observacion.required' => 'Escribe qué hay que corregir.',
            'observacion.string' => 'Escribe qué hay que corregir.',
            'observacion.max' => 'La observación no puede pasar de 1000 caracteres.',
        ]);
        $this->exigirRevisora($usuario, $cuento);

        $this->cambiarEstado($request, $cuento, 'en_revision', 'borrador', 'cuento.devolver', 'Este cuento ya no está en revisión. Actualiza la lista.', $datos['observacion']);

        return response()->json($this->presentar($this->cargar($cuento)));
    }

    /** Un cuento publicado vuelve a borrador para poder editarlo (y se revisa de nuevo). */
    public function editar(Request $request, string $cuento): JsonResponse
    {
        $usuario = $request->user();
        $this->visible($usuario, $cuento);
        $this->exigirAutoraOAdmin($usuario, $cuento);

        $this->cambiarEstado($request, $cuento, 'publicado', 'borrador', 'cuento.reabrir_edicion', 'Este cuento ya no está publicado. Actualiza la lista.');

        return response()->json($this->presentar($this->cargar($cuento)));
    }

    /**
     * Registra la validación dentro de una transacción con el cuento bloqueado. El trigger de la base
     * de datos es quien cambia `cuentos.estado`.
     */
    private function cambiarEstado(Request $request, string $cuento, string $desde, string $hacia, string $accion, string $mensaje, ?string $observacion = null): void
    {
        DB::transaction(function () use ($request, $cuento, $desde, $hacia, $accion, $mensaje, $observacion) {
            $modelo = Cuento::lockForUpdate()->findOrFail($cuento);
            $this->exigirEstado($modelo, $desde, $mensaje);
            Validacion::create([
                'cuento_id' => $modelo->id,
                'usuario_id' => $request->user()->getKey(),
                'estado_anterior' => $desde,
                'estado_nuevo' => $hacia,
                'observacion' => $observacion,
            ]);
            $this->registrar($request, $accion, $modelo);
        });
    }

    private function exigirEstado(Cuento $cuento, string $estado, string $mensaje): void
    {
        if ($cuento->estado !== $estado) {
            throw ValidationException::withMessages(['estado' => $mensaje]);
        }
    }

    /**
     * Lo que la usuaria alcanza a ver: el admin todo; la docente lo suyo, lo publicado y, si revisa, lo que está en revisión.
     *
     * @return Builder<Cuento>
     */
    private function visiblesPara(User $usuario): Builder
    {
        $consulta = Cuento::query();
        if ($usuario->rol === 'admin') {
            return $consulta;
        }

        return $consulta->where(function (Builder $q) use ($usuario) {
            $q->where('cuentos.autor_id', $usuario->getKey())->orWhere('cuentos.estado', 'publicado');
            if ($usuario->revisa_cuentos) {
                $q->orWhere('cuentos.estado', 'en_revision');
            }
        });
    }

    /** Un cuento que no se puede ver responde 404, como si no existiera. */
    private function visible(User $usuario, string $id): Cuento
    {
        return $this->visiblesPara($usuario)->where('cuentos.id', $id)->firstOrFail();
    }

    private function exigirAutoraOAdmin(User $usuario, string $id): void
    {
        $autorId = Cuento::where('id', $id)->value('autor_id');
        if ($usuario->rol !== 'admin' && $autorId !== $usuario->getKey()) {
            abort(403, 'Solo la autora del cuento o el admin pueden hacerlo.');
        }
    }

    private function exigirRevisora(User $usuario, string $id): void
    {
        if (Cuento::where('id', $id)->value('autor_id') === $usuario->getKey()) {
            abort(403, 'No puedes aprobar tu propio cuento: lo revisa otra docente o el admin.');
        }
        if ($usuario->rol !== 'admin' && ! $usuario->revisa_cuentos) {
            abort(403, 'No tienes permiso para revisar cuentos.');
        }
    }

    private function cargar(string $id): Cuento
    {
        return Cuento::with(['autor:id,nombre', 'nivel:id,codigo', 'temas:id,nombre', 'ultimaValidacion'])->findOrFail($id);
    }

    /** @return array<string, mixed> */
    private function validar(Request $request, bool $creando): array
    {
        $obligatorio = $creando ? 'required' : 'sometimes';
        if (is_string($request->input('titulo'))) {
            $request->merge(['titulo' => trim($request->input('titulo'))]);
        }

        $datos = $request->validate([
            'nivel_codigo' => [$obligatorio, 'string', Rule::exists('niveles', 'codigo')],
            'tipo' => ['sometimes', Rule::in(['cuento', 'actividad'])],
            'temas' => ['sometimes', 'array', 'max:3'],
            'temas.*' => ['string', 'distinct', Rule::exists('temas', 'id')],
            'titulo' => [$obligatorio, 'string', 'max:120'],
            'descripcion' => ['nullable', 'string'],
            'orden' => ['nullable', 'integer', 'min:1', 'max:32767'],
            'contenido' => [$obligatorio, 'array'],
            'contenido.paginas' => ['required_with:contenido', 'array', 'max:60'],
            'contenido.paginas.*' => ['array'],
            'contenido.paginas.*.textoCompleto' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'contenido.paginas.*.palabras' => ['sometimes', 'array', 'max:40'],
            'contenido.paginas.*.palabras.*' => ['array'],
            'contenido.paginas.*.palabras.*.texto' => ['sometimes', 'nullable', 'string', 'max:100'],
            'contenido.paginas.*.palabras.*.clave' => ['sometimes', 'nullable', 'string', 'max:100'],
            'contenido.paginas.*.palabras.*.silabas' => ['sometimes', 'array', 'max:10'],
            'contenido.paginas.*.palabras.*.silabas.*' => ['array'],
            'contenido.paginas.*.palabras.*.silabas.*.texto' => ['sometimes', 'nullable', 'string', 'max:20'],
            // Solo archivos de la app, de ARASAAC o dibujos guardados (data:image): las tablets no deben pedir nada a terceros.
            'contenido.portadaUrl' => ['nullable', 'string', 'max:150000', 'regex:'.self::URL_IMAGEN],
            'contenido.paginas.*.imagenPaginaUrl' => ['nullable', 'string', 'max:150000', 'regex:'.self::URL_IMAGEN],
            'contenido.paginas.*.audioPaginaUrl' => ['nullable', 'string', 'max:2048', 'regex:'.self::URL_AUDIO],
            'contenido.paginas.*.palabras.*.pictogramaUrl' => ['nullable', 'string', 'max:150000', 'regex:'.self::URL_IMAGEN],
            'contenido.paginas.*.palabras.*.audioUrl' => ['nullable', 'string', 'max:2048', 'regex:'.self::URL_AUDIO],
            'contenido.paginas.*.palabras.*.silabas.*.audioUrl' => ['nullable', 'string', 'max:2048', 'regex:'.self::URL_AUDIO],
        ], [
            'nivel_codigo.required' => 'Elige el nivel.',
            'nivel_codigo.exists' => 'El nivel elegido no existe.',
            'tipo.in' => 'El tipo debe ser cuento o actividad.',
            'temas.array' => 'Los temas no son válidos.',
            'temas.max' => 'Elige hasta 3 temas.',
            'temas.*.exists' => 'Uno de los temas elegidos no existe.',
            'temas.*.distinct' => 'No repitas un tema.',
            'temas.*.string' => 'Los temas no son válidos.',
            'titulo.required' => 'Escribe el título.',
            'titulo.max' => 'El título no puede pasar de 120 caracteres.',
            'orden.integer' => 'El orden debe ser un número.',
            'orden.min' => 'El orden debe ser 1 o más.',
            'contenido.required' => 'El cuento necesita su contenido.',
            'contenido.array' => 'El contenido del cuento no es válido.',
            'contenido.paginas.required_with' => 'El cuento necesita sus páginas.',
            'contenido.paginas.array' => 'Las páginas del cuento no son válidas.',
            'contenido.paginas.*.array' => 'Las páginas del cuento no son válidas.',
            'contenido.paginas.*.palabras.*.array' => 'Las palabras del cuento no son válidas.',
            'contenido.portadaUrl.max' => 'La dirección de la portada es demasiado larga.',
            'contenido.paginas.max' => 'El cuento no puede tener más de 60 páginas.',
            'contenido.paginas.*.palabras.max' => 'Una página no puede tener más de 40 palabras.',
            'contenido.*.regex' => 'Las imágenes y audios deben ser de la app o de ARASAAC.',
        ]);

        if (isset($datos['titulo']) && $datos['titulo'] === '') {
            throw ValidationException::withMessages(['titulo' => 'Escribe el título.']);
        }
        if (isset($datos['contenido'])) {
            // Se guarda la entrada ya validada, solo con las claves conocidas de cada página, palabra y sílaba.
            $datos['contenido'] = $this->limpiarContenido((array) $request->input('contenido'));
        }

        return $datos;
    }

    /**
     * @param  array<string, mixed>  $contenido
     * @return array<string, mixed>
     */
    private function limpiarContenido(array $contenido): array
    {
        $solo = fn (array $a, array $claves) => array_filter(Arr::only($a, $claves), fn ($v) => $v !== null);
        $silaba = fn (array $s) => $solo($s, ['texto', 'audioUrl']);
        $palabra = function (array $p) use ($solo, $silaba) {
            $limpia = $solo($p, ['texto', 'clave', 'pictogramaUrl', 'audioUrl']);
            if (isset($p['silabas'])) {
                $limpia['silabas'] = array_map($silaba, array_values($p['silabas']));
            }

            return $limpia;
        };
        $pagina = function (array $p) use ($solo, $palabra) {
            $limpia = $solo($p, ['numeroPagina', 'textoCompleto', 'audioPaginaUrl', 'imagenPaginaUrl']);
            $limpia['palabras'] = array_map($palabra, array_values($p['palabras'] ?? []));

            return $limpia;
        };

        return [
            'paginas' => array_map($pagina, array_values($contenido['paginas'] ?? [])),
            ...(isset($contenido['portadaUrl']) ? ['portadaUrl' => $contenido['portadaUrl']] : []),
        ];
    }

    /** @return array<string, mixed> */
    private function presentar(Cuento $c, bool $privado = true): array
    {
        $datos = [
            'id' => $c->id,
            'clave_app' => $c->clave_app,
            'nivel_codigo' => $c->nivel->codigo,
            'tipo' => $c->tipo,
            'titulo' => $c->titulo,
            'descripcion' => $c->descripcion,
            'orden' => $c->orden,
            'estado' => $c->estado,
            'temas' => $c->temas->map(fn ($t) => ['id' => $t->id, 'nombre' => $t->nombre])->all(),
            'contenido' => $c->contenido,
        ];
        if ($privado) {
            $ultima = $c->ultimaValidacion;
            $datos['autor'] = ['id' => $c->autor->id, 'nombre' => $c->autor->nombre];
            $datos['comentario_revision'] = $c->estado === 'borrador' && $ultima
                && $ultima->estado_anterior === 'en_revision' && $ultima->estado_nuevo === 'borrador'
                ? $ultima->observacion : null;
        }

        return $datos + [
            'creado' => $c->created_at?->toIso8601String(),
            'actualizado' => $c->updated_at?->toIso8601String(),
        ];
    }

    private function registrar(Request $request, string $accion, Cuento $cuento): void
    {
        DB::table('audit_logs')->insert([
            'id' => (string) Str::ulid(),
            'usuario_id' => $request->user()->getKey(),
            'accion' => $accion,
            'ip' => $request->ip(),
            'detalle' => json_encode(['cuento_id' => $cuento->id]),
        ]);
    }
}
