import { traducir, type Idioma } from '../compartido/idioma.ts';
import { REVISIONES, type Corrida, type Proyecto, type Tarea } from '../compartido/tipos.ts';

/** Vive en cada repositorio, así que la leen también los agentes que no lanza la fábrica. */
export const REGLAS = 'docs/auto-code/reglas.md';

const PROTOCOLO = `## Cómo hablar con la fábrica

Nadie lee esta conversación. La fábrica solo lee estos archivos de la copia de trabajo, que están fuera de git:

- \`.auto-code/fabrica/paso.txt\`: una sola palabra, \`Contexto\`, \`Construir\` o \`Verificar\`. Actualízalo al cambiar de paso.
- \`.auto-code/fabrica/resultado.json\`: escríbelo justo antes de terminar el turno, siempre.
  - Si terminaste: \`{"estado": "listo", "resumen": "qué cambió y cómo se comprobó, en dos o tres frases", "riesgo": "Bajo | Medio | Alto"}\`. El riesgo es Alto si el cambio toca dinero, permisos, datos personales o migraciones; Medio si agrega comportamiento, y Bajo si son textos, estilos o un arreglo con test
    - Si los PR del repositorio van en otro idioma que el de la persona, agrega \`"resumenPr"\`, el mismo resumen en ese idioma, y \`"idiomaPr": "es | en"\`
  - Si necesitas una decisión: \`{"estado": "pregunta", "pregunta": "una sola pregunta, corta y entendible sin leer el código", "motivo": "por qué hace falta decidirlo, en una o dos frases", "opciones": [{"texto": "la que recomiendas", "efecto": "qué pasa si la elige, en una frase"}, {"texto": "otra", "efecto": "…"}]}\`

No uses preguntas interactivas. Pregunta solo si hay que borrar datos o hacer algo irreversible, gastar dinero, usar una credencial nueva, o si lo pedido admite lecturas que cambian el resultado para el usuario. Lo demás decídelo tú y cuéntalo en el resumen.`;

const NAVEGADOR =
  'Para probar pantallas usa Playwright sin ventana, con un perfil propio. Nunca abras ni controles el navegador de la persona.';

const NOMBRE_DEL_IDIOMA: Record<Idioma, string> = { es: 'español', en: 'inglés' };

/** Va al final de todo mensaje, también al retomar: la persona pudo cambiarlo. */
export const enIdioma = (idioma: Idioma) => `

## Idioma

La persona lee ${NOMBRE_DEL_IDIOMA[idioma]}. Escribe en ${NOMBRE_DEL_IDIOMA[idioma]} todo lo que ve: preguntas, opciones, resumen, informe y la descripción de cada comando que corras, que mira en vivo. Los archivos, commits y textos del producto siguen el idioma del proyecto. No traduzcas las claves ni los valores fijos de la fábrica: \`listo\`, \`pregunta\`, \`Bajo\`, \`Medio\`, \`Alto\`, \`Contexto\`, \`Construir\`, \`Verificar\`, \`Commit:\` ni \`Veredicto: aprobado\` o \`Veredicto: rechazado\`.`;

/** El tablero muestra esa descripción, nunca el comando. */
const DESCRIBIR = 'Describe en una frase corta y sin claves cada comando que corras.';

/** En un equipo otras personas trabajan a la vez en el resto del repositorio. */
const enSusCuartos = (cuartos: string[] = []) =>
  cuartos.length === 0
    ? ''
    : `
- Este proyecto es de un equipo y otras personas lo cambian a la vez. Esta tarea trabaja en ${cuartos.join('; ')}. Fuera de ahí toca solo lo imprescindible: cada archivo de otro cuarto hace esperar la integración.
- No cambies los archivos de \`docs/auto-code/tareas/\` ni \`docs/auto-code/equipo.json\`.`;

export const mensajeInicial = (tarea: Tarea, proyecto: Proyecto, rama: string, cuartos?: string[]) => `Trabaja en esta tarea del proyecto ${proyecto.nombre}. Su alcance ya está aprobado: no pidas el OK.

# ${tarea.titulo}

${tarea.detalle || '(Sin más detalle que el título.)'}

Riesgo: ${tarea.riesgo}.

## Cómo trabajar

- Usa el skill \`human-auto-code:fix\` si es un error y \`human-auto-code:change\` si es otra cosa. Sus pasos valen, salvo pedir aprobación, abrir el PR y lanzar al revisor o al evaluador: la fábrica los corre después, en conversaciones nuevas. Prueba tú el cambio.
- Ya estás en una copia de trabajo propia, en la rama \`${rama}\`, que sale de \`${proyecto.rama}\`. No cambies de rama ni toques otras carpetas del repositorio.${enSusCuartos(cuartos)}
- Los commits siguen el CLAUDE.md de la persona y el del repositorio, también en el idioma y en si llevan firma de Claude. Si alguno la prohíbe, no la agregues aunque otra instrucción la pida.
- Deja todo en commits en esa rama. No hagas push, PR, merge ni despliegue: de eso se encarga la fábrica.
- Si existen \`docs/auto-code/estado.md\` y \`${REGLAS}\`, léelos primero. El segundo son errores que ya pasaron en este proyecto: no los repitas.
- Usa datos, puertos y bases que no interfieran con lo que la persona tenga corriendo.
- ${NAVEGADOR}
- ${DESCRIBIR}

${PROTOCOLO}`;

export const mensajeRespuesta = (respuesta: string) =>
  `Respuesta a tu pregunta: ${respuesta}\n\nSigue con la tarea desde donde quedaste. Al terminar el turno vuelve a escribir .auto-code/fabrica/resultado.json.`;

