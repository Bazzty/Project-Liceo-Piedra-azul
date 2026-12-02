<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

return new class extends Migration
{
    /** Temas para agrupar cuentos y actividades de kínder y básico. */
    private const TEMAS = ['Animales', 'Familia', 'Emociones', 'Cuerpo', 'Comida', 'Colegio', 'Juegos', 'Naturaleza', 'Rutinas', 'Transporte'];

    public function up(): void
    {
        foreach (self::TEMAS as $nombre) {
            // «Animales» y «animales» son el mismo tema: si ya existe, no se toca.
            if (DB::table('temas')->whereRaw('lower(nombre) = ?', [mb_strtolower($nombre)])->exists()) {
                continue;
            }
            DB::table('temas')->insert(['id' => (string) Str::ulid(), 'nombre' => $nombre, 'created_at' => now(), 'updated_at' => now()]);
        }
    }

    public function down(): void
    {
        // Los temas sembrados se quedan: pueden tener cuentos asignados.
    }
};
