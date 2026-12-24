# Equipos

[English](../en/teams.md) · [Volver al README](../../README.es.md)

> **Experimental.** Se probó con varias fábricas que se reparten tareas y agentes simulados. Pruébalo primero en un proyecto donde un error salga barato.

Varias personas pueden trabajar en el mismo proyecto, cada una con su computadora, su cuenta de Claude y su fábrica. No hay un servidor que instalar ni pagar: lo que comparten vive en el repositorio del proyecto.

```mermaid
flowchart TB
  subgraph repo [El repositorio del proyecto]
    t[Tareas]
    p[Cuartos y personas]
    k[Llaves: quién tiene qué]
    r[Reglas y decisiones]
  end
  ana[Computadora de Ana<br/>fábrica + Claude] <--> repo
  beto[Computadora de Beto<br/>fábrica + Claude] <--> repo
  caro[Computadora de Caro<br/>fábrica + Claude] <--> repo
```

| Se comparte, por el repositorio | Queda en cada computadora |
|---|---|
| Las tareas y su estado | La cuenta de Claude y su consumo |
| Quién trabaja en qué | Las conversaciones con los agentes |
| Decisiones, reglas aprendidas y documentos | Claves, contraseñas y archivos `.env` |

## Cómo no se pisan

El proyecto se divide en **cuartos**: grupos de carpetas que se pueden cambiar sin tocar las demás. En cada cuarto trabaja un solo agente a la vez, sea de quien sea. Lo que usan todos, como las rutas o el esquema de la base, es el **pasillo**.

Para empezar una tarea, una fábrica necesita la **llave** de cada cuarto que toca. Quien decide es el servidor de git, así que dos personas nunca tienen la misma.

```mermaid
sequenceDiagram
  participant A as Fábrica de Ana
  participant G as Repositorio
  participant B as Fábrica de Beto
  A->>G: Quiero la llave de "pagos"
  G-->>A: Es tuya
  B->>G: Quiero la llave de "pagos"
  G-->>B: La tiene Ana
  Note over B: Toma una tarea de otro cuarto
  A->>G: Integro mi cambio y devuelvo la llave
  B->>G: Quiero la llave de "pagos"
  G-->>B: Es tuya
```

- Una tarea consigue todas sus llaves o ninguna.
- Los cambios se integran de a uno.
- Si un cambio termina tocando otro cuarto, espera esa llave antes de integrarse.
- Si una computadora se apaga, a los 30 minutos otra puede tomar su tarea, y la empieza desde cero.
- Una tarea en pausa, o con una pregunta, sigue siendo tuya, pero sus cuartos quedan libres.

Cada tablero se actualiza cada 20 segundos, así que ves quién trabaja en qué con poca demora.

## Preparar el proyecto

Lo hace una vez quien administra:

1. Abre la fábrica, registra el proyecto y elige **En su repositorio, para un equipo**. Eso crea `docs/auto-code/equipo.json`, contigo como administrador.
2. Define las personas y los cuartos en ese archivo. Puedes pedírselo a Claude: "propón los cuartos de este proyecto".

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

| Clave | Qué es |
|---|---|
| `personas` | Quiénes son, por usuario de GitHub. `administra` marca a quien administra |
| `cuartos` | Los cuartos, con sus carpetas y quién responde por cada uno |
| `pasillo` | Lo común. Lo que no está en ningún cuarto también cuenta como pasillo |

Para elegir los cuartos, mira qué archivos cambian juntos en los últimos pull requests. Sin cuartos, el equipo avanza una tarea por vez.

## Invitar a alguien

1. Dale permiso de escritura en el repositorio de GitHub.
2. Agrega su usuario de GitHub en `personas`.
3. Esa persona [instala el plugin](guia.md#instalar-actualizar-quitar), clona el repositorio, abre su fábrica y registra el proyecto de la misma forma.

Para sacar a alguien, quítale el acceso en GitHub y bórralo de `personas`.

## Revisiones

Una tarea de [Revisar](fabrica.md#tipo-de-trabajo) no toma ningún cuarto, así que nadie espera por ella. El informe y las tareas que propone se suben al repositorio y los ve todo el equipo.

Un problema de seguridad que alguien podría aprovechar hoy **no se sube**. Lo ve solo quien hizo la revisión, en su tablero, y esa persona decide con quién compartirlo.

## Quién puede hacer qué

| | Cualquiera del equipo | Quien administra |
|---|---|---|
| Crear tareas | Sí | Sí |
| Pasar a Lista tareas de riesgo Bajo y Medio | Sí | Sí |
| Pasar a Lista tareas de riesgo Alto | No | Sí |
| Publicar en producción | No | Sí |

Estas reglas cuidan el orden, no la seguridad. Quien puede escribir en el repositorio podría saltárselas, así que protege las ramas importantes en GitHub.

## Límites de hoy

- Crear o editar una tarea sube un commit a la rama de destino. Si está protegida, el equipo necesita permiso para subir ahí.
- Entregas, el consumo y las revisiones muestran solo lo que hizo tu computadora.
- Todos tienen que usar la misma versión del plugin. Antes de la 0.19 la fábrica no conoce las tareas de Revisar y las tomaría como un cambio.

**Previsto, todavía no disponible:** una memoria de lecciones con su autor y contexto, un tablero común con los resultados de todos, un aviso antes de que dos cambios choquen y pasar una tarea a medio hacer a otra persona.
