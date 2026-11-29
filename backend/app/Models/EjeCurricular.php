<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class EjeCurricular extends Model
{
    protected $table = 'ejes_curriculares';

    public $incrementing = false;

    protected $keyType = 'string';

    protected $fillable = ['eje', 'oa', 'texto', 'verificado', 'niveles', 'juegos', 'editado_por'];

    protected function casts(): array
    {
        return ['verificado' => 'boolean', 'niveles' => 'array', 'juegos' => 'array'];
    }
}
