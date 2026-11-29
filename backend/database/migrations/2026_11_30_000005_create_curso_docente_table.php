<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Un curso puede tener varias docentes (p. ej. la educadora y la docente PIE). El admin las asigna desde Cuentas.
 * `cursos.docente_id` queda como titular (quien lo creó); la visibilidad sale de esta tabla.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('curso_docente', function (Blueprint $table) {
            $table->foreignUlid('curso_id')->constrained('cursos')->cascadeOnDelete();
            $table->foreignUlid('usuario_id')->index()->constrained('usuarios')->cascadeOnDelete();
            $table->timestampTz('created_at')->useCurrent();
            $table->primary(['curso_id', 'usuario_id']);
        });

        // Cada titular de hoy sigue viendo su curso.
        DB::statement('INSERT INTO curso_docente (curso_id, usuario_id) SELECT id, docente_id FROM cursos');
    }

    public function down(): void
    {
        Schema::dropIfExists('curso_docente');
    }
};
