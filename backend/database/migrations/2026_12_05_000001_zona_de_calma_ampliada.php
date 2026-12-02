<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const ACTIVIDADES = ['respirar', 'burbujas', 'luciernagas', 'dibujar', 'sonidos', 'respirar-flor', 'respirar-globo', 'respirar-cuadrada'];

    private const ANTERIORES = ['respirar', 'burbujas', 'luciernagas', 'dibujar'];

    public function up(): void
    {
        // Configuración de calma por niño: {actividades: [...], sugerida: string|null}. Null = todas, sin sugerencia.
        Schema::table('estudiantes', function (Blueprint $table) {
            $table->jsonb('calma')->nullable();
        });

        Schema::table('momentos_calma', function (Blueprint $table) {
            $table->string('emocion', 20)->nullable();
            $table->string('origen', 40)->nullable();
        });
        DB::statement("ALTER TABLE momentos_calma ADD CONSTRAINT momentos_calma_emocion_valida CHECK (emocion IS NULL OR emocion IN ('enojado','triste','asustado','cansado','nervioso','bien'))");

        $this->reemplazarCheck(self::ACTIVIDADES);
    }

    public function down(): void
    {
        DB::table('calma_actividades')->whereNotIn('actividad', self::ANTERIORES)->delete();
        $this->reemplazarCheck(self::ANTERIORES);

        DB::statement('ALTER TABLE momentos_calma DROP CONSTRAINT momentos_calma_emocion_valida');
        Schema::table('momentos_calma', function (Blueprint $table) {
            $table->dropColumn(['emocion', 'origen']);
        });
        Schema::table('estudiantes', function (Blueprint $table) {
            $table->dropColumn('calma');
        });
    }

    /** @param list<string> $valores */
    private function reemplazarCheck(array $valores): void
    {
        $lista = implode(',', array_map(fn ($v) => "'{$v}'", $valores));
        DB::statement('ALTER TABLE calma_actividades DROP CONSTRAINT IF EXISTS calma_actividades_actividad_check');
        DB::statement("ALTER TABLE calma_actividades ADD CONSTRAINT calma_actividades_actividad_check CHECK (actividad IN ({$lista}))");
    }
};
