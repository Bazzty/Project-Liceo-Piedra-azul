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
        return response()->json(User::orderBy('nombre')->get()->map(fn (User $u) => $this->presentar($u))->all());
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
            'rol' => ['required', 'in:docente,revisor'],
        ], [
            'nombre.required' => 'Escribe el nombre.',
            'nombre.max' => 'El nombre no puede pasar de 120 caracteres.',
            'email.required' => 'Escribe el correo.',
            'email.email' => 'Escribe un correo válido.',
            'email.unique' => 'Ya existe una cuenta con ese correo.',
            'rol.required' => 'Elige un rol.',
            'rol.in' => 'El rol debe ser docente o revisor.',
        ]);

        $clave = Str::password(14, symbols: false);

        $usuario = DB::transaction(function () use ($datos, $clave, $request) {
            $usuario = User::create([...$datos, 'password' => $clave, 'activo' => true, 'debe_cambiar_clave' => true]);
            $this->registrar($request, 'usuario.crear', $usuario, ['rol' => $usuario->rol]);

            return $usuario;
        });

        return response()->json(['usuario' => $this->presentar($usuario), 'clave' => $clave], 201);
    }

    public function restablecerClave(Request $request, User $usuario): JsonResponse
    {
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
        $datos = $request->validate(['activo' => ['required', 'boolean']], [
            'activo.required' => 'Indica si la cuenta queda activa.',
            'activo.boolean' => 'El valor de activo no es válido.',
        ]);
        $activo = (bool) $datos['activo'];

        if (! $activo) {
            if ($usuario->is($request->user())) {
                throw ValidationException::withMessages(['activo' => 'No puedes desactivar tu propia cuenta.']);
            }

            $otrosAdmins = User::where('rol', 'admin')->where('activo', true)->whereKeyNot($usuario->getKey())->exists();
            if ($usuario->rol === 'admin' && ! $otrosAdmins) {
                throw ValidationException::withMessages(['activo' => 'No puedes desactivar al último administrador activo.']);
            }
        }

        DB::transaction(function () use ($usuario, $activo, $request) {
            $usuario->update(['activo' => $activo]);
            if (! $activo) {
                $usuario->tokens()->delete();
            }
            $this->registrar($request, $activo ? 'usuario.activar' : 'usuario.desactivar', $usuario);
        });

        return response()->json($this->presentar($usuario));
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
            'debe_cambiar_clave' => $u->debe_cambiar_clave,
        ];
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
