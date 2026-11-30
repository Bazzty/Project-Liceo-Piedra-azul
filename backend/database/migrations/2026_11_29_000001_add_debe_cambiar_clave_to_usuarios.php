<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Las cuentas nuevas y las restablecidas salen con una clave que el admin conoce: la persona debe cambiarla al entrar.
        Schema::table('usuarios', function (Blueprint $table) {
            $table->boolean('debe_cambiar_clave')->default(false);
        });
    }

    public function down(): void
    {
        Schema::table('usuarios', function (Blueprint $table) {
            $table->dropColumn('debe_cambiar_clave');
        });
    }
};
