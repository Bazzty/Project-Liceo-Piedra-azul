<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    private const EMAIL_SISTEMA = 'contenido-app@sistema.invalid';

    public function up(): void
    {
        // Los cuentos y pictogramas que trae la app se reconocen por el id que ya tenían en ella. Las categorías ya
        // tienen `clave` única: se usa esa y no hace falta otra columna.
        Schema::table('cuentos', function (Blueprint $table) {
            $table->string('clave_app', 80)->nullable()->unique();
        });
        Schema::table('pictogramas', function (Blueprint $table) {
            $table->string('clave_app', 80)->nullable()->unique();
        });

        $ruta = database_path('data/contenido-app.json');
        if (! is_file($ruta)) {
            return;
        }
        $contenido = json_decode(file_get_contents($ruta), true, 512, JSON_THROW_ON_ERROR);

        $this->categorias($contenido['categorias'] ?? []);
        $this->pictogramas($contenido['pictogramas'] ?? []);
        $this->cuentos($contenido['cuentos'] ?? []);
    }

    /** @param array<int, array<string, mixed>> $categorias */
    private function categorias(array $categorias): void
    {
        foreach ($categorias as $c) {
            if (DB::table('categorias_pictograma')->where('clave', $c['clave_app'])->exists()) {
                continue;
            }
            $orden = (int) $c['orden'];
            if (DB::table('categorias_pictograma')->where('orden', $orden)->exists()) {
                $orden = (int) DB::table('categorias_pictograma')->max('orden') + 1;
            }
            DB::table('categorias_pictograma')->insert([
                'id' => (string) Str::ulid(),
                'clave' => $c['clave_app'],
                'nombre' => $c['nombre'],
                'color' => $c['color'],
                'orden' => $orden,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
    }

    /** @param array<int, array<string, mixed>> $pictogramas */
    private function pictogramas(array $pictogramas): void
    {
        foreach ($pictogramas as $p) {
            if (DB::table('pictogramas')->where('clave_app', $p['clave_app'])->exists()) {
                continue;
            }
            $categoria = DB::table('categorias_pictograma')->where('clave', $p['categoria_clave'])->value('id');
            $arasaacId = $p['arasaac_id'] ?? null;
            $valido = $categoria
                && trim((string) $p['palabra']) !== ''
                && trim((string) $p['alt_text']) !== ''
                && in_array($p['origen'], ['arasaac', 'propio', 'foto'], true)
                && (($p['origen'] === 'arasaac') === ($arasaacId !== null));
            if (! $valido) {
                fwrite(STDERR, "Pictograma omitido ({$p['clave_app']}): no cumple las restricciones de la tabla.\n");

                continue;
            }
            DB::table('pictogramas')->insert([
                'id' => (string) Str::ulid(),
                'clave_app' => $p['clave_app'],
                'palabra' => $p['palabra'],
                'categoria_id' => $categoria,
                'origen' => $p['origen'],
                'arasaac_id' => $arasaacId,
                'imagen_path' => $p['imagen_path'],
                'alt_text' => $p['alt_text'],
                'audio_path' => $p['audio_path'] ?? null,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
    }

    /** @param array<int, array<string, mixed>> $cuentos */
    private function cuentos(array $cuentos): void
    {
        if ($cuentos === []) {
            return;
        }
        $sistema = $this->usuarioSistema();

        foreach ($cuentos as $c) {
            if (DB::table('cuentos')->where('clave_app', $c['clave_app'])->exists()) {
                continue;
            }
            $nivel = DB::table('niveles')->where('codigo', $c['nivel_codigo'])->value('id');
            if (! $nivel) {
                throw new RuntimeException("Cuento {$c['clave_app']}: el nivel {$c['nivel_codigo']} no existe.");
            }
            $id = (string) Str::ulid();
            // Nace en borrador y llega a publicado por el mismo camino que cualquier cuento (el trigger no deja otro).
            DB::table('cuentos')->insert([
                'id' => $id,
                'clave_app' => $c['clave_app'],
                'tipo' => 'cuento',
                'titulo' => $c['titulo'],
                'descripcion' => $c['descripcion'] ?? null,
                'nivel_id' => $nivel,
                'autor_id' => $sistema,
                'orden' => $c['orden'] ?? null,
                'contenido' => json_encode($c['contenido'], JSON_UNESCAPED_UNICODE),
                'created_at' => now(),
                'updated_at' => now(),
            ]);
            foreach ([['borrador', 'en_revision'], ['en_revision', 'publicado']] as [$antes, $despues]) {
                DB::table('validaciones')->insert([
                    'id' => (string) Str::ulid(),
                    'cuento_id' => $id,
                    'usuario_id' => $sistema,
                    'estado_anterior' => $antes,
                    'estado_nuevo' => $despues,
                    'observacion' => 'Contenido incluido en la app',
                ]);
            }
        }
    }

    /** Cuenta sin acceso (inactiva y con clave aleatoria) a cuyo nombre quedan los cuentos que trae la app. */
    private function usuarioSistema(): string
    {
        $id = DB::table('usuarios')->where('email', self::EMAIL_SISTEMA)->value('id');
        if ($id) {
            return $id;
        }
        $id = (string) Str::ulid();
        DB::table('usuarios')->insert([
            'id' => $id,
            'nombre' => 'Contenido de la app',
            'email' => self::EMAIL_SISTEMA,
            'password' => Hash::make(Str::random(64)),
            'rol' => 'admin',
            'activo' => false,
            'debe_cambiar_clave' => true,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return $id;
    }

    public function down(): void
    {
        $cuentos = DB::table('cuentos')->whereNotNull('clave_app')->pluck('id')->all();
        if ($cuentos !== []) {
            // Las validaciones son de solo inserción: solo para revertir esta migración se suspende esa protección.
            DB::statement('ALTER TABLE validaciones DISABLE TRIGGER validaciones_solo_insercion');
            DB::table('validaciones')->whereIn('cuento_id', $cuentos)->delete();
            DB::statement('ALTER TABLE validaciones ENABLE TRIGGER validaciones_solo_insercion');
            DB::table('cuentos')->whereIn('id', $cuentos)->delete();
        }
        DB::table('pictogramas')->whereNotNull('clave_app')->delete();

        $claves = array_column(json_decode((string) @file_get_contents(database_path('data/contenido-app.json')), true)['categorias'] ?? [], 'clave_app');
        foreach ($claves as $clave) {
            $id = DB::table('categorias_pictograma')->where('clave', $clave)->value('id');
            if ($id && ! DB::table('pictogramas')->where('categoria_id', $id)->exists()) {
                DB::table('categorias_pictograma')->where('id', $id)->delete();
            }
        }

        $sistema = DB::table('usuarios')->where('email', self::EMAIL_SISTEMA)->value('id');
        if ($sistema && ! DB::table('cuentos')->where('autor_id', $sistema)->exists() && ! DB::table('validaciones')->where('usuario_id', $sistema)->exists()) {
            DB::table('usuarios')->where('id', $sistema)->delete();
        }

        Schema::table('pictogramas', fn (Blueprint $t) => $t->dropColumn('clave_app'));
        Schema::table('cuentos', fn (Blueprint $t) => $t->dropColumn('clave_app'));
    }
};
