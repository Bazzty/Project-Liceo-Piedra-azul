<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Str;

class CrearAdmin extends Command
{
    protected $signature = 'admin:crear {email : Correo de la cuenta} {nombre : Nombre completo}';

    protected $description = 'Crea una cuenta de administrador con una clave temporal (sirve también en producción)';

    public function handle(): int
    {
        $email = mb_strtolower(trim($this->argument('email')));

        if (! filter_var($email, FILTER_VALIDATE_EMAIL)) {
            $this->error('El correo no es válido.');

            return self::FAILURE;
        }

        // No se toca una cuenta existente: restablecer su clave es cosa del panel, no de este comando.
        if (User::where('email', $email)->exists()) {
            $this->error("Ya existe una cuenta con el correo {$email}. No se modificó.");

            return self::FAILURE;
        }

        $clave = Str::password(16, symbols: false);
        User::create([
            'nombre' => trim($this->argument('nombre')),
            'email' => $email,
            'password' => $clave,
            'rol' => 'admin',
            'activo' => true,
            'debe_cambiar_clave' => true,
        ]);

        $this->info("Administrador creado: {$email}");
        $this->line("Contraseña temporal: {$clave}");
        $this->warn('Guárdala ahora: no se vuelve a mostrar. Deberá cambiarla al ingresar.');

        return self::SUCCESS;
    }
}
