<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;

/** Una sesión de juegos de un cuento. */
class SesionJuego extends Model
{
    use HasUlids;

    public $timestamps = false;

    protected $table = 'sesiones_juego';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['descanso' => 'boolean', 'ocurrido_at' => 'datetime'];
    }
}
