<?php

namespace App\Tableros;

use App\Models\CategoriaPictograma;
use App\Models\Pictograma;
use App\Models\Tablero;
use App\Models\TableroCelda;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Un tablero principal con sus carpetas, como un solo árbol JSON. Es lo que lee y escribe la API: el cliente nunca
 * ve los ids de las carpetas ni de las celdas, porque cada guardado reemplaza el conjunto completo.
 */
class ArbolDeTablero
{
    /** @return array<string, mixed> */
    public function presentar(Tablero $principal): array
    {
        $carpetas = Tablero::where('principal_id', $principal->id)->get()->keyBy('id');
        $celdas = TableroCelda::with(['pictograma', 'categoria'])
            ->whereIn('tablero_id', [$principal->id, ...$carpetas->keys()])
            ->orderBy('orden')
            ->get()
            ->groupBy('tablero_id');

        $celdasDe = fn (string $id, bool $conCarpetas) => ($celdas->get($id) ?? collect())
            ->map(function (TableroCelda $c) use ($carpetas, $celdas, $conCarpetas) {
                $celda = $this->presentarCelda($c);
                if ($conCarpetas && $c->tipo === 'carpeta') {
                    $destino = $carpetas->get($c->destino_tablero_id);
                    $celda['carpeta'] = [
                        'nombre' => $destino?->nombre,
                        'volver_al_elegir' => (bool) $destino?->volver_al_elegir,
                        'celdas' => $destino ? ($celdas->get($destino->id) ?? collect())->map(fn (TableroCelda $h) => $this->presentarCelda($h))->values()->all() : [],
                    ];
                }

                return $celda;
            })
            ->values()
            ->all();

        return [
            'id' => $principal->id,
            'nombre' => $principal->nombre,
            'es_plantilla' => (bool) $principal->es_plantilla,
            'volver_al_elegir' => (bool) $principal->volver_al_elegir,
            'actualizado_at' => $principal->updated_at?->toIso8601String(),
            'celdas' => $celdasDe($principal->id, true),
        ];
    }

    /** @return array<string, mixed> */
    private function presentarCelda(TableroCelda $c): array
    {
        return [
            'orden' => $c->orden,
            'tipo' => $c->tipo,
            'pictograma' => $c->pictograma ? ($c->pictograma->clave_app ?? $c->pictograma->id) : null,
            'imagen' => $c->pictograma?->imagen_path,
            'texto_mostrado' => $c->texto_mostrado,
            'texto_hablado' => $c->texto_hablado,
            'categoria' => $c->categoria->clave,
            'es_nucleo' => (bool) $c->es_nucleo,
            'audio_path' => $c->audio_path,
            'audio_texto' => $c->audio_texto,
        ];
    }

    /**
     * Guarda el árbol ya validado: si el principal existe, se reemplazan por completo sus carpetas y celdas; si no, se
     * crea con los atributos de dueño dados (plantilla o niño). Todo en una transacción.
     *
     * El orden evita chocar con los triggers y restricciones de las tablas: se borran las celdas (las del principal
     * apuntan a las carpetas), luego las carpetas; al crear, primero las carpetas y sus celdas, y al final las celdas
     * del principal, que ya pueden apuntar a su carpeta.
     *
     * @param  array<string, mixed>  $datos  nombre, volver_al_elegir, celdas (ver FormRequest)
     * @param  array<string, mixed>  $dueno  atributos del principal nuevo (es_plantilla, es_general, estudiante_id, copiado_de_id, creado_por)
     */
    public function reemplazar(?Tablero $principal, array $datos, array $dueno = []): Tablero
    {
        [$pictogramas, $categorias] = $this->resolverReferencias($datos);

        return DB::transaction(function () use ($principal, $datos, $dueno, $pictogramas, $categorias) {
            // Las restricciones de orden único admiten revisarse al final; se vuelven inmediatas al terminar.
            DB::statement('SET CONSTRAINTS ALL DEFERRED');

            if ($principal) {
                $carpetas = Tablero::where('principal_id', $principal->id)->pluck('id')->all();
                TableroCelda::whereIn('tablero_id', [$principal->id, ...$carpetas])->delete();
                Tablero::whereIn('id', $carpetas)->delete();
                $principal->forceFill(['nombre' => $datos['nombre'], 'volver_al_elegir' => $datos['volver_al_elegir'] ?? true])->save();
                $principal->touch();
            } else {
                $principal = Tablero::create([
                    ...$dueno,
                    'nombre' => $datos['nombre'],
                    'es_principal' => true,
                    'volver_al_elegir' => $datos['volver_al_elegir'] ?? true,
                ]);
            }

            $filasPrincipal = [];
            foreach ($datos['celdas'] as $celda) {
                $destino = null;
                if ($celda['tipo'] === 'carpeta') {
                    $carpeta = Tablero::create([
                        'nombre' => $celda['carpeta']['nombre'],
                        'es_principal' => false,
                        'principal_id' => $principal->id,
                        'volver_al_elegir' => $celda['carpeta']['volver_al_elegir'] ?? true,
                        'creado_por' => $principal->creado_por,
                    ]);
                    $destino = $carpeta->id;
                    TableroCelda::insert(array_map(
                        fn (array $hija) => $this->fila($carpeta->id, $hija, null, $pictogramas, $categorias),
                        $celda['carpeta']['celdas'] ?? [],
                    ));
                }
                $filasPrincipal[] = $this->fila($principal->id, $celda, $destino, $pictogramas, $categorias);
            }
            TableroCelda::insert($filasPrincipal);

            DB::statement('SET CONSTRAINTS ALL IMMEDIATE');

            return $principal->refresh();
        });
    }

