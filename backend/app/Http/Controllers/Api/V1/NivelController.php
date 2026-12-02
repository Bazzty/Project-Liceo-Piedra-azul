<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Nivel;
use Illuminate\Http\JsonResponse;

/** Los niveles de lectura (A a E): público, igual que el catálogo de cuentos de las tablets. */
class NivelController extends Controller
{
    public function index(): JsonResponse
    {
        return response()->json(Nivel::orderBy('orden')->get(['codigo', 'nombre', 'descripcion', 'orden'])->all());
    }
}
