<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Osito de la tienda: {look: {color, gorro?, lentes?, polera?, zapatillas?}, compradas: [ids]}.
        Schema::table('estudiantes', function (Blueprint $table) {
            $table->jsonb('osito')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('estudiantes', function (Blueprint $table) {
            $table->dropColumn('osito');
        });
    }
};
