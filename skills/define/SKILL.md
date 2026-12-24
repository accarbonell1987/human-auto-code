---
name: define
description: Fase 1. Úsalo cuando la persona cuenta una idea de producto o aplicación, al iniciar un proyecto o cuando el alcance cambia. Convierte la idea en una definición completa haciendo todas las preguntas necesarias en una sola tanda. Use it for new product ideas, such as "I have an app idea", "I want to build an app for...".
argument-hint: [idea]
model: opus
effort: high
---

Antes de empezar, lee `${CLAUDE_PLUGIN_ROOT}/REGLAS.md` y el `CLAUDE.md` del repositorio.

Idea: $ARGUMENTS

Objetivo: que después de esta fase no haga falta volver a preguntarle al usuario qué quiere; solo aprobará la lista de funcionalidades y revisará en las paradas. Todo lo que quede ambiguo aquí lo decidirá un agente por su cuenta.

1. Lee la idea y redacta lo que ya se puede inferir sin preguntar.
2. Prepara una sola tanda de preguntas, solo las que cambian lo que se construye. Para cada una ofrece opciones y marca la que recomiendas. Cubre:
   - Usuarios y problema: quién lo usa y qué resuelve.
   - Alcance de la primera versión: qué entra y qué queda explícitamente fuera.
   - Plataforma: web, móvil, CLI, API. Un usuario o varios, con o sin cuentas.
   - Datos: qué se guarda, de dónde viene, qué es sensible.
   - Integraciones y servicios externos, y si ya hay credenciales.
   - Restricciones: stack obligado, hosting, presupuesto, idioma de la interfaz.
   - Criterio de terminado: qué debe poder hacer el usuario para dar el proyecto por bueno.
3. Haz las preguntas juntas (con AskUserQuestion si está disponible) y espera las respuestas. Si una respuesta abre una duda que cambia el alcance, haz una segunda tanda corta; no más.
4. Escribe `docs/auto-code/definicion.md` con: resumen en un párrafo, usuarios, alcance (entra / no entra), plataforma y restricciones, datos, integraciones, criterio de terminado y, al final, "Preguntas para investigar" (lo que la fase 2 debe averiguar).
5. Crea `docs/auto-code/decisions.md` con los supuestos que hiciste sin preguntar.
6. Si la carpeta no está dentro de un repositorio git, ejecuta `git init` y haz el primer commit. Si ya lo está, crea una rama de trabajo y haz commit ahí.

Muéstrale al usuario la definición resumida y avisa que el trabajo sigue solo hasta que tengas la lista de funcionalidades para que la apruebe.
