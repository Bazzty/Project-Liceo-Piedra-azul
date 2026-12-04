<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Unidades de «Leer» que la docente deja abiertas a su curso.
 * Un curso NUEVO parte solo con la primera (u1). Los cursos que ya existían quedan con todas abiertas:
 * sus niños ya usaban ese contenido y no deben encontrarlo con candado de un día para otro.
 */
return new class extends Migration
{
    public function up(): void
    {
        // Al agregar la columna, las filas que ya existen toman este valor: todas las unidades.
        Schema::table('cursos', function (Blueprint $table) {
            $table->jsonb('unidades_abiertas')->default(json_encode(['u1', 'u2', 'u3', 'u4', 'u5']));
        });
        // Desde ahora, los cursos nuevos parten con la unidad 1.
        DB::statement("ALTER TABLE cursos ALTER COLUMN unidades_abiertas SET DEFAULT '[\"u1\"]'::jsonb");
    }

    public function down(): void
    {
        Schema::table('cursos', function (Blueprint $table) {
            $table->dropColumn('unidades_abiertas');
        });
    }
};
