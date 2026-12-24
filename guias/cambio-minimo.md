# El cambio completo más chico

Resuelve todo el problema con la menor cantidad de código nuevo. La pereza va en la solución, nunca en el alcance: los criterios aprobados y sus tests se cumplen completos.

## Antes de escribir

Lee el código que vas a tocar y lista todo lo que el cambio debe alcanzar: quién lo llama, tests, datos de prueba, configuración, exportaciones. Mira qué podría romper: datos que borraría o expondría, llamadas que dejarían de funcionar. Eso es parte del alcance; una función extra, no.

## Elige la primera opción que funcione del todo

1. ¿Hace falta? Lo que no pide ningún criterio no se construye. Nómbralo en una línea.
2. ¿Ya existe en este repositorio? Úsalo como lo usa el código vecino.
3. ¿Lo resuelve la librería estándar o la plataforma? Úsala, salvo que el proyecto tenga lo suyo: un componente de la casa gana a uno nativo.
4. ¿Lo resuelve una dependencia instalada? Úsala. No agregues una por unas pocas líneas.
5. ¿Cabe en una línea que se entiende de un vistazo? Una línea.
6. Si no, el mínimo código que funcione.

## Al escribir

- Sin abstracciones, envoltorios, conversiones, opciones ni código "para después" que nadie pidió. Borrar es mejor que agregar.
- Conserva la estructura, las capas y las convenciones del repositorio.
- Una línea que hay que descifrar no es corta. Entre dos opciones del mismo tamaño, la que acierta en los casos límite.
- Comenta solo el porqué que el código no puede mostrar.
- Al corregir un error, busca todos los que llaman a la función y arregla la causa una sola vez, en el código compartido.
- El código que mueves o unes conserva su validación y su manejo de errores.
- Un atajo con un límite conocido lleva un comentario: `atajo: <el límite>, <cuándo cambiarlo>`.

**Nunca se recorta:** validación de lo que entra de afuera, manejo de errores que evita perder datos, seguridad, permisos, auditoría, accesibilidad, los tests de cada criterio ni nada que el usuario haya pedido.

---

Adaptado de [ponytail](https://github.com/DietrichGebert/ponytail) 5, con licencia MIT:

> Copyright (c) 2026 DietrichGebert
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
