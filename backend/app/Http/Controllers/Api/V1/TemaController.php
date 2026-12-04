<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Tema;
use Illuminate\Http\JsonResponse;

/** Los temas con que se agrupan cuentos y actividades (Animales, Familia…). Es un catálogo fijo: solo se lee. */
class TemaController extends Controller
{
    public function index(): JsonResponse
    {
        return response()->json(
            Tema::query()->orderBy('nombre')->get(['id', 'nombre'])->map(fn (Tema $t) => ['id' => $t->id, 'nombre' => $t->nombre])->all()
        );
    }
}
