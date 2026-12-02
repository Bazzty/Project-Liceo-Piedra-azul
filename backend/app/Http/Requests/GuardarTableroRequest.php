<?php

namespace App\Http\Requests;

use App\Tableros\UrlsPermitidas;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;

/** El árbol de un tablero: principal con sus carpetas (ver App\Tableros\ArbolDeTablero). */
class GuardarTableroRequest extends FormRequest
{
    private const MAX_CELDAS = 60;

    private const MAX_CARPETAS = 12;

    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, array<int, mixed>> */
    public function rules(): array
    {
        return [
            'nombre' => ['required', 'string', 'max:40'],
            'volver_al_elegir' => ['sometimes', 'boolean'],
            'celdas' => ['present', 'array', 'max:'.self::MAX_CELDAS],
            'celdas.*' => ['array'],
            ...$this->reglasDeCelda('celdas.*'),
            'celdas.*.tipo' => ['required', 'in:palabra,carpeta'],
            'celdas.*.carpeta' => ['required_if:celdas.*.tipo,carpeta', 'array'],
            'celdas.*.carpeta.nombre' => ['required_with:celdas.*.carpeta', 'string', 'max:40'],
            'celdas.*.carpeta.volver_al_elegir' => ['sometimes', 'boolean'],
            'celdas.*.carpeta.celdas' => ['present_with:celdas.*.carpeta', 'array', 'max:'.self::MAX_CELDAS],
            'celdas.*.carpeta.celdas.*' => ['array'],
            ...$this->reglasDeCelda('celdas.*.carpeta.celdas.*'),
            'celdas.*.carpeta.celdas.*.tipo' => ['required', 'in:palabra'],
        ];
    }

    /** @return array<string, array<int, mixed>> */
    private function reglasDeCelda(string $p): array
    {
        return [
            "{$p}.orden" => ['required', 'integer', 'between:1,32767'],
            "{$p}.pictograma" => ['nullable', 'string', 'max:80', "required_if:{$p}.tipo,palabra"],
            "{$p}.texto_mostrado" => ['required', 'string', 'max:60'],
            "{$p}.texto_hablado" => ['nullable', 'string', 'max:120'],
            "{$p}.categoria" => ['required', 'string', 'max:30'],
            "{$p}.es_nucleo" => ['sometimes', 'boolean'],
            "{$p}.audio_path" => ['nullable', 'string', 'max:255', 'regex:'.UrlsPermitidas::AUDIO],
            "{$p}.audio_texto" => ["required_with:{$p}.audio_path", 'nullable', 'string', 'max:120'],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return [
            'nombre.required' => 'Ponle un nombre al tablero.',
            'nombre.max' => 'El nombre del tablero admite hasta 40 caracteres.',
            'celdas.max' => 'Un tablero admite hasta '.self::MAX_CELDAS.' celdas.',
            'celdas.*.carpeta.celdas.max' => 'Una carpeta admite hasta '.self::MAX_CELDAS.' celdas.',
            'celdas.*.carpeta.nombre.required_with' => 'Ponle un nombre a la carpeta.',
            'celdas.*.carpeta.nombre.max' => 'El nombre de la carpeta admite hasta 40 caracteres.',
            'celdas.*.carpeta.required_if' => 'Una carpeta debe traer sus celdas.',
            'celdas.*.carpeta.celdas.*.tipo.in' => 'Una carpeta no puede contener otras carpetas.',
            '*.texto_mostrado.required' => 'Cada celda necesita su texto.',
            '*.texto_mostrado.max' => 'El texto de una celda admite hasta 60 caracteres.',
            '*.texto_hablado.max' => 'Lo que dice una celda admite hasta 120 caracteres.',
            '*.pictograma.required_if' => 'Una palabra necesita su pictograma.',
            '*.audio_path.regex' => 'La dirección del audio no está permitida.',
            '*.audio_texto.required_with' => 'Un audio debe traer el texto para el que se generó.',
        ];
    }

    public function after(): array
    {
        return [function (Validator $validador) {
            if ($validador->errors()->isNotEmpty()) {
                return;
            }
            $celdas = $this->input('celdas', []);
            $this->revisarCeldas($validador, $celdas, 'celdas', true);

            $carpetas = 0;
            foreach ($celdas as $i => $celda) {
                if (($celda['tipo'] ?? null) !== 'carpeta') {
                    continue;
                }
                $carpetas++;
                // Una carpeta no lleva carpetas ni palabras de uso frecuente adentro (lo rechazaría la base de datos).
                $this->revisarCeldas($validador, $celda['carpeta']['celdas'] ?? [], "celdas.{$i}.carpeta.celdas", false);
            }
            if ($carpetas > self::MAX_CARPETAS) {
                $validador->errors()->add('celdas', 'Un tablero admite hasta '.self::MAX_CARPETAS.' carpetas.');
            }
        }];
    }

    /** @param array<int, array<string, mixed>> $celdas */
    private function revisarCeldas(Validator $validador, array $celdas, string $ruta, bool $esPrincipal): void
    {
        $vistos = [];
        foreach ($celdas as $i => $celda) {
            $orden = $celda['orden'] ?? null;
            if (isset($vistos[$orden])) {
                $validador->errors()->add("{$ruta}.{$i}.orden", 'Dos celdas no pueden tener la misma posición.');
            }
            $vistos[$orden] = true;

            if (! empty($celda['es_nucleo']) && ($celda['tipo'] ?? null) !== 'palabra') {
                $validador->errors()->add("{$ruta}.{$i}.es_nucleo", 'Solo una palabra puede estar siempre a la vista.');
            } elseif (! empty($celda['es_nucleo']) && ! $esPrincipal) {
                $validador->errors()->add("{$ruta}.{$i}.es_nucleo", 'Las palabras siempre a la vista solo van en el tablero principal, no dentro de una carpeta.');
            }
        }
    }
}
