<?php

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schedule;

/*
| Tareas programadas. En producción las corre el servicio `scheduler` de docker-compose.prod.yml
| (`php artisan schedule:work`). Todas son de limpieza: no tocan avance, cuentos ni datos que la docente vea.
*/

// Tokens vencidos (alumnos: 8 h; personal: 12 h). Sin esto se acumulan los de quien no vuelve a entrar.
Schedule::command('sanctum:prune-expired', ['--hours' => 24])->dailyAt('03:00')->onOneServer();

// Trabajos fallidos de la cola de hace más de una semana, y lotes terminados.
Schedule::command('queue:prune-failed', ['--hours' => 168])->dailyAt('03:10')->onOneServer();
Schedule::command('queue:prune-batches', ['--hours' => 168])->dailyAt('03:15')->onOneServer();

// Ingresos que quedaron abiertos (la tablet se apagó sin «Salir»): se cierran cuando venció su token (8 h),
// para que el tiempo de uso del informe no cuente horas de más.
Schedule::call(function () {
    DB::table('ingresos')
        ->whereNull('fin_at')
        ->where('inicio_at', '<', now()->subHours(8))
        ->update(['fin_at' => DB::raw("inicio_at + interval '8 hours'")]);
})->name('cerrar-ingresos-abandonados')->hourly()->onOneServer();
