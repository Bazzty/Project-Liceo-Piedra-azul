<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Nivel extends Model
{
    use HasUlids;

    protected $table = 'niveles';

    protected $fillable = ['codigo', 'nombre', 'descripcion', 'orden'];

    public function cuentos(): HasMany
    {
        return $this->hasMany(Cuento::class);
    }
}
