<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;

/** Una lectura de un niño dentro de un ingreso. */
class Lectura extends Model
{
    use HasUlids;

    public $timestamps = false;

    protected $table = 'lecturas';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['ocurrido_at' => 'datetime'];
    }
}
