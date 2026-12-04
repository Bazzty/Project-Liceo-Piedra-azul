<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Dibujos de la zona de calma. El id lo genera la tablet (idempotente ante reintentos).
        Schema::create('dibujos', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('estudiante_id')->constrained('estudiantes')->cascadeOnDelete();
            $table->foreignUlid('ingreso_id')->nullable()->constrained('ingresos')->nullOnDelete();
            $table->text('imagen');
            $table->timestampTz('created_at')->useCurrent();

            $table->index(['estudiante_id', 'created_at']);
            $table->index('ingreso_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('dibujos');
    }
};
