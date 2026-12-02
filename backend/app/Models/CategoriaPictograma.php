<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class CategoriaPictograma extends Model
{
    use HasUlids;

    protected $table = 'categorias_pictograma';

    protected $fillable = ['clave', 'nombre', 'color', 'orden'];

    /** @return HasMany<Pictograma, $this> */
    public function pictogramas(): HasMany
    {
        return $this->hasMany(Pictograma::class, 'categoria_id');
    }
}
