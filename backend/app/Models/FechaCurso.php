<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * @property Carbon $fecha
 */
class FechaCurso extends Model
{
    use HasUlids;

    protected $table = 'fechas_curso';

    protected $fillable = ['curso_id', 'fecha', 'hora', 'titulo'];

    protected function casts(): array
    {
        return ['fecha' => 'date:Y-m-d'];
    }
}
