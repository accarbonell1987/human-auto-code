---
name: interface
description: Diseña, construye, rediseña o revisa pantallas de un producto (tienda, panel, consola, formularios, widget) y las comprueba en el navegador en móvil y escritorio. No es para landings ni webs de marketing. In English, "build this screen", "redesign the dashboard".
argument-hint: '[qué pantalla y qué quieres] | revisar (review) <ruta> | variantes (variants) <qué>'
---

Pedido: $ARGUMENTS

**Objetivo:** una pantalla que resuelva la tarea del usuario, se vea parte del mismo producto y esté comprobada en el navegador, en móvil y en escritorio.

Antes de responder, lee `${CLAUDE_PLUGIN_ROOT}/guias/idioma.md`: dice en qué idioma hablarle al usuario y en cuál escribir en el repositorio.

Manda lo que ya tiene el repositorio: su `CLAUDE.md`, sus reglas, su `DESIGN.md` y su sistema de componentes. Esta guía cubre lo que ellos no digan. Para una landing o una web de marketing usa `human-clear-landing-pages-from-ai`, si está disponible.

Si el pedido empieza con `revisar` o `review`, haz solo la parte 3 y entrega los hallazgos. No cambies código salvo que lo pidan.

Si empieza con `variantes` o `variants`, sigue la parte 5.

## Guías

Lee solo las que la tarea necesite. Están en `${CLAUDE_PLUGIN_ROOT}/skills/interface/guias/`:

| Guía | Léela cuando |
|---|---|
| `experiencia.md` | diseñas o rediseñas un flujo, un formulario, una lista, una compra o la navegación |
| `tipografia.md` | eliges o cambias fuentes, tamaños o jerarquía, o el texto se lee mal |
| `color-y-espacio.md` | defines o corriges colores, temas, espacios, tarjetas, íconos o fotos |
| `movimiento.md` | agregas, cambias o revisas una animación, una transición o una espera |
| `gestos.md` | algo se arrastra, se desliza o se reordena |
| `dispositivos-y-limites.md` | adaptas a otro tamaño, o preparas la pantalla para datos raros, fallos y conexiones lentas |
| `componentes.md` | dudas si hacer un componente o usar una librería |

Para una pantalla nueva o un rediseño completo, lee `experiencia.md`, `tipografia.md`, `color-y-espacio.md` y `dispositivos-y-limites.md`. Si otra skill de diseño dice algo distinto, sigue estas.

## 1. Antes de escribir

- Identifica quién usa la pantalla, en qué dispositivo y cuál es su tarea principal. Lo que ayuda a esa tarea va primero y más visible; el resto baja o sale.
- Mira dos o tres pantallas parecidas del producto y los componentes que usan. Reutiliza sus componentes, colores, espacios y textos. Crea un componente o un color nuevo solo si ninguno sirve.
- En un rediseño, revisa primero la pantalla actual (parte 3) y decide cuánto cambiar según lo que falle. Si falla casi todo, dale una dirección nueva. Si son pocas cosas, corrige esas y conserva el resto. Si no falla nada, dilo y no la toques. Conserva el comportamiento, las rutas y los textos, salvo que el pedido los incluya.
- Antes de editar en un rediseño, anota los enlaces, campos, acciones e identificadores que ya hay, para comprobar al final que no se perdió ninguno. `.auto-code/` tiene que estar en `.gitignore`:

  ```bash
  npx -y unslop-anything@4.0.0 record <carpeta de las pantallas> --file .auto-code/pantallas.json
  ```
- Una dirección nueva sale del producto, no de la moda. Escríbela en cinco líneas antes de editar: qué hace y para quién; su carácter, en palabras que no sirvan para cualquiera ("moderno" y "limpio" no dicen nada); el lugar o el material del que viene; dónde se concentra el color; y un detalle propio, uno solo, que se repite. Una marca que ya existe se respeta. Prueba final: si tapas el logo, ¿podría ser de otro producto? Si la respuesta es sí, falta dirección. En modo autónomo anótala en `docs/auto-code/decisions.md` y sigue; si no, muéstrala antes de editar.
- En un producto sin sistema visual, define uno antes de la primera pantalla y déjalo en `DESIGN.md`, en la raíz y en menos de 60 líneas: tipografías, colores con su uso, escala de espacios, radios, densidad y tono de los textos. Parte de la marca y del uso real, no de una plantilla. Si hay dos direcciones muy distintas y razonables, pregunta una vez; en modo autónomo elige y anótalo en `docs/auto-code/decisions.md`.

## 2. Construcción

