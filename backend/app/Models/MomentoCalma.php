<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;

/** Un momento en la zona de calma. */
class MomentoCalma extends Model
{
    use HasUlids;

    public $timestamps = false;

    protected $table = 'momentos_calma';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['ocurrido_at' => 'datetime'];
    }
}
