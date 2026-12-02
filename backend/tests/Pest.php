<?php

use Illuminate\Support\Facades\DB;
use Tests\TestCase;

// Los tests de esquema son clases PHPUnit y corren tal cual. Los nuevos pueden escribirse con Pest.
pest()->extend(TestCase::class)->in('Feature');

/**
 * La migración del contenido de la app deja cuentos, pictogramas, categorías y un usuario de sistema en toda base de datos.
 * Los tests que cuentan filas o listan todo parten de una base sin ese contenido.
 */
function quitarContenidoDeLaApp(): void
{
    // La plantilla del tablero cita pictogramas y categorías (RESTRICT): se va primero, con sus carpetas y celdas.
    DB::table('tableros')->delete();
    $cuentos = DB::table('cuentos')->whereNotNull('clave_app')->pluck('id')->all();
    DB::statement('ALTER TABLE validaciones DISABLE TRIGGER validaciones_solo_insercion');
    DB::table('validaciones')->whereIn('cuento_id', $cuentos)->delete();
    DB::statement('ALTER TABLE validaciones ENABLE TRIGGER validaciones_solo_insercion');
    DB::table('cuentos')->whereIn('id', $cuentos)->delete();
    DB::table('pictogramas')->whereNotNull('clave_app')->delete();
    DB::table('categorias_pictograma')->delete();
    DB::table('usuarios')->where('email', 'contenido-app@sistema.invalid')->delete();
}
