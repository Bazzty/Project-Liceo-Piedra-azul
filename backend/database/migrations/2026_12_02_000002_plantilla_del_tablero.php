<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Siembra la plantilla general del tablero (la que usan los niños sin tablero propio) con sus carpetas y celdas.
 * Sale de la clave `plantilla` de database/data/contenido-app.json y cita los pictogramas por su clave_app y
 * las categorías por su clave. Si ya existe una plantilla general (p. ej. editada por la docente) no la toca.
 */
return new class extends Migration
{
    private const EMAIL_SISTEMA = 'contenido-app@sistema.invalid';

    public function up(): void
    {
        $ruta = database_path('data/contenido-app.json');
        if (! is_file($ruta)) {
            return;
        }
        $plantilla = json_decode(file_get_contents($ruta), true, 512, JSON_THROW_ON_ERROR)['plantilla'] ?? null;
        if (! $plantilla || DB::table('tableros')->where('es_general', true)->exists()) {
            return;
        }

        DB::transaction(function () use ($plantilla) {
            $creador = DB::table('usuarios')->where('email', self::EMAIL_SISTEMA)->value('id');
            $principal = (string) Str::ulid();

            DB::table('tableros')->insert([
                'id' => $principal,
                'nombre' => $plantilla['nombre'],
                'es_principal' => true,
                'es_plantilla' => true,
                'es_general' => true,
                'volver_al_elegir' => $plantilla['volver_al_elegir'] ?? true,
                'creado_por' => $creador,
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            // Primero las carpetas con sus celdas y después las celdas del principal, que apuntan a ellas.
            $celdasPrincipal = [];
            foreach ($plantilla['celdas'] as $celda) {
                $destino = null;
                if ($celda['tipo'] === 'carpeta') {
                    $destino = (string) Str::ulid();
                    DB::table('tableros')->insert([
                        'id' => $destino,
                        'nombre' => $celda['carpeta']['nombre'],
                        'es_principal' => false,
                        'principal_id' => $principal,
                        'volver_al_elegir' => $celda['carpeta']['volver_al_elegir'] ?? true,
                        'creado_por' => $creador,
                        'created_at' => now(),
                        'updated_at' => now(),
                    ]);
                    foreach ($celda['carpeta']['celdas'] as $hija) {
                        DB::table('tablero_celdas')->insert($this->fila($destino, $hija, null));
                    }
                }
                $celdasPrincipal[] = $this->fila($principal, $celda, $destino);
            }
            foreach ($celdasPrincipal as $fila) {
                DB::table('tablero_celdas')->insert($fila);
            }
        });
    }

    /** @param array<string, mixed> $celda */
    private function fila(string $tablero, array $celda, ?string $destino): array
    {
        $pictograma = null;
        if (! empty($celda['pictograma'])) {
            $pictograma = DB::table('pictogramas')->where('clave_app', $celda['pictograma'])->value('id');
            if (! $pictograma) {
                throw new RuntimeException("Plantilla del tablero: el pictograma {$celda['pictograma']} no existe.");
            }
        }
        $categoria = DB::table('categorias_pictograma')->where('clave', $celda['categoria'])->value('id');
        if (! $categoria) {
            throw new RuntimeException("Plantilla del tablero: la categoría {$celda['categoria']} no existe.");
        }

        return [
            'id' => (string) Str::ulid(),
            'tablero_id' => $tablero,
            'orden' => $celda['orden'],
            'tipo' => $celda['tipo'],
            'pictograma_id' => $pictograma,
            'texto_mostrado' => $celda['texto_mostrado'],
            'texto_hablado' => $celda['texto_hablado'] ?? null,
            'categoria_id' => $categoria,
            'destino_tablero_id' => $destino,
            'es_nucleo' => (bool) ($celda['es_nucleo'] ?? false),
            'created_at' => now(),
            'updated_at' => now(),
        ];
    }

    public function down(): void
    {
        // Las carpetas y las celdas se van con el principal (cascada).
        DB::table('tableros')->where('es_general', true)->delete();
    }
};
