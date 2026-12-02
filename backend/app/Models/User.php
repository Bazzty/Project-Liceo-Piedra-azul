<?php

namespace App\Models;

// use Illuminate\Contracts\Auth\MustVerifyEmail;
use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

/**
 * @property string $email Siempre en minúsculas (ver el mutador de abajo).
 */
class User extends Authenticatable
{
    /** Autor inactivo de los cuentos y pictogramas que trae la app (lo crea una migración). No inicia sesión. */
    public const EMAIL_SISTEMA = 'contenido-app@sistema.invalid';

    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, HasUlids, Notifiable;

    protected $table = 'usuarios';

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'nombre',
        'email',
        'password',
        'rol',
        'activo',
        'debe_cambiar_clave',
        'revisa_cuentos',
    ];

    /**
     * The attributes that should be hidden for serialization.
     *
     * @var list<string>
     */
    protected $hidden = [
        'password',
    ];

    /** La base exige el correo en minúsculas (usuarios_email_minusculas). */
    protected function email(): Attribute
    {
        return Attribute::make(set: fn (string $valor) => mb_strtolower(trim($valor)));
    }

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'password' => 'hashed',
            'activo' => 'boolean',
            'debe_cambiar_clave' => 'boolean',
            'revisa_cuentos' => 'boolean',
        ];
    }

    /** Cursos asignados a esta cuenta (los asigna el admin desde Cuentas). */
    public function cursos(): BelongsToMany
    {
        return $this->belongsToMany(Curso::class, 'curso_docente', 'usuario_id', 'curso_id');
    }
}
