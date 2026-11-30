<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    public function up(): void
    {
        // Páginas, palabras, pictogramas y audios del cuento, tal como los usa la app. Normalizarlo en tablas queda para después.
        Schema::table('cuentos', function (Blueprint $table) {
            $table->jsonb('contenido')->default('{"paginas": []}');
        });

        // Los cinco niveles del camino (los mismos que siembra la app en el navegador). Si el código ya existe, no se toca.
        $niveles = [
            ['codigo' => 'A', 'nombre' => 'Sílabas', 'descripcion' => 'Conciencia fonológica y combinación de sílabas (M, L, S, P, D)', 'orden' => 1],
            ['codigo' => 'B', 'nombre' => 'Vocales', 'descripcion' => 'Conocer las vocales: su letra, su sonido y palabras que empiezan con ellas', 'orden' => 2],
            ['codigo' => 'C', 'nombre' => 'Palabras', 'descripcion' => 'Palabras de todos los días con su imagen y su voz', 'orden' => 3],
            ['codigo' => 'D', 'nombre' => 'Cuentos', 'descripcion' => 'Lectura asistida con pictogramas y oraciones cortas', 'orden' => 4],
            ['codigo' => 'E', 'nombre' => 'Historias', 'descripcion' => 'Cuentos de Kinder con pictogramas, oraciones cortas y audio', 'orden' => 5],
        ];
        foreach ($niveles as $nivel) {
            if (DB::table('niveles')->where('codigo', $nivel['codigo'])->exists()) {
                continue;
            }
            DB::table('niveles')->insert($nivel + ['id' => (string) Str::ulid(), 'created_at' => now(), 'updated_at' => now()]);
        }
    }

    public function down(): void
    {
        // Los niveles sembrados se quedan: pueden tener cuentos colgando.
        Schema::table('cuentos', function (Blueprint $table) {
            $table->dropColumn('contenido');
        });
    }
};
