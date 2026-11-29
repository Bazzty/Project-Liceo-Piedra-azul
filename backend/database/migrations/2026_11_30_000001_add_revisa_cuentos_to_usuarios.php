<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Revisar cuentos deja de ser un rol: es un permiso de la cuenta docente.
        Schema::table('usuarios', function (Blueprint $table) {
            $table->boolean('revisa_cuentos')->default(false);
        });

        DB::statement('alter table usuarios drop constraint usuarios_rol_check');
        DB::table('usuarios')->where('rol', 'revisor')->update(['rol' => 'docente', 'revisa_cuentos' => true]);
        DB::statement("alter table usuarios add constraint usuarios_rol_check check (rol in ('admin', 'docente'))");
    }

    public function down(): void
    {
        DB::statement('alter table usuarios drop constraint usuarios_rol_check');
        DB::statement("alter table usuarios add constraint usuarios_rol_check check (rol in ('admin', 'docente', 'revisor'))");
        // Para no perder el permiso al revertir, quien lo tenía vuelve a ser revisor.
        DB::table('usuarios')->where('rol', 'docente')->where('revisa_cuentos', true)->update(['rol' => 'revisor']);

        Schema::table('usuarios', function (Blueprint $table) {
            $table->dropColumn('revisa_cuentos');
        });
    }
};
