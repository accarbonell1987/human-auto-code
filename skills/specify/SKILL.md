---
name: specify
description: Fase 3. A partir de la definición y la investigación genera la especificación, la lista de funcionalidades verificables y los scripts de entorno y verificación. Úsalo antes de construir. In English, "write the spec".
model: opus
effort: high
---

Antes de empezar, lee `${CLAUDE_PLUGIN_ROOT}/REGLAS.md` y el `CLAUDE.md` del repositorio.

Lee `docs/auto-code/definicion.md` y todo `docs/auto-code/research/`.

1. Escribe `docs/auto-code/spec.md`: arquitectura, stack con versiones, modelo de datos, pantallas o endpoints, y estructura de carpetas. Describe el producto y las interfaces entre partes; no dictes la implementación línea por línea, porque un error aquí se arrastra a todo lo demás.

2. Escribe `docs/auto-code/features.json`. Cada funcionalidad es algo que un usuario puede hacer de punta a punta, no una tarea técnica. Ordénalas por prioridad de modo que cada una se apoye en las anteriores; la primera es siempre el esqueleto que arranca y pasa la verificación. Formato exacto (el hook de cierre cuenta las líneas `"passes": false`):

```json
{
  "especificacion": "pendiente",
  "paradas": ["F001"],
  "features": [
    {
      "id": "F001",
      "prioridad": 1,
      "titulo": "El usuario puede crear una nota",
      "criterios": [
        "Al enviar el formulario con título, la nota aparece en la lista sin recargar",
        "Con el título vacío se muestra un error y no se guarda nada",
        "La nota sigue ahí después de reiniciar la aplicación"
      ],
      "verificacion": "Abrir /notas, crear una nota, recargar y comprobar que persiste",
      "passes": false
    }
  ]
}
```

   Criterios observables y comprobables, incluidos los casos de error. Cubre todo el alcance de la definición: lo que no esté en esta lista no se va a construir.

   `paradas` son las funcionalidades tras las cuales la construcción se detiene para que el usuario revise. Marca entre 2 y 4: el esqueleto que arranca, la que completa el primer recorrido útil de un usuario de punta a punta y, si el proyecto es grande, puntos intermedios donde haya algo nuevo que probar. En un proyecto de hasta cinco funcionalidades basta con una. La última funcionalidad no hace falta marcarla: ahí va la evaluación final.

3. Escribe `docs/auto-code/tablero.json`, que agrupa las funcionalidades para la página de avance (ver "Tablero de avance" en REGLAS.md):

```json
{
  "proyecto": "Nombre del proyecto",
  "idioma": "es",
  "ramaBase": "develop",
  "artifact": { "slug": "", "url": "" },
  "partes": [
    {
      "id": "base",
      "nombre": "Base de la plataforma",
      "descripcion": "Qué agrupa, en una frase",
      "features": ["F001", "F002"]
    }
  ],
  "hitos": [
    {
      "titulo": "Criterio de terminado",
      "descripcion": "Un paso se cumple cuando están hechas todas sus funcionalidades.",
      "etiqueta": "pasos cumplidos",
      "items": [{ "nombre": "1. El usuario crea una nota", "features": ["F001"] }]
    }
  ]
}
```

   - `partes`: las partes del producto como las reconoce el usuario (superficies, consolas, módulos), incluida la base que no tiene pantalla. Cada funcionalidad está en exactamente una parte.
   - `hitos`: el criterio de terminado de `definicion.md`, cada punto con las funcionalidades que lo cumplen. Puede haber más de un grupo (por ejemplo, una lista anexa de casos).
   - `ramaBase`: la rama contra la que van los pull requests del repositorio. Omítela si no se trabaja con PR.

4. Crea `init.sh` (instala dependencias, prepara la base de datos, levanta la aplicación y hace una comprobación mínima de que responde) y `scripts/verify.sh` (lint, tipos y tests; sale con código distinto de 0 si algo falla). Hazlos ejecutables. Deben funcionar desde un clon limpio. Si el repositorio ya tiene comandos de instalación, build, lint o test, estos scripts los llaman en vez de duplicarlos, y si ya existe un `init.sh` o `scripts/verify.sh`, amplíalo sin romper lo que hacía.

5. Repasa la especificación contra la definición: cada punto del alcance debe tener al menos una funcionalidad, y ninguna funcionalidad debe salirse del alcance.

6. Crea la página del tablero (REGLAS.md, "Tablero de avance") y guarda su `slug` y `url` en `tablero.json`.

7. Escribe `docs/auto-code/estado.md` y haz commit.

8. **Pide la aprobación de la lista.** Es la última consulta antes de construir, y corregir aquí no cuesta código. Muéstrale al usuario, en lenguaje simple y sin nombres técnicos:
   - qué va a poder hacer cada tipo de usuario, agrupado por partes del producto;
   - qué queda fuera;
   - en qué momentos se detendrá para que revise, y qué podrá probar en cada uno;
   - las decisiones que tomaste por él y que más cambian el resultado, cinco como máximo.

   Termina el turno y espera su respuesta. Si pide cambios, aplícalos en la especificación y muestra solo lo que cambió. Cuando apruebe, cambia `especificacion` a `"aprobada AAAA-MM-DD"`, anótalo en `decisions.md` y haz commit. No empieces a construir antes.
