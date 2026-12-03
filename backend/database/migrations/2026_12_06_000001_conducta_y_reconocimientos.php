<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Pausas temporales de la docente: el niño conserva lo ganado, solo no puede entrar mientras dure.
        Schema::table('estudiantes', function (Blueprint $table) {
            $table->timestampTz('tienda_pausada_hasta')->nullable();
            $table->timestampTz('juegos_pausados_hasta')->nullable();
        });

        // Registro de conducta: privado, solo para el personal. Nunca sale en rutas del alumno.
        Schema::create('registros_conducta', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('estudiante_id')->constrained('estudiantes')->cascadeOnDelete();
            $table->foreignUlid('autor_id')->nullable()->index()->constrained('usuarios')->nullOnDelete();
            $table->timestampTz('ocurrido_at');
            $table->text('que_paso');
            $table->text('que_ayudo')->nullable();
            $table->timestampTz('created_at')->useCurrent();

            $table->index(['estudiante_id', 'ocurrido_at']);
        });

        // Reconocimientos: monedas extra por buena conducta (1 a 5 por vez).
        Schema::create('reconocimientos', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('estudiante_id')->constrained('estudiantes')->cascadeOnDelete();
            $table->foreignUlid('autor_id')->nullable()->index()->constrained('usuarios')->nullOnDelete();
            $table->smallInteger('monedas');
            $table->string('motivo', 120)->nullable();
            $table->timestampTz('created_at')->useCurrent();

            $table->index(['estudiante_id', 'created_at']);
        });
        DB::statement('ALTER TABLE reconocimientos ADD CONSTRAINT reconocimientos_monedas_rango CHECK (monedas BETWEEN 1 AND 5)');
    }

    public function down(): void
    {
        Schema::dropIfExists('reconocimientos');
        Schema::dropIfExists('registros_conducta');
        Schema::table('estudiantes', function (Blueprint $table) {
            $table->dropColumn(['tienda_pausada_hasta', 'juegos_pausados_hasta']);
        });
    }
};
