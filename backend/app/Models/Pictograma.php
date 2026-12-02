<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

class Pictograma extends Model
{
    use HasUlids;

    protected $table = 'pictogramas';

    protected $fillable = ['palabra', 'categoria_id', 'origen', 'arasaac_id', 'imagen_path', 'alt_text', 'audio_path', 'subido_por', 'activo', 'clave_app'];

    protected function casts(): array
    {
        return ['activo' => 'boolean', 'arasaac_id' => 'integer'];
    }

    /** Busca por id (ULID) o por la clave que tenía el pictograma en la app. */
    public static function resolver(string $ref): ?self
    {
        return static::query()
            ->when(Str::isUlid($ref), fn ($q) => $q->where('id', $ref)->orWhere('clave_app', $ref), fn ($q) => $q->where('clave_app', $ref))
            ->first();
    }

    /** @return BelongsTo<CategoriaPictograma, $this> */
    public function categoria(): BelongsTo
    {
        return $this->belongsTo(CategoriaPictograma::class, 'categoria_id');
    }
}
