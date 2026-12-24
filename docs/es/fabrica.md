# La fábrica

[English](../en/factory.md) · [Volver al README](../../README.es.md)

Un tablero que corre en tu computadora. Tú escribes tareas; ella lanza un agente por proyecto, revisa lo que hacen, integra lo que pasa y te busca solo cuando algo necesita tu decisión.

Sirve cuando tienes varios proyectos, o una lista de tareas que no quieres empezar una por una. Para un solo cambio alcanza con `/human-auto-code:change`.

> **Antes de registrar un proyecto:** la fábrica integra en la rama que elijas sin preguntarte. Empieza con un proyecto que tenga buenos tests y una rama que no publique en producción.

## Abrirla

```
/human-auto-code:factory
```

Necesita Node 22.18 o más nuevo y Claude Code con la sesión iniciada. La primera vez tarda un par de minutos en instalarse. Se abre en `http://localhost:4750` y solo responde a tu computadora. `/human-auto-code:factory cerrar` la cierra; los agentes en marcha siguen, y el tablero los retoma al volver a abrirla.

Después, en el tablero:

1. **Registra un proyecto:** su carpeta, la rama donde se integra y el comando que lo verifica.
2. **Elige dónde viven sus tareas:** en Obsidian, como notas, o en el repositorio del proyecto. Lo segundo sirve para una persona o para [un equipo](equipos.md).
3. **Crea una tarea**, con su [tipo de trabajo](#tipo-de-trabajo) y su riesgo, y déjala en Lista.

Abre cada proyecto una vez con `claude` antes de registrarlo y acepta el aviso de confianza.

## La vida de una tarea

```mermaid
flowchart LR
  I[Idea] -->|tú decides| L[Lista]
  L -->|hay lugar| C[En curso]
  C --> R{Revisión}
  R -->|rechazada| C
  R -->|aprobada| M[Integrada]
  C -.->|una pregunta| D[Necesita tu decisión]
  R -.->|5 rechazos| D
  D -.->|respondes| C
```

- Una **Idea** solo queda anotada. Nada empieza hasta que esté en **Lista**.
- Avanzan hasta tres proyectos a la vez, con un agente construyendo en cada uno.
- Una tarea puede esperar a otra con **Empieza después de**.
- Cada tarea trabaja en su propia copia del repositorio. Tu carpeta no se toca.
- Puedes pausar un proyecto o todo sin perder el trabajo.
- Si pasas una tarea en curso a Idea, su agente se detiene. Al volverla a Lista, retoma.

Cuando un agente tiene una pregunta, ves el motivo y el efecto de cada opción. En macOS también te llega una notificación.

### Tipo de trabajo

Cada tarea dice cómo se hace. Si no eliges nada, es Automático.

| Tipo | Qué hace el agente | Comando que sigue |
|---|---|---|
| Automático | Mira el pedido y decide si es un error o un cambio | `fix` o `change` |
| Cambio | Agrega, cambia o quita algo que hace el producto | `change` |
| Error | Encuentra la causa, la corrige y deja un test | `fix` |
| Pantalla | Diseña o rediseña una pantalla y la prueba en móvil y escritorio | `interface` |
| Simplificar | Ordena el código sin cambiar lo que hace el producto | `simplify` |
| Revisar | No cambia nada: entrega un informe y propone tareas | `review`, solo informe |

- El tipo queda fijo cuando la tarea empieza. Si no encaja, el agente te pregunta en vez de forzarlo.
- Cuánto se revisa lo sigue decidiendo el riesgo. En Simplificar, el evaluador comprueba además que todo se comporte igual.
- Para un producto nuevo o una versión que se publica con etiqueta, usa los comandos del plugin.

**Revisar** termina en **Informe listo**, no en Integrada. El informe se lee en la tarea. Hasta diez hallazgos quedan como Ideas, con su tipo y su riesgo sugeridos: nada empieza hasta que tú las pases a Lista. Una tarea que espera a una revisión empieza cuando el informe está listo.

### Si tus tareas están en Obsidian

La fábrica crea una plantilla, una tabla y un Kanban. El Kanban necesita Obsidian 1.14 o más nuevo. También puedes escribir en la nota el tipo de trabajo y la dependencia, esta con un enlace, un título o una lista, incluso de otro proyecto:

```yaml
depende: "[[Otra tarea]]"
tipo: Error
```

La nota es el original. La fábrica cambia solo sus propiedades y agrega al final un registro y, si fue una revisión, su informe.

## Cuánto se revisa

El riesgo lo pones tú. El agente puede subirlo, nunca bajarlo.

| Riesgo | Por ejemplo | Qué tiene que aprobar |
|---|---|---|
| Bajo | Un texto, un estilo | La verificación del proyecto |
| Medio | Un comportamiento nuevo | Lo anterior, más el revisor de código y el evaluador |
| Alto | Dinero, permisos, datos personales, migraciones | Lo anterior, más una prueba de abuso y vuelta atrás |

```mermaid
flowchart TD
  a[Traer la rama de destino<br/>a la tarea] --> b[Correr la verificación<br/>del proyecto]
  b --> c[Revisiones según su riesgo,<br/>todas a la vez]
  c -->|Rechazada| back([Vuelve al agente])
  c -->|Todas aprueban el mismo commit| d[Integrar con un pull request]
  d --> e[Verificar la rama de destino]
  e -->|Pasa| ok([Integrada])
  e -->|Falla dos veces| f[Revertir] --> back
```

Nunca fuerza un push, y dos tareas del mismo proyecto nunca se integran a la vez. Si un rechazo puede repetirse, la lección queda en `docs/auto-code/reglas.md` y cada agente la lee antes de empezar.

## Producción

Producción empieza **bloqueada** en todos los proyectos. Para habilitarla, la fábrica tiene que hacer una copia de verdad y restaurarla con éxito.

```mermaid
flowchart LR
  a[Probar en<br/>desarrollo] --> b[Copia de<br/>seguridad]
  b --> c[Restaurar la copia<br/>en otro lugar]
  c --> d[Publicar]
  d --> e{¿Responde<br/>bien?}
  e -->|Sí| ok([Publicado])
  e -->|No| g[Volver a la<br/>versión anterior] --> r([Tarea reabierta])
```

Cómo se hace cada paso lo dice el repositorio, en `docs/auto-code/produccion.json`:

```json
{
  "version": "scripts/produccion/version.sh",
  "copia": "scripts/produccion/copia.sh",
  "restaurar": "scripts/produccion/restaurar.sh",
  "desarrollo": { "publicar": "scripts/produccion/dev.sh", "comprobar": "scripts/produccion/dev-comprobar.sh" },
  "publicar": "scripts/produccion/publicar.sh",
  "comprobar": "scripts/produccion/comprobar.sh",
  "volver": "scripts/produccion/volver.sh"
}
```

| Guion | Tiene que |
|---|---|
| `version` | Escribir el commit que está publicado ahora |
| `copia` | Dejar la base y los archivos en `$FABRICA_COPIA` |
| `restaurar` | Restaurarlos en un lugar descartable, nunca en producción, y fallar si faltan datos |
| `publicar` | Publicar `$FABRICA_COMMIT`. No va si se publica al integrar |
| `comprobar` | Fallar si `$FABRICA_COMMIT` no responde bien |
| `volver` | Regresar a `$FABRICA_ANTERIOR` |

`$FABRICA_REPO` es tu carpeta, donde están los archivos que git ignora, como `.env`. Usa `"desarrollo": null` si no existe ese entorno.

**Lee estos guiones antes de habilitar producción.** Cada uno tiene que tocar solo los contenedores y las bases de ese proyecto, y la fábrica no puede comprobarlo por ti. Si cambia la receta o un guion, producción se bloquea otra vez.

Las copias quedan en `~/.human-auto-code/fabrica/copias/` y no se borran solas. Tienen datos reales: protege esa carpeta.

## Conviene saber

- Se actualiza con el plugin: después de actualizarlo, vuelve a escribir `/human-auto-code:factory`. Tus proyectos y tareas quedan en `~/.human-auto-code/fabrica/` y no se tocan.
- Con varias cuentas en la CLI de GitHub, cada proyecto usa la que puede escribir en su repositorio.
- Los agentes usan tu cuenta de Claude, con permisos en modo `auto` y sin los servidores MCP del proyecto.
- El código se escribe con Sonnet, o con Opus si el riesgo es Alto. Las revisiones y las tareas de Revisar siempre van con Opus.
- Mientras hay trabajo, no deja que la Mac se duerma. Deja la tapa abierta y el cargador conectado.
- **Entregas**, la primera pantalla, muestra qué se terminó, qué llegó a cada entorno y qué está frenado. Si tu proyecto lo publica otro sistema, pon en sus ajustes una dirección que devuelva el commit publicado, como `{"version": "1.4.0+0a1b2c3"}`.
- Si falla la red o GitHub, reintenta al minuto, a los 3 y a los 10 antes de preguntarte.