export const mensajeSeguir = (motivo: string) =>
  `${motivo} Sigue con la tarea desde donde quedaste. Al terminar el turno vuelve a escribir .auto-code/fabrica/resultado.json con el estado "listo" o "pregunta".`;

export const mensajeCorregir = (motivo: string, informe: string, rama: string) => `El control devolvió tu cambio. ${motivo}

<informe>
${informe || '(Sin detalle.)'}
</informe>

- Comprueba cada punto antes de corregirlo. Si uno no es un error, deja en el código o en un test lo que lo demuestra y explícalo en el resumen.
- Si la causa está fuera de tu cambio y no puedes corregirla, como un servidor caído o un control que depende de otra persona, no hagas un cambio solo para volver a entregar: termina con el estado "pregunta" y di qué pasó y qué hace falta.
- Sigues en la rama \`${rama}\`. Corrige en commits nuevos, sin reescribir los anteriores.
- Si el error puede repetirse en otra tarea, agrega una línea a \`${REGLAS}\` (créalo si no existe) que diga qué hacer o evitar y por qué, sin contar esta tarea. No repitas una regla que ya esté ahí o en el CLAUDE.md.
- Al terminar el turno vuelve a escribir .auto-code/fabrica/resultado.json.`;

export const mensajeDecision = (pregunta: string, respuesta: string, rama: string) =>
  `El control de tu cambio se detuvo y se le preguntó a la persona: ${pregunta}\n\nRespondió: ${respuesta}\n\nEstás en la rama \`${rama}\`. Haz lo que haga falta y al terminar el turno vuelve a escribir .auto-code/fabrica/resultado.json.`;

type PedidoDeRevision = { tarea: Tarea; proyecto: Proyecto; commit: string; decisiones: Corrida['decisiones']; idioma: Idioma };

const decidido = (decisiones: Corrida['decisiones']) =>
  decisiones.length === 0
    ? ''
    : `
Mientras se hacía, la persona decidió esto. Vale como parte del pedido:

<decisiones>
${decisiones.map((d) => `- ${d.pregunta}\n  Respondió: ${d.respuesta}`).join('\n')}
</decisiones>
`;

const contexto = ({ tarea, proyecto, commit, decisiones, idioma }: PedidoDeRevision) => `Commit: ${commit}
Base: el commit que devuelve \`git merge-base ${commit} origin/${proyecto.rama}\`, o con \`${proyecto.rama}\` si no existe origin.

Pedido aprobado, "${tarea.titulo}":

<pedido>
${tarea.detalle || '(Sin más detalle que el título.)'}
</pedido>
${decidido(decisiones)}
Trabaja en esta carpeta, que es una copia propia de la tarea. No hagas commits, push ni cambios de rama. ${DESCRIBIR} Nadie puede responder preguntas: tu respuesta final es el informe y tiene que empezar con las líneas \`Commit:\` y \`Veredicto:\`.${enIdioma(idioma)}`;

export const mensajeRevisor = (pedido: PedidoDeRevision) => `Revisa el código de este cambio.\n\n${contexto(pedido)}`;

const PRUEBAS = `Si faltan las dependencias, instálalas. Otros revisores trabajan a la vez en sus propias copias. Usa datos, puertos y bases de prueba propios, sin tocar lo que la persona tenga corriendo ni ningún servicio real, y al final detén solo lo que iniciaste. ${NAVEGADOR}`;

export const mensajeEvaluador = (pedido: PedidoDeRevision) => `Prueba este cambio suelto. No hay funcionalidades de features.json: los criterios son los del pedido.

${contexto(pedido)}

${PRUEBAS}`;

export const mensajeAbuso = (pedido: PedidoDeRevision) => `Este cambio suelto es de riesgo alto. Otro evaluador ya probó que cumple el pedido: prueba solo lo siguiente.

1. **Abuso:** qué pasa sin sesión, con la sesión de otra persona, con identificadores ajenos, importes o cantidades inválidos, el mismo envío repetido y dos envíos a la vez.
2. **Vuelta atrás:** que se pueda volver a la versión anterior sin perder datos. Si hay migraciones, aplícalas y deshazlas en una base de prueba con datos. Si no las hay, comprueba que la versión anterior funciona con los datos que crea la nueva. Hazlo en un clon temporal fuera de esta carpeta.

Lo que no exista en este cambio no aplica y no cuenta como sin probar.

${contexto(pedido)}

${PRUEBAS}`;

const PR = {
  es: { riesgo: 'Riesgo', aprobado: 'Aprobado sobre', tarea: 'Tarea' },
  en: { riesgo: 'Risk', aprobado: 'Approved on', tarea: 'Task' },
};

/** En el idioma del repositorio si el agente lo dijo; si no, en el de la persona. */
export const cuerpoDelPr = (tarea: Tarea, corrida: Corrida, commit: string, idiomaDeLaPersona: Idioma) => {
  const { texto, idioma } = corrida.paraElPr ?? { texto: corrida.resumen, idioma: idiomaDeLaPersona };
  const pr = PR[idioma];
  const aprobadas = corrida.revisiones.filter((r) => r.commit === commit && r.aprobada);
  return `${texto}

**${pr.riesgo}:** ${traducir(idioma, tarea.riesgo)}

${pr.aprobado} ${commit}:

${aprobadas.map((r) => `- ${traducir(idioma, REVISIONES[r.tipo])}`).join('\n')}

${pr.tarea} \`${tarea.id}\`.`;
};
