<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/** Cuentas del personal. Solo el admin; no hay borrado: una cuenta se desactiva y su historial queda. */
class UsuarioController extends Controller
{
    public function index(): JsonResponse
    {
        return response()->json(User::with('cursos:id')->where('email', '!=', User::EMAIL_SISTEMA)->orderBy('nombre')->get()->map(fn (User $u) => $this->presentar($u))->all());
    }

    public function store(Request $request): JsonResponse
    {
        // Se normaliza antes de validar: así «Ana@X.cl» choca con «ana@x.cl» en vez de pasar la regla de unicidad.
        $request->merge([
            'nombre' => is_string($request->input('nombre')) ? trim($request->input('nombre')) : $request->input('nombre'),
            'email' => is_string($request->input('email')) ? mb_strtolower(trim($request->input('email'))) : $request->input('email'),
        ]);

        $datos = $request->validate([
            'nombre' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email', 'max:255', 'unique:usuarios,email'],
            'rol' => ['sometimes', 'in:docente'],
            'revisa_cuentos' => ['sometimes', 'boolean'],
        ], [
            'nombre.required' => 'Escribe el nombre.',
            'nombre.max' => 'El nombre no puede pasar de 120 caracteres.',
            'email.required' => 'Escribe el correo.',
            'email.email' => 'Escribe un correo válido.',
            'email.unique' => 'Ya existe una cuenta con ese correo.',
            'rol.in' => 'Solo se pueden crear cuentas de docente.',
            'revisa_cuentos.boolean' => 'El permiso de revisar cuentos no es válido.',
        ]);

        $clave = Str::password(14, symbols: false);

        $usuario = DB::transaction(function () use ($datos, $clave, $request) {
            $usuario = User::create([...$datos, 'rol' => 'docente', 'password' => $clave, 'activo' => true, 'debe_cambiar_clave' => true]);
            $this->registrar($request, 'usuario.crear', $usuario, ['rol' => $usuario->rol, 'revisa_cuentos' => $usuario->revisa_cuentos]);

            return $usuario;
        });

        return response()->json(['usuario' => $this->presentar($usuario), 'clave' => $clave], 201);
    }

    public function restablecerClave(Request $request, User $usuario): JsonResponse
    {
        // El autor de los contenidos de la app no es una cuenta: no se activa ni se le da clave.
        abort_if($usuario->email === User::EMAIL_SISTEMA, 404);

        // La propia clave se cambia en «Cambiar contraseña»: restablecerla aquí cerraría la sesión en curso.
        if ($usuario->is($request->user())) {
            throw ValidationException::withMessages(['usuario' => 'Para tu propia cuenta usa «Cambiar contraseña».']);
        }

        $clave = Str::password(14, symbols: false);

        DB::transaction(function () use ($usuario, $clave, $request) {
            $usuario->forceFill(['password' => $clave, 'debe_cambiar_clave' => true])->save();
            $usuario->tokens()->delete();
            $this->registrar($request, 'usuario.restablecer_clave', $usuario);
        });

        return response()->json(['usuario' => $this->presentar($usuario), 'clave' => $clave]);
    }

    public function update(Request $request, User $usuario): JsonResponse
    {
        // El autor de los contenidos de la app no es una cuenta: no se activa ni se le da clave.
        abort_if($usuario->email === User::EMAIL_SISTEMA, 404);

        $datos = $request->validate([
            'activo' => ['required_without:revisa_cuentos', 'boolean'],
            'revisa_cuentos' => ['sometimes', 'boolean'],
        ], [
            'activo.required_without' => 'Indica si la cuenta queda activa.',
            'activo.boolean' => 'El valor de activo no es válido.',
            'revisa_cuentos.boolean' => 'El permiso de revisar cuentos no es válido.',
        ]);
        $activo = array_key_exists('activo', $datos) ? (bool) $datos['activo'] : $usuario->activo;
        $revisa = array_key_exists('revisa_cuentos', $datos) ? (bool) $datos['revisa_cuentos'] : $usuario->revisa_cuentos;

        if ($revisa && $usuario->rol === 'admin') {
            throw ValidationException::withMessages(['revisa_cuentos' => 'El administrador ya puede revisar cuentos: el permiso es solo para docentes.']);
        }

        if (! $activo) {
            if ($usuario->is($request->user())) {
                throw ValidationException::withMessages(['activo' => 'No puedes desactivar tu propia cuenta.']);
            }

            $otrosAdmins = User::where('rol', 'admin')->where('activo', true)->whereKeyNot($usuario->getKey())->exists();
            if ($usuario->rol === 'admin' && ! $otrosAdmins) {
                throw ValidationException::withMessages(['activo' => 'No puedes desactivar al último administrador activo.']);
            }
        }

        $cambiaActivo = $activo !== $usuario->activo;
        $cambiaPermiso = $revisa !== $usuario->revisa_cuentos;

        $sinDocente = DB::transaction(function () use ($usuario, $activo, $revisa, $cambiaActivo, $cambiaPermiso, $request) {
            // Se vuelve a comprobar con los admins bloqueados: dos admins no pueden desactivarse a la vez y dejar ninguno.
            if (! $activo && $usuario->rol === 'admin'
                && User::where('rol', 'admin')->where('activo', true)->whereKeyNot($usuario->getKey())->lockForUpdate()->value('id') === null) {
                throw ValidationException::withMessages(['activo' => 'No puedes desactivar al último administrador activo.']);
            }
            $usuario->update(['activo' => $activo, 'revisa_cuentos' => $revisa]);
            if (! $activo) {
                $usuario->tokens()->delete();
            }
            // Se mantiene el registro de activar/desactivar aun si el valor ya era ese (comportamiento previo).
            if ($cambiaActivo || ! $cambiaPermiso) {
                $this->registrar($request, $activo ? 'usuario.activar' : 'usuario.desactivar', $usuario);
            }
            if ($cambiaPermiso) {
                $this->registrar($request, 'usuario.permiso_revision', $usuario, ['revisa_cuentos' => $revisa]);
            }

            // Cursos que quedan sin ninguna docente activa: se avisa para que no queden olvidados.
            return ! $activo && $cambiaActivo
                ? DB::table('cursos')
                    ->whereIn('id', DB::table('curso_docente')->where('usuario_id', $usuario->getKey())->select('curso_id'))
                    ->whereNotExists(fn ($q) => $q->from('curso_docente')
                        ->join('usuarios', 'usuarios.id', '=', 'curso_docente.usuario_id')
                        ->whereColumn('curso_docente.curso_id', 'cursos.id')
                        ->where('usuarios.activo', true))
                    ->orderBy('nombre')->pluck('nombre')->all()
                : [];
        });

        return response()->json([...$this->presentar($usuario), 'cursos_sin_docente' => $sinDocente]);
    }

