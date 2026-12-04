<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Semestres (u otro periodo) de cada curso. Al cerrarlo, la docente elige quién sigue: el resto se da de baja.
        Schema::create('periodos', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('curso_id')->index()->constrained('cursos')->restrictOnDelete();
            $table->string('nombre', 40);
            $table->date('inicio');
            $table->date('fin');
            $table->timestampTz('cerrado_en')->nullable();
            $table->timestampsTz();
        });
        DB::statement('ALTER TABLE periodos ADD CONSTRAINT periodos_fin_despues_de_inicio CHECK (fin > inicio)');
        DB::statement("ALTER TABLE periodos ADD CONSTRAINT periodos_nombre_no_vacio CHECK (btrim(nombre) <> '')");

        // Fechas importantes del curso para el calendario del panel (reuniones, actos, evaluaciones…).
        Schema::create('fechas_curso', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('curso_id')->index()->constrained('cursos')->restrictOnDelete();
            $table->date('fecha')->index();
            $table->string('titulo', 80);
            $table->timestampsTz();
        });
        DB::statement("ALTER TABLE fechas_curso ADD CONSTRAINT fechas_curso_titulo_no_vacio CHECK (btrim(titulo) <> '')");
    }

    public function down(): void
    {
        Schema::dropIfExists('fechas_curso');
        Schema::dropIfExists('periodos');
    }
};
