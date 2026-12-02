<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/** Nuevo apoyo del PIE «sinTienda»: oculta la tienda del osito al niño que se distrae con ella. */
return new class extends Migration
{
    private const ANTES = ['vozLenta', 'sinMovimiento', 'barrido', 'pocasOpciones'];

    public function up(): void
    {
        $this->permitir([...self::ANTES, 'sinTienda']);
    }

    public function down(): void
    {
        DB::table('estudiante_apoyos')->where('apoyo', 'sinTienda')->delete();
        $this->permitir(self::ANTES);
    }

    /** La columna es un enum de Laravel: en PostgreSQL, un varchar con un CHECK que se rehace con la nueva lista. */
    private function permitir(array $apoyos): void
    {
        $lista = implode(', ', array_map(fn (string $a) => "'{$a}'", $apoyos));
        DB::statement('ALTER TABLE estudiante_apoyos DROP CONSTRAINT IF EXISTS estudiante_apoyos_apoyo_check');
        DB::statement("ALTER TABLE estudiante_apoyos ADD CONSTRAINT estudiante_apoyos_apoyo_check CHECK (apoyo IN ({$lista}))");
    }
};
