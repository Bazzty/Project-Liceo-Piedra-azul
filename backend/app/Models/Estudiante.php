<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Datos mínimos de un menor: nombre e inicial del apellido. El código de acceso solo se guarda como HMAC. */
class Estudiante extends Model
{
    use HasUlids;

    protected $table = 'estudiantes';

    protected $fillable = ['curso_id', 'nombre', 'inicial_apellido', 'tema_visual', 'personaje', 'activo'];

    protected $hidden = ['codigo_acceso_hash', 'intentos_fallidos', 'bloqueado_hasta', 'nota_docente'];

    protected function casts(): array
    {
        return ['activo' => 'boolean'];
    }

    public function curso(): BelongsTo
    {
        return $this->belongsTo(Curso::class);
    }
}