    /** @return array<string, mixed> */
    private function presentar(User $u): array
    {
        return [
            'id' => $u->id,
            'nombre' => $u->nombre,
            'email' => $u->email,
            'rol' => $u->rol,
            'activo' => $u->activo,
            'revisa_cuentos' => (bool) $u->revisa_cuentos,
            'debe_cambiar_clave' => $u->debe_cambiar_clave,
            // El admin ve todos los cursos: no se le asignan.
            'curso_ids' => $u->rol === 'docente' ? $u->cursos->pluck('id')->sort()->values()->all() : [],
        ];
    }

    /** Deja a la cuenta exactamente con estos cursos (varias docentes pueden compartir un curso). */
    public function asignarCursos(Request $request, User $usuario): JsonResponse
    {
        // El autor de los contenidos de la app no es una cuenta: no se activa ni se le da clave.
        abort_if($usuario->email === User::EMAIL_SISTEMA, 404);

        $datos = $request->validate([
            'curso_ids' => ['present', 'array', 'max:50'],
            'curso_ids.*' => ['string', 'distinct', 'exists:cursos,id'],
        ], [
            'curso_ids.present' => 'Indica los cursos de la cuenta.',
            'curso_ids.array' => 'La lista de cursos no es válida.',
            'curso_ids.*.exists' => 'Uno de los cursos no existe.',
        ]);

        if ($usuario->rol !== 'docente') {
            throw ValidationException::withMessages(['curso_ids' => 'El administrador ya ve todos los cursos: solo se asignan a docentes.']);
        }
        if (! $usuario->activo) {
            throw ValidationException::withMessages(['curso_ids' => 'Activa la cuenta antes de asignarle cursos.']);
        }

        $cambios = DB::transaction(function () use ($usuario, $datos, $request) {
            $cambios = $usuario->cursos()->sync($datos['curso_ids']);
            if ($cambios['attached'] || $cambios['detached']) {
                $this->registrar($request, 'usuario.cursos', $usuario, [
                    'agregados' => array_values($cambios['attached']),
                    'quitados' => array_values($cambios['detached']),
                ]);
            }

            return $cambios;
        });

        // Un curso que queda sin nadie asignado solo lo ve el admin: se avisa para que no quede olvidado.
        $sinDocente = $cambios['detached']
            ? DB::table('cursos')->whereIn('id', $cambios['detached'])
                ->whereNotExists(fn ($q) => $q->from('curso_docente')->whereColumn('curso_docente.curso_id', 'cursos.id'))
                ->pluck('nombre')->all()
            : [];

        return response()->json([...$this->presentar($usuario->load('cursos:id')), 'cursos_sin_docente' => $sinDocente]);
    }

    /** Deja constancia en audit_logs; la clave nunca va en el detalle. */
    private function registrar(Request $request, string $accion, User $objetivo, array $extra = []): void
    {
        DB::table('audit_logs')->insert([
            'id' => (string) Str::ulid(),
            'usuario_id' => $request->user()->getKey(),
            'accion' => $accion,
            'ip' => $request->ip(),
            'detalle' => json_encode(['usuario_id' => $objetivo->id, 'email' => $objetivo->email, ...$extra]),
        ]);
    }
}
