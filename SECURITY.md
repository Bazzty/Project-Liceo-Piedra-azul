# Política de seguridad

Este proyecto trata datos de niños y niñas con NEE/TEA: una vulnerabilidad puede afectar a menores. Gracias por reportarla con cuidado.

## Cómo reportar

**No abras un issue público.** Usa el reporte privado de GitHub:
[Security → Report a vulnerability](https://github.com/Bazzty/Project-Liceo-Piedra-azul/security/advisories/new).

Incluye, si puedes: qué pasa, pasos para reproducirlo, el impacto y la versión o rama afectada. No incluyas datos reales de estudiantes.

## Qué esperar

- Acuse de recibo en un plazo de 5 días hábiles.
- Evaluación y plan de corrección según la gravedad; te avisaremos cuando esté resuelto.
- Reconocimiento en las notas del cambio, si lo deseas.

## Alcance

Se mantiene la rama `main` (estable). `develop` es integración y `prototipo` está archivada.

## Si encuentras un secreto en el repositorio

Avísanos por el mismo canal. Las claves (`ELEVENLABS_API_KEY`, `APP_KEY`, contraseñas de base de datos) viven solo en `.env`, que está ignorado por git: nunca se suben ni se comparten por chat. Una clave expuesta se revoca y se rota; borrarla del historial no basta.

## Buenas prácticas para contribuidores

- Usa `.env.example` como base y nunca hagas commit de `.env`.
- No subas datos reales de estudiantes, fotos de niños ni dumps de base de datos.
- Más detalle en [docs/legal-y-privacidad.md](docs/legal-y-privacidad.md) y en la sección *Seguridad* de [CONTRIBUTING.md](CONTRIBUTING.md).
