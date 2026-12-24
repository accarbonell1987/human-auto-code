# Guía

[English](../en/guide.md) · [Volver al README](../../README.es.md)

## Instalar, actualizar, quitar

```bash
# Instalar
claude plugin install human-auto-code --marketplace accarbonell1987/human-auto-code

# O, antes de Claude Code 2.1.292
claude plugin marketplace add accarbonell1987/human-auto-code
claude plugin install human-auto-code@human-auto-code

# Actualizar
claude plugin update human-auto-code@human-auto-code

# Quitar
claude plugin uninstall human-auto-code@human-auto-code
```

Reinicia Claude Code después de instalar o actualizar. Para probar una copia local en una sesión, usa `claude --plugin-dir <carpeta-del-plugin>`.

Los comandos se escriben dentro de Claude Code, en la carpeta de tu proyecto. También puedes pedirlo con tus palabras: "arregla este error" alcanza para que Claude use el que corresponde. Las excepciones son `new-project` y `release`, que solo empiezan si los escribes.

## Empezar un producto nuevo

```
/human-auto-code:new-project una app de reservas para mi gimnasio
```

1. **Responde las preguntas.** Llegan juntas, cada una con una opción recomendada. Tómate tu tiempo: lo que quede ambiguo se decidirá por ti.
2. **Aprueba la lista de funcionalidades.** Ves qué podrá hacer cada tipo de usuario, qué queda fuera y en qué momentos se detendrá para que revises. Cambiarla ahora no cuesta código.
3. **Revisa en las paradas.** Son de 2 a 4. En cada una recibes qué se construyó, cómo probarlo y qué sigue. Di qué quieres cambiar o pide que siga.

El mismo comando retoma desde la fase pendiente. Cada fase también se puede ejecutar sola: `define`, `research`, `specify`, `build`, `evaluate`.

Si algo te necesita en el medio, como una contraseña o un servicio pago, la pregunta queda en `docs/auto-code/BLOQUEO.md` y el trabajo se detiene.

## Usarlo en un producto que ya existe

No necesitas las cinco fases. Empieza por saber en qué estado está:

```
/human-auto-code:review solo informe
```

Después, sin `solo informe`, también corrige los errores claros en un pull request y te pregunta solo las decisiones.

```mermaid
flowchart TD
  q{¿Qué necesitas?}
  q -->|Saber su estado| r[review]
  q -->|Agregar o cambiar algo| c[change]
  q -->|Algo falla| f[fix]
  q -->|Una pantalla mejor| i[interface]
  q -->|Menos código, mismo uso| s[simplify]
  r --> pr[Pull request verificado]
  c --> pr
  f --> pr
  i --> br[Cambios comprobados<br/>en tu rama]
  s --> br
  pr --> m([Tú lo integras])
  m --> p[release]
```

## Todos los comandos

Cada uno empieza con `/human-auto-code:`.

| Comando | Qué hace | Cuándo te pregunta |
|---|---|---|
| `new-project <idea>` | Recorre las cinco fases | Preguntas, lista de funcionalidades y paradas |
| `review [parte]` | Revisa el producto y corrige los errores claros en un PR. Con `solo informe` no cambia nada | Solo las decisiones, al final |
| `change <qué>` | Lleva un cambio hasta un PR probado | Una vez, para confirmar el alcance |
| `fix <qué falla>` | Reproduce el error, busca la causa y lo corrige con un test | Si hay más de un arreglo razonable |
| `interface <pantalla>` | Diseña o rediseña una pantalla y la comprueba en móvil y escritorio | Si hay dos direcciones muy distintas |
| `interface revisar <ruta>` | Revisa una pantalla sin cambiarla | No |
| `interface variantes <qué>` | Construye tres alternativas reales para comparar | Para elegir una |
| `simplify [rama]` | Quita código de más sin cambiar lo que hace | No |
| `release <qué> a <entorno>` | Revisa, te muestra el plan, publica, comprueba y sabe volver atrás | Siempre, antes de publicar |
| `release preparar` | Escribe tu documento de despliegue si no lo tienes | Para confirmarlo |
| `factory` | Abre el tablero para varios proyectos o un equipo | Mira [La fábrica](fabrica.md) |

Ninguno integra un pull request por su cuenta. `release` sigue tu documento de despliegue y espera tu OK. Solo la [fábrica](fabrica.md) integra sola, en los proyectos que registres en ella.

## Menos avisos de permiso

Un plugin no puede aprobar comandos por ti. Para que el trabajo autónomo no se detenga en cada paso, permite lo que te dé confianza en el `.claude/settings.json` de tu proyecto:

```json
{
  "permissions": {
    "allow": ["Bash(./init.sh)", "Bash(./scripts/verify.sh)", "Bash(git commit *)"]
  }
}
```

O abre Claude Code con `claude --permission-mode auto`. Hazlo en un repositorio que puedas restaurar y deja las credenciales de producción fuera de su alcance.

## Preguntas frecuentes

**¿Sirve para mi lenguaje o framework?** Sí, si el proyecto se puede levantar y probar desde la línea de comandos. Usa los comandos que tu repositorio ya tiene.

**¿Qué agrega a mi repositorio?** En un producto nuevo, `docs/auto-code/`, `init.sh` y `scripts/verify.sh`. En un cambio o arreglo suelto, solo el cambio. Mira [los archivos](como-trabaja.md#los-archivos-que-deja).

**¿Puedo detenerlo?** Sí, con Esc en cualquier momento. Para apagar el modo autónomo, borra `.auto-code/state/autonomo`.

**¿Puedo usar otro plugin de flujo de trabajo a la vez?** Mejor no en el mismo proyecto: dos procesos dan instrucciones que se contradicen.

**Se detuvo y no sé por qué.** Lee `docs/auto-code/BLOQUEO.md` y `docs/auto-code/estado.md`. Después `/human-auto-code:new-project` continúa.
