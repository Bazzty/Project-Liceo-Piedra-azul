<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;

/** Estado actual de un niño en un cuento (una fila por par). */
class Progreso extends Model
{
    use HasUlids;

    public $timestamps = true;

    protected $table = 'progresos';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['completado' => 'boolean', 'pagina_actual' => 'integer', 'ultimo_acceso_at' => 'datetime'];
    }
}
