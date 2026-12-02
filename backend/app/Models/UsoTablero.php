<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;

/** Una frase armada en el tablero de comunicación. */
class UsoTablero extends Model
{
    use HasUlids;

    public $timestamps = false;

    protected $table = 'usos_tablero';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['ocurrido_at' => 'datetime'];
    }
}
