<img src="docs/marca/logo.svg" alt="Human-Auto-Code" width="360">

# Human-Auto-Code

[English](README.md) · **Español**

Un plugin de Claude Code que lleva software de la idea a producción y te busca solo cuando la decisión es realmente tuya.

Cuentas qué quieres. Claude hace sus preguntas una sola vez, investiga, escribe una lista de funcionalidades para que la apruebes, las construye con tests y le pide a otro agente que intente romper el resultado antes de darlo por terminado. Si tienes varios proyectos, o un equipo, la **fábrica** reparte el trabajo e integra lo que pasa la revisión.

```mermaid
flowchart LR
  idea([Tu idea]) --> A[1 · Definir]
  A --> B[2 · Investigar]
  B --> C[3 · Especificar]
  C --> D[4 · Construir]
  D --> E[5 · Evaluar]
  E --> done([Producto funcionando])
  you1{{Respondes<br/>las preguntas}} -.-> A
  you2{{Apruebas la lista de<br/>funcionalidades}} -.-> C
  you3{{Lo pruebas en<br/>2 a 4 paradas}} -.-> D
```

## Instalar

Necesitas [Claude Code](https://code.claude.com/docs/en/overview) y git. La [CLI de GitHub](https://cli.github.com) hace falta para los pull requests, y Node 22.18 o más nuevo para la fábrica.

```bash
claude plugin install human-auto-code --marketplace accarbonell1987/human-auto-code
```

Con una versión de Claude Code anterior a la 2.1.292, usa dos comandos:

```bash
claude plugin marketplace add accarbonell1987/human-auto-code
claude plugin install human-auto-code@human-auto-code
```

## Primeros pasos

Abre Claude Code en la carpeta de tu proyecto y elige tu caso:

| Tienes | Escribe |
|---|---|
| Una idea y una carpeta vacía | `/human-auto-code:new-project una app de reservas para mi gimnasio` |
| Un producto que ya existe | `/human-auto-code:review solo informe` |
| Algo para agregar o cambiar | `/human-auto-code:change que el cliente pueda cancelar su reserva` |
| Algo que falla | `/human-auto-code:fix el total no descuenta la promoción` |
| Varios proyectos, o un equipo | `/human-auto-code:factory` |

`review solo informe` es una forma segura de probarlo: lee tu producto, lo ejecuta y te dice qué encontró, sin cambiar código. La [guía](docs/es/guia.md) recorre todos los comandos.

## Qué lo hace distinto

- **Te pregunta en momentos conocidos.** Todas las preguntas van juntas, no una cada diez minutos.
- **Quien escribe el código no lo aprueba.** Un agente independiente usa la aplicación corriendo y comprueba cada criterio. Su aprobación vale para un solo commit: si cambias el código, deja de contar.
- **No puede decir "listo" antes de tiempo.** En modo autónomo, un hook mantiene a Claude trabajando mientras fallen los tests o falten funcionalidades, con topes para que no siga para siempre.
- **La memoria está en tu repositorio.** Las decisiones, el avance y las revisiones son archivos de texto en `docs/auto-code/`. Cierra la sesión, cambia de computadora y sigue desde donde quedó.
- **Mandan tus reglas.** Tu `CLAUDE.md`, tu estilo de código y tu forma de desplegar van primero. El plugin pone el proceso, no el gusto.

## Documentación

| Lee | Para |
|---|---|
| [Guía](docs/es/guia.md) | Instalarlo, empezar y saber qué comando usar |
| [Cómo trabaja](docs/es/como-trabaja.md) | Entender las fases, los agentes y los archivos |
| [La fábrica](docs/es/fabrica.md) | Llevar varios proyectos desde un tablero, hasta producción |
| [Equipos](docs/es/equipos.md) | Compartir un proyecto sin pisarse |
| [Desarrollo](docs/es/desarrollo.md) | Cambiar el propio plugin |

## Estado

Las cinco fases y los comandos para productos que ya existen están en uso diario. La fábrica se desarrolla y se usa en macOS; en Linux no está probada y Windows no está soportado. Los proyectos de equipo son **experimentales**: se probaron con varias fábricas y agentes simulados, todavía no con un equipo completo durante un tiempo.

Claude te habla en tu idioma. El tablero de la fábrica está en español e inglés. Las instrucciones internas del plugin están escritas en español.

Los agentes trabajan con tu cuenta de Claude y consumen su cupo. El trabajo autónomo puede consumir mucho, así que empieza por algo chico.

## Aportar y licencia

Mira [CONTRIBUTING.es.md](CONTRIBUTING.es.md) y [SECURITY.md](SECURITY.md). Se publica con [licencia MIT](LICENSE). Parte de ideas de otros proyectos, reconocidos en [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
