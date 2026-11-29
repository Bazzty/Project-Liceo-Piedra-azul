<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;

class Cuento extends Model
{
    use HasUlids, SoftDeletes;

    protected $table = 'cuentos';

    // `estado` no está aquí a propósito: solo cambia registrando una validación.
    protected $fillable = ['tipo', 'titulo', 'descripcion', 'nivel_id', 'autor_id', 'orden', 'contenido'];

    protected function casts(): array
    {
        return ['contenido' => 'array'];
    }

    public function nivel(): BelongsTo
    {
        return $this->belongsTo(Nivel::class);
    }

    public function autor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'autor_id');
    }

    public function validaciones(): HasMany
    {
        return $this->hasMany(Validacion::class);
    }

    public function ultimaValidacion(): HasOne
    {
        return $this->hasOne(Validacion::class)->latestOfMany();
    }
}
