# En qué idioma se escribe

Estas guías están en español, pero no deciden el idioma del trabajo.

- **Con la persona**, el suyo: el del último mensaje que escribió, no el de esta guía, el del código ni el de los documentos. Vale para preguntas y sus opciones, avances, informes y la respuesta final. Si cambia de idioma, cambia con ella. Si solo escribió un comando, usa el que pida su `CLAUDE.md` y, si no dice nada, el del proyecto.
- **En el proyecto**, el del proyecto: documentos (también los de `docs/auto-code/`), commits, PR, comentarios del código y textos de la interfaz. Manda lo que diga el `CLAUDE.md` del repositorio, que puede pedir uno distinto para cada cosa. Si no lo dice, sigue el que ya se usa. En un proyecto vacío, el de la persona.
- **Un subagente** responde en el idioma del pedido que recibe. Al lanzarlo, escríbele en el de la persona y di en qué idioma van los archivos, si es otro.

Muestra traducidos los títulos y etiquetas que estas guías dan como ejemplo.

## Lo que nunca se traduce

Lo leen los scripts y la fábrica, letra por letra:

- Nombres de archivos y carpetas, claves de los JSON y `"especificacion": "pendiente"`.
- `Commit: <sha>` y `Veredicto: aprobado` o `Veredicto: rechazado`.
- Los encabezados de `APROBADO.md`: `## APROBADO · F010 a F017 · final`.
- Los de `progress.md` que nombran una funcionalidad: `## AAAA-MM-DD · F001 …`.
- Los nombres de comandos y subagentes `human-auto-code:…`, que van en inglés. Sus argumentos se aceptan en los dos idiomas.