    /**
     * @param  array<string, string>  $pictogramas  ref => id
     * @param  array<string, string>  $categorias  clave => id
     * @return array<string, mixed>
     */
    private function fila(string $tablero, array $celda, ?string $destino, array $pictogramas, array $categorias): array
    {
        $ref = $celda['pictograma'] ?? null;

        return [
            'id' => (string) Str::ulid(),
            'tablero_id' => $tablero,
            'orden' => $celda['orden'],
            'tipo' => $celda['tipo'],
            'pictograma_id' => $ref !== null ? $pictogramas[$ref] : null,
            'texto_mostrado' => $celda['texto_mostrado'],
            'texto_hablado' => $celda['texto_hablado'] ?? null,
            'categoria_id' => $categorias[$celda['categoria']],
            'destino_tablero_id' => $destino,
            'es_nucleo' => (bool) ($celda['es_nucleo'] ?? false),
            'audio_path' => $celda['audio_path'] ?? null,
            'audio_texto' => ! empty($celda['audio_path']) ? ($celda['audio_texto'] ?? null) : null,
            'created_at' => now(),
            'updated_at' => now(),
        ];
    }

    /**
     * Busca de una vez todos los pictogramas y categorías que cita el árbol; si falta alguno, 422 antes de tocar nada.
     *
     * @return array{0: array<string, string>, 1: array<string, string>}
     */
    private function resolverReferencias(array $datos): array
    {
        $refs = [];
        $claves = [];
        $recorrer = function (array $celdas, string $ruta) use (&$refs, &$claves) {
            foreach ($celdas as $i => $c) {
                $claves[$c['categoria']][] = "{$ruta}.{$i}.categoria";
                if (($c['pictograma'] ?? null) !== null) {
                    $refs[$c['pictograma']][] = "{$ruta}.{$i}.pictograma";
                }
            }
        };
        $recorrer($datos['celdas'], 'celdas');
        foreach ($datos['celdas'] as $i => $c) {
            if (($c['tipo'] ?? null) === 'carpeta') {
                $recorrer($c['carpeta']['celdas'] ?? [], "celdas.{$i}.carpeta.celdas");
            }
        }

        $pictogramas = [];
        $errores = [];
        foreach ($refs as $ref => $campos) {
            $pictograma = Pictograma::resolver((string) $ref);
            if ($pictograma) {
                $pictogramas[$ref] = $pictograma->id;
            } else {
                foreach ($campos as $campo) {
                    $errores[$campo] = 'El pictograma elegido no existe.';
                }
            }
        }

        $categorias = CategoriaPictograma::whereIn('clave', array_keys($claves))->pluck('id', 'clave')->all();
        foreach ($claves as $clave => $campos) {
            if (! isset($categorias[$clave])) {
                foreach ($campos as $campo) {
                    $errores[$campo] = 'La categoría elegida no existe.';
                }
            }
        }

        if ($errores) {
            throw ValidationException::withMessages($errores);
        }

        return [$pictogramas, $categorias];
    }
}
