<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;

class AutenticacionController extends Controller
{
    public function login(Request $request): JsonResponse
    {
        $datos = $request->validate(['email' => ['required', 'email'], 'password' => ['required', 'string']]);

        $usuario = User::where('email', mb_strtolower(trim($datos['email'])))->first();

        // Un solo cálculo de hash en ambos caminos: así tampoco el tiempo de respuesta delata qué correos tienen cuenta.
        // Se hashea un valor fijo: bcrypt rechaza la clave recibida si trae un NUL y ese error también lo delataría.
        $claveCorrecta = false;
        if ($usuario instanceof User) {
            $claveCorrecta = Hash::check($datos['password'], $usuario->password);
        } else {
            Hash::make('correo-sin-cuenta');
        }

        // Mismo mensaje para correo desconocido, clave errónea o cuenta inactiva: no se revela cuál fue.
        if (! $usuario || ! $usuario->activo || ! $claveCorrecta) {
            return response()->json(['message' => 'Correo o contraseña incorrectos.'], 401);
        }

        // Cada ingreso crea un token de 12 h: los vencidos de esta docente se borran aquí en vez de acumularse.
        $usuario->tokens()->where('expires_at', '<', now())->delete();

        return response()->json([
            'token' => $usuario->createToken('panel-docente', expiresAt: now()->addHours(12))->plainTextToken,
            'usuario' => $this->presentar($usuario),
        ]);
    }

    /** Quién es la dueña del token: sirve para retomar el panel tras recargar la página. */
    public function yo(Request $request): JsonResponse
    {
        return response()->json($this->presentar($request->user()));
    }

    /** @return array<string, mixed> */
    private function presentar(User $usuario): array
    {
        return ['id' => $usuario->id, 'nombre' => $usuario->nombre, 'email' => $usuario->email, 'rol' => $usuario->rol, 'debe_cambiar_clave' => (bool) $usuario->debe_cambiar_clave, 'revisa_cuentos' => (bool) $usuario->revisa_cuentos];
    }

    public function cambiarClave(Request $request): JsonResponse
    {
        $datos = $request->validate([
            'actual' => ['required', 'string'],
            'nueva' => ['required', 'string', 'min:10', 'different:actual', 'confirmed'],
        ], [
            'nueva.min' => 'La contraseña nueva debe tener al menos 10 caracteres.',
            'nueva.different' => 'La contraseña nueva debe ser distinta de la actual.',
            'nueva.confirmed' => 'La confirmación no coincide con la contraseña nueva.',
        ]);

        $usuario = $request->user();

        if (! Hash::check($datos['actual'], $usuario->password)) {
            return response()->json([
                'message' => 'La contraseña actual no es correcta.',
                'errors' => ['actual' => ['La contraseña actual no es correcta.']],
            ], 422);
        }

        $usuario->forceFill(['password' => $datos['nueva'], 'debe_cambiar_clave' => false])->save();

        // Si alguien más tenía la clave anterior, sus sesiones dejan de valer; la de quien la cambia sigue.
        $usuario->tokens()->where('id', '!=', $usuario->currentAccessToken()->getKey())->delete();

        return response()->json(status: 204);
    }

    public function logout(Request $request): JsonResponse
    {
        $request->user()?->currentAccessToken()->delete();

        return response()->json(status: 204);
    }
}
