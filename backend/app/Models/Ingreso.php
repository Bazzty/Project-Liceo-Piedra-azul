<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Cada vez que un niño entra (en casa con su tarjeta, o en el liceo dentro de una sesión de aula). */
class Ingreso extends Model
{
    use HasUlids;

    public $timestamps = false;

    protected $table = 'ingresos';

    protected $fillable = ['estudiante_id', 'lugar', 'sesion_aula_id', 'inicio_at', 'fin_at'];

    protected function casts(): array
    {
        return ['inicio_at' => 'datetime', 'fin_at' => 'datetime'];
    }

    /** @return BelongsTo<Estudiante, $this> */
    public function estudiante(): BelongsTo
    {
        return $this->belongsTo(Estudiante::class);
    }

    /** @return BelongsTo<SesionAula, $this> */
    public function sesionAula(): BelongsTo
    {
        return $this->belongsTo(SesionAula::class);
    }
}
