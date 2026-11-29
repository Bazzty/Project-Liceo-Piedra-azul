<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Unidades de «Leer» que la docente deja abiertas a su curso. Todo curso parte con la primera (u1). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('cursos', function (Blueprint $table) {
            $table->jsonb('unidades_abiertas')->default(json_encode(['u1']));
        });
    }

    public function down(): void
    {
        Schema::table('cursos', function (Blueprint $table) {
            $table->dropColumn('unidades_abiertas');
        });
    }
};
