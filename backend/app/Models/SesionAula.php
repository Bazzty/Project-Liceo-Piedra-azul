<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * Clase abierta por la docente: agenda «Primero – Después» y ventana en la que los niños entran en el liceo.
 *
 * @property Carbon $inicio_at
 * @property Carbon $expira_at
 * @property Carbon|null $cerrada_at
 */
class SesionAula extends Model
{
    use HasUlids;

    public $timestamps = false;

    protected $table = 'sesiones_aula';

    protected $fillable = ['curso_id', 'abierta_por', 'agenda_primero', 'agenda_despues', 'inicio_at', 'expira_at', 'cerrada_at'];

    protected function casts(): array
    {
        return ['inicio_at' => 'datetime', 'expira_at' => 'datetime', 'cerrada_at' => 'datetime'];
    }

    /** @return BelongsTo<Curso, $this> */
    public function curso(): BelongsTo
    {
        return $this->belongsTo(Curso::class);
    }

    /** @return HasMany<Ingreso, $this> */
    public function ingresos(): HasMany
    {
        return $this->hasMany(Ingreso::class, 'sesion_aula_id');
    }

    /** Vigente: ni cerrada ni vencida. */
    public function vigente(): bool
    {
        return $this->cerrada_at === null && $this->expira_at->isFuture();
    }

    /**
     * @param  Builder<SesionAula>  $consulta
     * @return Builder<SesionAula>
     */
    public function scopeVigentes(Builder $consulta): Builder
    {
        return $consulta->whereNull('cerrada_at')->where('expira_at', '>', now());
    }
}
