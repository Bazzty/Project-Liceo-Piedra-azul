# 📚 Leer para Todos — Espacio Digital de Fomento Lector Inclusivo

[![Licencia](https://img.shields.io/badge/Licencia-Pendiente-lightgrey.svg)](docs/legal-y-privacidad.md)
[![PWA](https://img.shields.io/badge/PWA-Offline--First-green.svg)]()
[![WCAG 2.1 AA](https://img.shields.io/badge/Accesibilidad-WCAG%202.1%20AA-orange.svg)]()

> **Ramas:** `main` (estable, lo que se despliega) · `develop` (integración) · `prototipo` (archivada, solo referencia). Ver [CONTRIBUTING.md](CONTRIBUTING.md).

**Proyecto de Vinculación con el Medio**  
* **Institución:** Universidad San Sebastián (Sede De la Patagonia, Puerto Montt)
* **Socio Comunitario:** Liceo Piedra Azul (Puerto Montt)
* **Carreras:** Ingeniería Civil Informática · Pedagogía Diferencial Advance · Ingeniería Civil Industrial Advance

---

## 👥 Equipo y contribuidores

Ordenados por volumen de trabajo en el repositorio (commits únicos en todas las ramas y PRs mergeados, sin contar bots; el trabajo en pareja figura como `Co-authored-by`).

| # | Persona | Perfil | Commits | PRs mergeados |
|---|---|---|---|---|
| 1 | <a href="https://github.com/Bazzty"><img src="https://github.com/Bazzty.png?size=80" width="60" height="60" alt="Foto de perfil de Bazzty"></a><br>Bastián Contreras | [@Bazzty](https://github.com/Bazzty) | 143 | 40 |
| 2 | <a href="https://github.com/bwnjawn"><img src="https://github.com/bwnjawn.png?size=80" width="60" height="60" alt="Foto de perfil de bwnjawn"></a><br>Benjam1n | [@bwnjawn](https://github.com/bwnjawn) | 35 | 2 |
| 3 | <a href="https://github.com/SebaRehbein"><img src="https://github.com/SebaRehbein.png?size=80" width="60" height="60" alt="Foto de perfil de SebaRehbein"></a><br>Seba Rehbein | [@SebaRehbein](https://github.com/SebaRehbein) | 4 | 2 |
| 4 | <a href="https://github.com/AngeloVargas-jpg"><img src="https://github.com/AngeloVargas-jpg.png?size=80" width="60" height="60" alt="Foto de perfil de AngeloVargas-jpg"></a><br>Angelo Vargas | [@AngeloVargas-jpg](https://github.com/AngeloVargas-jpg) | 2 | 1 |

### Trabajo de cada persona

- **Bastián Contreras (@Bazzty), responsable del repositorio** · oct–dic 2026. Migró el prototipo a `develop` y montó la base técnica: entorno Docker, API Laravel con PostgreSQL, CI (Pint, Larastan, Pest, Playwright y axe), CodeQL, hooks y normas de contribución. Construyó la voz del osito y los cuentos con IA (ElevenLabs y Piper), el backend de producción (alumno, actividades, tablero, revisión por servidor), la zona de calma, la agenda por niño, el panel docente y el responsive para tablets y móviles. Además coordinó las correcciones de QA y la preparación para el despliegue.
- **Benjam1n (@bwnjawn)** · oct–nov 2026. Escribió el prototipo inicial: inicializó el proyecto, la infraestructura de datos locales, los componentes base, el módulo de acceso con mosaico de alumnos y personaje guía, el módulo «Aprender», el tablero de comunicación con la API de ARASAAC, los audios locales con IA y las vistas de login y administrador. Después diseñó y entregó el **tablero de comunicación editable** (PLPA-109): editor en el panel docente, plantillas por niño, carpetas, teclado con el sonido de cada letra, audios con la voz del proyecto, migraciones y sus pruebas.
- **Seba Rehbein (@SebaRehbein)** · oct–dic 2026. Hizo que se lea en voz alta cada número del teclado de la tarjeta (PLPA-16) y corrigió el orden de sílabas antes que vocales, las flechas grandes y las instrucciones del osito (PLPA-106). Desarrolló la **tienda del osito** (PLPA-123): monedas por esfuerzo, colores y ropa para el osito y el apoyo PIE «Sin tienda». Colaboró en las confirmaciones propias, la tabla de cuentos y la barra lateral del panel docente (PLPA-117). Gran parte de su trabajo entró a `develop` dentro de PRs de integración como coautor.
- **Angelo Vargas (@AngeloVargas-jpg)** · oct 2026. Trabajó la **vista docente** del prototipo, los cuentos, el personaje y la corrección de errores de audios. Coautor de la migración del prototipo a `develop` (PLPA-67).

Lista automática: [Contributors](https://github.com/Bazzty/Project-Liceo-Piedra-azul/graphs/contributors). ¿Contribuiste y no apareces? Abre un PR agregándote a esta sección.

---

## 🎯 Propósito del Proyecto

**"Leer para Todos"** es una aplicación web progresiva (PWA) de fomento lector adaptada con Sistemas Aumentativos y Alternativos de Comunicación (SAAC). Diseñada para niños y niñas de Prekínder y Kínder con Necesidades Educativas Especiales (NEE) y Trastorno del Espectro Autista (TEA). 

---

## 🛠️ Stack Tecnológico & Estrategia de Recursos

### Frontend (`/frontend`)

* **Core:** React 19 + TypeScript + Vite
* **Estilos & Accesibilidad:** Tailwind CSS (Bajo estímulo visual / Ley TEA 21.545) + Lucide Icons
* **Modo Offline & PWA:** `vite-plugin-pwa` + Workbox
* **Base de Datos Local:** Dexie.js (IndexedDB) para cuentos y progreso offline
* **Gestión de Estado:** Zustand (Estado UI) + TanStack Query (API)

### 🎙️ Voz (texto a voz)

1. **ElevenLabs (API, voz principal):** el backend genera un `.mp3` por página o ítem con una voz única en español, cuando la docente pulsa «Generar audio» (dentro de esa misma petición). La clave de la API vive solo en el servidor. La docente no graba audios.
2. **Piper (local, $0, respaldo):** si la API falla, el servidor genera el audio con Piper. (Aún no hay tope mensual de caracteres ni regeneración automática con ElevenLabs: ver [docs/pendientes-voz-api.md](docs/pendientes-voz-api.md).) El driver se elige con `TTS_DRIVER`. Viene instalado en la imagen de Docker (Piper 1.8.0, voz `es_MX-claude-high`, MP3 con `lame`); para probarlo: `docker compose exec worker sh -c 'echo Hola | $PIPER_BINARIO -m $PIPER_VOZ -f /tmp/hola.wav'`.
3. **Último recurso:** `speechSynthesis` del navegador si falta el audio.

### 🖼️ Catálogo de Pictogramas e Imágenes Reales

* **ARASAAC:** Catálogo oficial en formato vectorial/PNG para asociación palabra-imagen.
* **Imágenes propias:** en el editor del tablero la docente puede subir una foto o hacer un dibujo para una celda (sin fotos de los niños).

## 📁 Estructura del Proyecto

```text
Project-Liceo-Piedra-azul/
├── README.md                      # Documentación general del proyecto
├── .gitignore                     # Archivos ignorados por Git
├── backend/                       # Backend (Laravel 12, API /api/v1)
├── docs/                          # Decisiones, despliegue, privacidad, modelo de datos y QA (ver docs/README.md)
└── frontend/                      # Aplicación Frontend (React + TypeScript + Vite + PWA)
    ├── public/                    # Archivos estáticos y recursos locales (Modo Offline)
    │   ├── favicon.ico
    │   ├── manifest.webmanifest   # Configuración PWA (Nombre, colores, íconos)
    │   ├── icons/                 # Íconos PWA (192x192, 512x512)
    │   ├── audio/                 # Audios pre-generados (.mp3 con la voz del osito)
    │   │   ├── cuentos/           # Páginas de los cuentos que trae la app
    │   │   ├── fonemas/           # Vocales y sílabas
    │   │   ├── interfaz/          # Instrucciones y refuerzo de las pantallas del niño
    │   │   ├── palabras/ textos/  # Palabras de los juegos y textos del tablero
    │   │   └── personaje/ pictogramas/
    │   └── pictogramas/arasaac/   # Pictogramas PNG de ARASAAC (licencia CC BY-NC-SA)
    ├── src/                       # Código fuente (capas: app → features → shared)
    │   ├── app/                   # Rutas (routes.ts), guardias de acceso y layouts que arman las features
    │   ├── features/              # Una carpeta por área: acceso, aprender, docente, tablero, tareas, estrellas…
    │   │   └── <feature>/         # pages/ y components/ propios de esa área
    │   ├── shared/                # Lo común: ui/ (botón, modal…), components/, hooks/, store/ (Zustand), audio/
    │   ├── api/                   # Cliente de datos por recurso (usa la API del backend, /api/v1)
    │   ├── db/                    # Caché local IndexedDB (Dexie)
    │   ├── mocks/                 # Contenido inicial que se siembra en IndexedDB (cuentos, niveles, tableros); sin datos de niños
    │   ├── styles/                # Temas de bajo estímulo y estilos de lectura
    │   ├── test/                  # Setup de Vitest y Testing Library
    │   └── main.tsx               # Punto de entrada de React
    ├── e2e/                       # Pruebas de punta a punta con Playwright (+ revisión WCAG con axe)
    ├── index.html                 # Plantilla HTML base
    ├── package.json               # Dependencias y scripts de Node.js
    ├── postcss.config.js          # Configuración de PostCSS
    ├── tailwind.config.js         # Configuración de Tailwind CSS (Paleta bajo estímulo Ley TEA)
    ├── tsconfig.json              # Configuración de TypeScript
    └── vite.config.ts             # Configuración de Vite y vite-plugin-pwa
```


---

# ⚡ Guía de Inicio Rápido

1. **Clonar repositorio y cambiar a la rama develop:**
   ```bash
   git clone https://github.com/Bazzty/Project-Liceo-Piedra-azul.git
   cd Project-Liceo-Piedra-azul
   git checkout develop
   ```

2. **Instalar los hooks de commit (en la raíz, valida `feat(PLPA-n): ...`):**
   ```bash
   npm install
   ```

3. **Levantar el entorno con Docker (solo necesitas Docker; en Windows, WSL2 con el proyecto dentro de WSL):**
   ```bash
   make setup   # la primera vez: construye la imagen, instala dependencias, genera la clave y crea las tablas
   make up      # los días siguientes
   ```
   | Servicio | Contenedor | Dirección |
   |---|---|---|
   | Web (Vite, React) | `liceo-web` | [http://localhost:5173](http://localhost:5173) |
   | API (Nginx + PHP-FPM) | `liceo-nginx`, `liceo-php` | [http://localhost:8000](http://localhost:8000) |
   | PostgreSQL | `liceo-db` | `localhost:5432` |

   Además corre un `worker` (`liceo-worker`) para la cola de trabajos (en producción también un `scheduler` con las tareas de limpieza). Otros comandos: `make shell` (terminal de PHP), `make logs s=worker`, `make psql`, `make down`. Si ya usas el puerto 8000 o 5173, cámbialo en `.env` (`WEB_PORT`, `VITE_PORT`).

   *Solo el frontend, sin Docker:* `cd frontend && npm install && npm run dev`.

   **Generar el audio de un cuento (API de voz).** El servidor crea un MP3 por página: ElevenLabs si está configurado y, si no responde, Piper (local). Un mismo texto no se genera dos veces.
   1. En `backend/.env` (nunca en git ni en el chat): `ELEVENLABS_API_KEY=` y `ELEVENLABS_VOICE_ID=`. Sin ellos se usa Piper. `TTS_DRIVER=piper` fuerza solo la voz local.
   2. Crea el primer administrador: `docker compose exec --user www-data app php artisan admin:crear correo "Nombre"` (la clave se muestra una sola vez).
   3. La docente entra por `/profesor/login` con la cuenta creada por `admin:crear` (o por el admin en Panel → Cuentas) y cambia la clave temporal en el primer ingreso.
   4. Panel docente → Cuentos → escribe el texto → **Generar audio** → guarda. El lector del niño lo reproduce.

4. **Probar la PWA y compilación:**
   ```bash
   npm run build
   npm run preview
   ```

**Despliegue en un servidor con Docker:** ver [docs/despliegue.md](docs/despliegue.md).

---

# 🔀 Flujo de Trabajo

1. Crea tu rama desde `develop`: `feature/PLPA-n-descripcion` o `fix/PLPA-n-descripcion`.
2. Haz commits con la clave Jira: `feat(PLPA-n): descripción`. Un hook los valida; sin clave el commit falla.
3. Sube tu rama con `git push` y abre un Pull Request hacia `develop`.
4. El responsable del repositorio revisa y hace el merge con **Squash**: queda un commit por ticket.

`main` y `develop` están protegidas: no se hace push directo ni se mergea sin PR. Solo el responsable del repositorio puede mergear. Detalle de ramas y commits en [CONTRIBUTING.md](CONTRIBUTING.md).

> **Si ya clonaste el repositorio:** tras `git pull origin develop`, corre `npm install` en la raíz para activar el hook de commits.

---

# 🤝 Comunidad y seguridad

- [CONTRIBUTING.md](CONTRIBUTING.md): cómo contribuir.
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md): normas de convivencia.
- [SECURITY.md](SECURITY.md): cómo reportar una vulnerabilidad (de forma privada).
- Licencias de recursos y privacidad de datos: [docs/legal-y-privacidad.md](docs/legal-y-privacidad.md).
