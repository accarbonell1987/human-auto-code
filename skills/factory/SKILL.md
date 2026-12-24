---
name: factory
description: Abre, cierra o dice cómo está la fábrica, el tablero local que toma tareas y lanza agentes en los proyectos de la persona. Úsalo cuando pidan abrir, cerrar, instalar o actualizar la fábrica, o sumar un proyecto de equipo. Use it to "open the factory", "close the factory", "invite someone to a project".
argument-hint: '[abrir (open) | cerrar (close) | estado (status)]'
---

Pedido: $ARGUMENTS

Responde en el idioma de la persona, según `${CLAUDE_PLUGIN_ROOT}/guias/idioma.md`.

```bash
bash "${CLAUDE_PLUGIN_ROOT}/scripts/fabrica.sh" abrir    # o cerrar, o estado
```

La primera vez, y al cambiar de versión, instala sus dependencias: dale hasta cinco minutos. Queda abierta en `http://localhost:4750` aunque termine esta conversación, y solo responde a esa máquina. Si falla, di qué pasó con las palabras del guion y no la inicies de otra forma. Desde ahí la persona registra sus proyectos y crea las tareas: no lo hagas por ella salvo que lo pida.

## Proyectos de equipo

Cada persona tiene su fábrica en su máquina, y lo común vive en el repositorio del proyecto. Para sumar a alguien:

1. Quien administra lo invita al repositorio en GitHub, con permiso de escritura.
2. Lo agrega en `docs/auto-code/equipo.json`, en la rama de destino:

```json
{
  "version": 1,
  "personas": {
    "ana": { "nombre": "Ana", "administra": true },
    "beto": { "nombre": "Beto" }
  },
  "cuartos": {
    "pagos": { "carpetas": ["src/pagos"], "responde": "beto" },
    "catalogo": { "carpetas": ["src/catalogo", "src/buscador"], "responde": "ana" }
  },
  "pasillo": { "carpetas": ["src/rutas.ts"], "responde": "ana" }
}
```

   - Cada persona va con su usuario de GitHub. Solo quien administra pasa a Lista tareas de riesgo Alto y publica en producción.
   - Un cuarto son las carpetas que se pueden cambiar sin tocar las de otro: en cada uno trabaja un agente a la vez, de cualquier máquina. Sepáralos mirando qué archivos cambian juntos en los últimos PR, no por gusto.
   - El pasillo es lo que tocan todos, como las rutas o el esquema de la base. Lo que no está en ningún cuarto también cuenta como pasillo.
3. La persona clona el repositorio, abre su fábrica y lo registra con "En su repositorio, para un equipo".

Si te piden armar el plano, propón los cuartos y espera el OK antes de escribirlos: deciden quién puede trabajar a la vez.
