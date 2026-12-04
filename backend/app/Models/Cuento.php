<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Str;

class Cuento extends Model
{
    use HasUlids, SoftDeletes;

    protected $table = 'cuentos';

    // `estado` no está aquí a propósito: solo cambia registrando una validación.
    protected $fillable = ['tipo', 'titulo', 'descripcion', 'nivel_id', 'autor_id', 'orden', 'contenido', 'clave_app'];

    protected function casts(): array
    {
        return ['contenido' => 'array'];
    }

    /** Busca por id (ULID) o por la clave que tenía el cuento en la app. Con `$soloPublicados`, ignora borradores y cuentos en revisión. */
    public static function resolver(string $ref, bool $soloPublicados = false): ?self
    {
        return static::query()
            ->when($soloPublicados, fn ($q) => $q->where('estado', 'publicado'))
            ->where(fn ($q) => $q->when(Str::isUlid($ref), fn ($q) => $q->where('id', $ref)->orWhere('clave_app', $ref), fn ($q) => $q->where('clave_app', $ref)))
            ->first();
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

    /** @return BelongsToMany<Tema, $this> */
    public function temas(): BelongsToMany
    {
        return $this->belongsToMany(Tema::class, 'cuento_tema')->orderBy('temas.nombre');
    }

    /** @return HasOne<Validacion, $this> */
    public function ultimaValidacion(): HasOne
    {
        return $this->hasOne(Validacion::class)->latestOfMany();
    }
}
