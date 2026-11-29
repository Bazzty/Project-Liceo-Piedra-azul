<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Cobertura curricular editable: qué objetivo de Lenguaje Verbal trabaja cada nivel y cada juego.
 * Parte de la propuesta que estaba en el código (solo el OA 3 verificado); el PIE la corrige desde el panel.
 * Los niveles se guardan por código (A–E) y los juegos por su clave en la app.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ejes_curriculares', function (Blueprint $table) {
            $table->string('id', 40)->primary();
            $table->smallInteger('orden');
            $table->string('eje', 80);
            $table->string('oa', 20)->nullable();
            $table->string('texto', 600);
            $table->boolean('verificado')->default(false);
            $table->jsonb('niveles')->default('[]');
            $table->jsonb('juegos')->default('[]');
            $table->foreignUlid('editado_por')->nullable()->index()->constrained('usuarios')->nullOnDelete();
            $table->timestampsTz();
        });
        DB::statement("ALTER TABLE ejes_curriculares ADD CONSTRAINT ejes_curriculares_textos_no_vacios CHECK (btrim(eje) <> '' AND btrim(texto) <> '')");

        $ahora = now();
        $ejes = [
            ['fonologica', 'Conciencia fonológica', 'OA 3', true,
                'Descubrir en contextos lúdicos, atributos fonológicos de palabras conocidas, tales como conteo de palabras, segmentación y conteo de sílabas, identificación de sonidos finales e iniciales.',
                ['A', 'B'], ['sonido', 'memoria']],
            ['lectura-inicial', 'Iniciación a la lectura', null, false,
                'Reconocer palabras escritas conocidas y asociarlas con su imagen y su significado.',
                ['A', 'C'], ['lee', 'memoria']],
            ['comprension', 'Comprensión de textos escuchados', null, false,
                'Comprender el contenido explícito de textos literarios y no literarios a partir de la escucha atenta.',
                ['D', 'E'], ['escucha', 'completa', 'ordena']],
            ['vocabulario', 'Vocabulario y comunicación oral', null, false,
                'Ampliar su vocabulario y comunicarse oralmente con palabras nuevas y adecuadas a cada situación.',
                ['C', 'D'], ['escucha', 'memoria']],
        ];
        foreach ($ejes as $i => [$id, $eje, $oa, $verificado, $texto, $niveles, $juegos]) {
            DB::table('ejes_curriculares')->insert([
                'id' => $id, 'orden' => $i + 1, 'eje' => $eje, 'oa' => $oa, 'texto' => $texto, 'verificado' => $verificado,
                'niveles' => json_encode($niveles), 'juegos' => json_encode($juegos), 'created_at' => $ahora, 'updated_at' => $ahora,
            ]);
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('ejes_curriculares');
    }
};
