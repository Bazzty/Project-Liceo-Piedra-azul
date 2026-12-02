<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Voz que la docente asigna al niño (id de voz de la app, p. ej. catalina-cl).
        Schema::table('estudiantes', function (Blueprint $table) {
            $table->string('voz', 40)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('estudiantes', function (Blueprint $table) {
            $table->dropColumn('voz');
        });
    }
};
