<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\DB;

/**
 * @property array<int, string> $unidades_abiertas
 */
class Curso extends Model
{
    use HasUlids;

    protected $table = 'cursos';

    protected $fillable = ['nombre', 'anio', 'docente_id', 'unidades_abiertas'];

    /** @return array<string, string> */
    protected function casts(): array
    {
        return ['unidades_abiertas' => 'array'];
    }

    /** Un curso recién creado trae la columna con su valor por defecto de la base. */
    protected $attributes = ['unidades_abiertas' => '["u1"]'];

    /**
     * Titular: quien creó el curso.
     *
     * @return BelongsTo<User, $this>
     */
    public function docente(): BelongsTo
    {
        return $this->belongsTo(User::class, 'docente_id');
    }

    /**
     * Todas las docentes asignadas (incluida la titular, salvo que el admin la quite).
     *
     * @return BelongsToMany<User, $this>
     */
    public function docentes(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'curso_docente', 'curso_id', 'usuario_id');
    }

    protected static function booted(): void
    {
        // Quien crea el curso queda asignada a él.
        static::created(fn (Curso $curso) => $curso->docentes()->syncWithoutDetaching([$curso->docente_id]));
    }

    /** @return HasMany<Estudiante, $this> */
    public function estudiantes(): HasMany
    {
        return $this->hasMany(Estudiante::class);
    }

    /** @return HasMany<Periodo, $this> */
    public function periodos(): HasMany
    {
        return $this->hasMany(Periodo::class);
    }

    /** @return HasMany<FechaCurso, $this> */
    public function fechas(): HasMany
    {
        return $this->hasMany(FechaCurso::class);
    }

    /**
     * La docente alcanza solo sus cursos; el admin, todos.
     *
     * @return Builder<Curso>
     */
    public static function visiblesPara(User $usuario): Builder
    {
        $consulta = self::query();
        if ($usuario->rol === 'docente') {
            $consulta->whereIn('id', DB::table('curso_docente')->where('usuario_id', $usuario->getKey())->select('curso_id'));
        }

        return $consulta;
    }

    /** El curso del año en curso de una docente; se crea la primera vez que agrega un estudiante. */
    public static function delAnioPara(User $docente): self
    {
        $anio = (int) now()->year;
        $propios = $docente->rol === 'docente' ? static::visiblesPara($docente) : static::where('docente_id', $docente->getKey());
        $curso = $propios->where('anio', $anio)->oldest()->first();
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
