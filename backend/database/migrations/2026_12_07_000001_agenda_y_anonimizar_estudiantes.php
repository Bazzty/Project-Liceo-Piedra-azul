<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('estudiantes', function (Blueprint $table) {
            // Agenda "Primero – Después" que la docente deja a cada niño (dos pasos). Null = la de siempre (leer, hablar).
            $table->json('agenda')->nullable();
            // Datos del niño borrados a petición (Ley 21.719): queda solo la fila vacía que exige la auditoría.
            $table->timestampTz('anonimizado_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('estudiantes', function (Blueprint $table) {
            $table->dropColumn(['agenda', 'anonimizado_at']);
        });
    }
};
