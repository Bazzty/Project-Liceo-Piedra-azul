<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Support\Carbon;

/**
 * Tarea de la docente: un cuento para todo el curso o para algunos niños.
 *
 * @property Carbon|null $limite
 */
class Tarea extends Model
{
    use HasUlids;

    public $timestamps = true;

    protected $table = 'tareas';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['para_todo_el_curso' => 'boolean', 'limite' => 'date'];
    }

    /** @return BelongsTo<Curso, $this> */
    public function curso(): BelongsTo
    {
        return $this->belongsTo(Curso::class);
    }

    /** @return BelongsTo<Cuento, $this> */
    public function cuento(): BelongsTo
    {
        return $this->belongsTo(Cuento::class);
    }

    /** Destinatarios cuando no es para todo el curso. @return BelongsToMany<Estudiante, $this> */
    public function estudiantes(): BelongsToMany
    {
        return $this->belongsToMany(Estudiante::class, 'tarea_estudiante', 'tarea_id', 'estudiante_id');
    }
}
