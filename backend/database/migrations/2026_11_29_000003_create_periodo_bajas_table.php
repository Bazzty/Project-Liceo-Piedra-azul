<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    // Quiénes quedaron de baja al cerrar cada periodo: permite deshacer el cierre sin tocar otras bajas.
    public function up(): void
    {
        Schema::create('periodo_bajas', function (Blueprint $table) {
            $table->foreignUlid('periodo_id')->constrained('periodos')->cascadeOnDelete();
            $table->foreignUlid('estudiante_id')->constrained('estudiantes')->cascadeOnDelete();
            $table->index('estudiante_id');
            $table->primary(['periodo_id', 'estudiante_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('periodo_bajas');
    }
};
