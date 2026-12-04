<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Los pictogramas propios y las fotos de la docente se guardan como data:image (hasta ~300 KB): no caben en un
 * varchar(255). Pasar a text no pierde datos.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement('ALTER TABLE pictogramas ALTER COLUMN imagen_path TYPE text');
    }

    public function down(): void
    {
        // Volver a varchar(255) truncaría las imágenes largas: se deja como texto.
    }
};
