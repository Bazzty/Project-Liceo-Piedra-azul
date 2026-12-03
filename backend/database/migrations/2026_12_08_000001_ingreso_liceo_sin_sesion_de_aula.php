<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Ya no hay sesión de aula: un ingreso es «liceo» cuando el niño entra desde la red del liceo (LICEO_IPS).
     * Antes «liceo» exigía una sesión de aula; ahora solo se mantiene que un ingreso en casa no tenga una.
     */
    public function up(): void
    {
        DB::statement('ALTER TABLE ingresos DROP CONSTRAINT IF EXISTS ingresos_sesion_segun_lugar');
        DB::statement("ALTER TABLE ingresos ADD CONSTRAINT ingresos_casa_sin_sesion CHECK (lugar <> 'casa' OR sesion_aula_id IS NULL)");
    }

    /** Volver atrás pasa a «casa» los ingresos del liceo sin sesión de aula: la regla anterior no los admite. */
    public function down(): void
    {
        DB::statement('ALTER TABLE ingresos DROP CONSTRAINT IF EXISTS ingresos_casa_sin_sesion');
        DB::table('ingresos')->where('lugar', 'liceo')->whereNull('sesion_aula_id')->update(['lugar' => 'casa']);
        DB::statement("ALTER TABLE ingresos ADD CONSTRAINT ingresos_sesion_segun_lugar CHECK ((lugar = 'liceo') = (sesion_aula_id IS NOT NULL))");
    }
};
