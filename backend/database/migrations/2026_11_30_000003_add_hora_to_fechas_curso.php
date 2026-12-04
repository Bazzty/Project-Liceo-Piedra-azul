<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Hora opcional para las fechas del calendario (p. ej. «Reunión de apoderados, 18:30»). Las fechas que ya existen quedan sin hora. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fechas_curso', function (Blueprint $table) {
            $table->time('hora', 0)->nullable()->after('fecha');
        });
    }

    public function down(): void
    {
        Schema::table('fechas_curso', function (Blueprint $table) {
            $table->dropColumn('hora');
        });
    }
};
