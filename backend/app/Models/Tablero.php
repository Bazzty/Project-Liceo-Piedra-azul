<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Un tablero de comunicación: el principal (de la plantilla o de un niño) o una de sus carpetas. */
class Tablero extends Model
{
    use HasUlids;

    protected $table = 'tableros';

    protected $fillable = ['nombre', 'es_principal', 'principal_id', 'es_plantilla', 'es_general', 'estudiante_id', 'copiado_de_id', 'volver_al_elegir', 'creado_por'];

    protected function casts(): array
    {
        return ['es_principal' => 'boolean', 'es_plantilla' => 'boolean', 'es_general' => 'boolean', 'volver_al_elegir' => 'boolean'];
    }

    /** @return HasMany<TableroCelda, $this> */
    public function celdas(): HasMany
    {
        return $this->hasMany(TableroCelda::class, 'tablero_id')->orderBy('orden');
    }

    /** @return HasMany<Tablero, $this> */
    public function carpetas(): HasMany
    {
        return $this->hasMany(self::class, 'principal_id');
    }
}
