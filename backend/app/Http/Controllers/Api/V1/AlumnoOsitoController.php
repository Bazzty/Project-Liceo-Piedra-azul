<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Estudiante;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Guarda el osito del niño (color, ropa y lo que compró en la tienda) para que lo vea en cualquier tablet. */
class AlumnoOsitoController extends Controller
{
    /** Ids de los artículos de la tienda (mismos que ARTICULOS_TIENDA en frontend/src/shared/config/osito.ts). */
    public const ARTICULOS = [
        'color-celeste', 'color-cafe', 'color-rosado', 'color-verde', 'color-miel',
        'gorro-lana', 'gorro-gorra',
        'lentes-redondos', 'lentes-estrella',
        'polera-estrella', 'polera-rayas',
        'zapatillas-roja', 'zapatillas-azul',
    ];

    public function guardar(Request $request): JsonResponse
    {
        /** @var Estudiante $alumno */
        $alumno = $request->user();

        $datos = $request->validate([
            'look' => ['required', 'array'],
            'look.color' => ['required', Rule::in(['celeste', 'cafe', 'rosado', 'verde', 'miel'])],
            'look.gorro' => ['nullable', Rule::in(['lana', 'gorra'])],
            'look.lentes' => ['nullable', Rule::in(['redondos', 'estrella'])],
            'look.polera' => ['nullable', Rule::in(['estrella', 'rayas'])],
            'look.zapatillas' => ['nullable', Rule::in(['roja', 'azul'])],
            'compradas' => ['present', 'array', 'max:20'],
            'compradas.*' => ['string', 'distinct', Rule::in(self::ARTICULOS)],
        ]);

        // Las compras no se deshacen desde la tablet: lo que ya estaba guardado tiene que seguir.
        /** @var array{compradas?: list<string>}|null $actual */
        $actual = $alumno->osito;
        $guardadas = $actual['compradas'] ?? [];
        if (array_diff($guardadas, $datos['compradas']) !== []) {
            return response()->json(['message' => 'No se pueden quitar artículos ya comprados.', 'errors' => ['compradas' => ['No se pueden quitar artículos ya comprados.']]], 422);
        }

        // Con la tienda en pausa (la docente la apagó un rato) no se compra nada nuevo; cambiarse de ropa ya comprada sí.
        if ($alumno->tienda_pausada_hasta?->isFuture() && array_diff($datos['compradas'], $guardadas) !== []) {
            return response()->json(['message' => 'La tienda está en pausa por un rato.', 'errors' => ['compradas' => ['La tienda está en pausa por un rato.']]], 423);
        }

        // Cada prenda puesta tiene que estar comprada (el color celeste de base es gratis).
        foreach (['color', 'gorro', 'lentes', 'polera', 'zapatillas'] as $ranura) {
            $id = ! empty($datos['look'][$ranura]) ? "{$ranura}-{$datos['look'][$ranura]}" : null;
            if ($id && $id !== 'color-celeste' && ! in_array($id, $datos['compradas'], true)) {
                return response()->json(['message' => 'Ese artículo no está comprado.', 'errors' => ['look' => ['Ese artículo no está comprado.']]], 422);
            }
        }

        $look = ['color' => $datos['look']['color']];
        foreach (['gorro', 'lentes', 'polera', 'zapatillas'] as $ranura) {
            if (! empty($datos['look'][$ranura])) {
                $look[$ranura] = $datos['look'][$ranura];
            }
        }

        $alumno->forceFill(['osito' => ['look' => $look, 'compradas' => array_values($datos['compradas'])]])->save();

        return response()->json(['osito' => $alumno->osito]);
    }
}
