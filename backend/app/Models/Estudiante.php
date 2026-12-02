<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\HasApiTokens;

/**
 * Datos mínimos de un menor: nombre e inicial del apellido. El código de acceso solo se guarda como HMAC.
 *
 * @property Carbon|null $bloqueado_hasta
 */
class Estudiante extends Model
{
    use HasApiTokens, HasUlids;

    protected $table = 'estudiantes';

    protected $fillable = ['curso_id', 'nombre', 'inicial_apellido', 'tema_visual', 'personaje', 'voz', 'calma', 'nota_docente', 'activo'];

    protected $hidden = ['codigo_acceso_hash', 'intentos_fallidos', 'bloqueado_hasta', 'nota_docente'];

    protected function casts(): array
    {
        return ['activo' => 'boolean', 'bloqueado_hasta' => 'datetime', 'osito' => 'array', 'calma' => 'array'];
    }

    public function curso(): BelongsTo
    {
        return $this->belongsTo(Curso::class);
    }

    public static function claveDeCodigoConfigurada(): bool
    {
        return filled(config('app.codigo_acceso_clave'));
    }

    /** HMAC-SHA256 del código de la tarjeta: determinista, para buscar al niño solo con su código. */
    public static function hashDeCodigo(string $codigo): string
    {
        return hash_hmac('sha256', $codigo, (string) config('app.codigo_acceso_clave'));
    }

    /** Datos mínimos que ve la app del alumno. @return array<string, mixed> */
    public function paraAlumno(): array
    {
        return [
            'id' => $this->id,
            'nombre' => $this->nombre,
            'inicial_apellido' => $this->inicial_apellido,
            'curso_id' => $this->curso_id,
            'tema_visual' => $this->tema_visual,
            'personaje' => $this->personaje,
            'voz' => $this->voz,
            'osito' => $this->osito,
            'calma' => $this->calma,
            'apoyos' => $this->apoyosActivos(),
        ];
    }

    /** Apoyos activos como flags {vozLenta: true}. Sin motivos: eso es solo para el personal. @return array<string, bool> */
    public function apoyosActivos(): array
    {
        return DB::table('estudiante_apoyos')->where('estudiante_id', $this->id)->pluck('apoyo')
            ->mapWithKeys(fn ($a) => [$a => true])->all();
    }
}
