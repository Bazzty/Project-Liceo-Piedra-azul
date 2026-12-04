<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Cada vez que un niño entra con su tarjeta. */
class Ingreso extends Model
{
    use HasUlids;

    public $timestamps = false;

    protected $table = 'ingresos';

    protected $fillable = ['estudiante_id', 'lugar', 'inicio_at', 'fin_at'];

    protected function casts(): array
    {
        return ['inicio_at' => 'datetime', 'fin_at' => 'datetime'];
    }

    /** @return BelongsTo<Estudiante, $this> */
    public function estudiante(): BelongsTo
    {
        return $this->belongsTo(Estudiante::class);
    }
}
