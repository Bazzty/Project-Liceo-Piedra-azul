<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

class Tema extends Model
{
    use HasUlids;

    protected $table = 'temas';

    protected $fillable = ['nombre'];

    /** @return BelongsToMany<Cuento, $this> */
    public function cuentos(): BelongsToMany
    {
        return $this->belongsToMany(Cuento::class, 'cuento_tema');
    }
}
