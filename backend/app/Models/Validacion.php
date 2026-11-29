<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Validacion extends Model
{
    use HasUlids;

    const UPDATED_AT = null;

    protected $table = 'validaciones';

    protected $fillable = ['cuento_id', 'usuario_id', 'estado_anterior', 'estado_nuevo', 'observacion'];

    public function cuento(): BelongsTo
    {
        return $this->belongsTo(Cuento::class);
    }

    public function usuario(): BelongsTo
    {
        return $this->belongsTo(User::class, 'usuario_id');
    }
}
