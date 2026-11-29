<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Curso extends Model
{
    use HasUlids;

    protected $table = 'cursos';

    protected $fillable = ['nombre', 'anio', 'docente_id'];

    public function docente(): BelongsTo
    {
        return $this->belongsTo(User::class, 'docente_id');
    }

    public function estudiantes(): HasMany
    {
        return $this->hasMany(Estudiante::class);
    }

    public function periodos(): HasMany
    {
        return $this->hasMany(Periodo::class);
    }

    public function fechas(): HasMany
    {
        return $this->hasMany(FechaCurso::class);
    }

    /** La docente alcanza solo sus cursos; admin y revisor, todos. */
    public static function visiblesPara(User $usuario): Builder
    {
        $consulta = static::query();
        if ($usuario->rol === 'docente') {
            $consulta->where('docente_id', $usuario->getKey());
        }

        return $consulta;
    }

    /** El curso del año en curso de una docente; se crea la primera vez que agrega un estudiante. */
    public static function delAnioPara(User $docente): self
    {
        $anio = (int) now()->year;
        $curso = static::where('docente_id', $docente->getKey())->where('anio', $anio)->oldest()->first();
        if ($curso) {
            return $curso;
        }

        // El nombre es único por año: si ya lo usa otra docente, se distingue con el suyo.
        $nombre = trim((string) config('app.nombre_curso')) ?: 'Curso de '.$docente->nombre;
        if (static::where('nombre', $nombre)->where('anio', $anio)->exists()) {
            $nombre = $nombre.' · '.$docente->nombre;
        }

        return static::create(['nombre' => mb_substr($nombre, 0, 60), 'anio' => $anio, 'docente_id' => $docente->getKey()]);
    }
}