- **Estados:** toda pantalla con datos tiene los de carga, vacío, error y sin permiso. Toda acción tiene los de en curso, éxito y fallo, y no se puede enviar dos veces. Vacío y error dicen qué hacer a continuación.
- **Formularios:** etiqueta visible siempre, error junto al campo y en palabras claras, y lo escrito no se pierde si falla el envío. Usa el teclado móvil y el autocompletado que corresponden a cada dato.
- **Datos reales:** prueba con nombres largos, listas vacías, listas grandes, montos altos y todos los idiomas del producto.
- **Jerarquía:** una acción principal por pantalla. Se distingue con tamaño, peso y espacio antes que con color, bordes o tarjetas. Más espacio entre grupos que dentro de cada grupo.
- **Densidad:** en paneles y consolas, compacta y alineada para comparar, con los números a la derecha y cifras de ancho fijo. En pantallas de compra, más aire y botones grandes.
- **Accesibilidad:** todo se puede usar con teclado, el foco se ve, el contraste cumple WCAG AA y ningún significado depende solo del color. Usa el elemento HTML correcto antes que ARIA.
- **Movimiento:** solo para explicar un cambio, corto y apagado con `prefers-reduced-motion`. Lo que se usa muchas veces al día no se anima.
- **Verdad:** una carga que falló no se muestra como vacía ni como cero. Ninguna cifra, opinión, logo o promesa sin respaldo: si falta el dato, el lugar queda marcado o se quita.
- **Textos:** los del producto y en el lugar donde el repositorio los guarda. El botón dice lo que hace: "Guardar precio", no "Aceptar".

## 3. Comprobación en el navegador

Con la aplicación corriendo y datos cargados, desde la raíz del repositorio:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/revisar-pantalla.mjs" --url http://localhost:3000 --rutas /pedidos,/pedidos/123
```

Opciones: `--sesion <archivo>` con el `storageState` de Playwright para pantallas con inicio de sesión, `--temas light,dark`, `--anchos 390,768,1440` y `--salida <carpeta>`. Si falta Playwright, el script da el comando para instalarlo fuera del repositorio.

El archivo de sesión contiene credenciales: genéralo con un usuario de prueba, dentro de `.auto-code/`, y nunca lo subas a git.

Pasa también el detector de señales de diseño automático, que lee el código sin IA:

```bash
npx -y unslop-anything@4.0.0 detect <carpeta de las pantallas> --platform web
```

En una app móvil usa `--platform mobile`. Termina con 0 si no encontró nada, con 2 si hay avisos y con 1 si no pudo revisar, que no es lo mismo que estar limpio. Sus avisos son pistas: confirma cada uno en el archivo, porque algunos son falsos, y corrige los que perjudican a quien usa la pantalla. No bloquea la entrega ni va en `verify.sh`. Si no hay internet, sigue sin él y dilo.

En un rediseño, comprueba que no se perdió nada con lo que anotaste al empezar:

```bash
npx -y unslop-anything@4.0.0 record --check --file .auto-code/pantallas.json
```

Lo que falte se restaura, salvo que solo haya cambiado de nombre o el pedido lo quite. No reconoce todos los campos de las librerías de componentes: recorre igual el flujo completo.

Después **abre las capturas y míralas**. El script encuentra errores, pero no ve si la pantalla se entiende:
- ¿Se reconoce en tres segundos qué se hace aquí y cuál es la acción principal?
- ¿Parece del mismo producto que las pantallas vecinas?
- En móvil, ¿lo importante aparece sin desplazarse y se alcanza con el pulgar?
- ¿Algo quedó cortado, amontonado, desalineado o vacío sin motivo?
- ¿La fuente es la elegida y se distinguen los niveles de texto?
- Si hay animaciones, úsalas: ¿estorban al repetir la acción cinco veces seguidas?

El script solo ve el estado inicial de cada ruta. Recorre tú los demás estados y el flujo completo, también con teclado.

Corrige todo junto y vuelve a comprobar, hasta tres rondas. Los errores del script se corrigen siempre. Un aviso se corrige o se explica; no cambies el script ni ocultes un hallazgo para que pase.

## 4. Entrega

Di qué cambió, qué estados y anchos comprobaste, qué avisos quedan y por qué, qué enlaces o acciones se quitaron a propósito, y muestra las capturas de móvil y escritorio. Si no pudiste abrir la pantalla en el navegador, dilo: no está comprobada.

## 5. Variantes

Solo cuando el usuario quiera comparar. Haz tres versiones de una sola pieza, y que cada una resuelva el problema de otra manera: otra estructura, otra densidad u otra forma de interactuar. Tres colores de lo mismo no son variantes.

Ponles un nombre que las describa y móntalas en una ruta de prueba, fuera del código del producto, con un selector para cambiar entre ellas a tamaño real y con datos creíbles. Todas funcionan y cumplen las partes 2 y 3.

Preséntalas con cuándo conviene cada una y qué cuesta, y espera la elección. Después integra la elegida según las convenciones del repositorio y borra la ruta de prueba.
