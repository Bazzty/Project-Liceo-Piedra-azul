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

    /** @return BelongsTo<Nivel, $this> */
    public function nivel(): BelongsTo
    {
        return $this->belongsTo(Nivel::class);
    }

    /** @return BelongsTo<User, $this> */
    public function autor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'autor_id');
    }

    /** @return HasMany<Validacion, $this> */
    public function validaciones(): HasMany
    {
        return $this->hasMany(Validacion::class);
    }

    /** @return HasOne<Validacion, $this> */
    public function ultimaValidacion(): HasOne
    {
        return $this->hasOne(Validacion::class)->latestOfMany();
    }
}
