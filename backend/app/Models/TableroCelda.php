<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class TableroCelda extends Model
{
    use HasUlids;

    protected $table = 'tablero_celdas';

    protected $fillable = ['tablero_id', 'orden', 'tipo', 'pictograma_id', 'texto_mostrado', 'texto_hablado', 'categoria_id', 'destino_tablero_id', 'es_nucleo', 'audio_path', 'audio_texto'];

    protected function casts(): array
    {
        return ['orden' => 'integer', 'es_nucleo' => 'boolean'];
    }

    /** @return BelongsTo<Pictograma, $this> */
    public function pictograma(): BelongsTo
    {
        return $this->belongsTo(Pictograma::class, 'pictograma_id');
    }

    /** @return BelongsTo<CategoriaPictograma, $this> */
    public function categoria(): BelongsTo
    {
        return $this->belongsTo(CategoriaPictograma::class, 'categoria_id');
    }
}
