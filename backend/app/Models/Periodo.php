<?php

namespace App\Models;

use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property Carbon $inicio
 * @property Carbon $fin
 * @property Carbon|null $cerrado_en
 */
class Periodo extends Model
{
    use HasUlids;

    /** Días durante los que se puede deshacer el cierre. */
    public const DIAS_PARA_DESHACER = 7;

    protected $table = 'periodos';

    protected $fillable = ['curso_id', 'nombre', 'inicio', 'fin', 'cerrado_en'];

    protected function casts(): array
    {
        return ['inicio' => 'date:Y-m-d', 'fin' => 'date:Y-m-d', 'cerrado_en' => 'datetime'];
    }

    /** Hasta cuándo se puede deshacer el cierre; null si está abierto o ya pasó el plazo. */
    public function reabribleHasta(): ?CarbonInterface
    {
        $limite = $this->cerrado_en?->copy()->addDays(self::DIAS_PARA_DESHACER);

        return $limite?->isFuture() ? $limite : null;
    }

    public function curso(): BelongsTo
    {
        return $this->belongsTo(Curso::class);
    }
}
