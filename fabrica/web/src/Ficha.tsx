import { Button, Disclosure, Drawer } from '@heroui/react';
import { useEffect, useState } from 'react';

import { acabada, esperaA, PRIORIDADES, RIESGOS, terminada } from '../../compartido/tipos.ts';
import { accion } from './api.ts';
import { formatos, mostrar, tr } from './idioma.ts';
import { describirConsumo, mover, ocupada, sePuedeMover, sinMarcas, useMundo, type Tarea } from './mundo.ts';
import { Aviso, comoOpciones, Elegir, ElegirTipo, EstadoChip, Otra, Pruebas, Responder, Sello, Vivo } from './piezas.tsx';
import { Texto } from './Texto.tsx';

const ENLACE = 'text-accent-soft-foreground underline underline-offset-2 [overflow-wrap:anywhere]';

export const Ficha = ({ id, cerrar }: { id: string; cerrar: () => void }) => {
  const { tareas } = useMundo();
  // Mientras se cierra sigue mostrando la que estaba abierta.
  const [ultima, setUltima] = useState('');
  useEffect(() => {
    if (id) setUltima(id);
  }, [id]);
  const t = tareas.find((x) => x.id === (id || ultima));
  return (
    <Drawer.Backdrop isOpen={id !== '' && t !== undefined} onOpenChange={(si) => !si && cerrar()}>
      <Drawer.Content placement="right">
        <Drawer.Dialog className="w-full sm:max-w-xl">
          <Drawer.CloseTrigger aria-label={tr('Cerrar')} />
          {t && <Contenido key={t.id} cerrar={cerrar} t={t} />}
        </Drawer.Dialog>
      </Drawer.Content>
    </Drawer.Backdrop>
  );
};

const Contenido = ({ t, cerrar }: { t: Tarea; cerrar: () => void }) => {
  const { corrida, pregunta } = t;
  const { equipo } = t.p;
  // La otra Mac trabaja con lo que ya leyó.
  const fija = t.estado === 'En otra Mac' || terminada(t);
  const { tareas } = useMundo();
  const revisa = t.tipo === 'Revisar';
  const propuestas = tareas.filter((x) => x.revision === t.id).sort((a, b) => PRIORIDADES.indexOf(a.prioridad) - PRIORIDADES.indexOf(b.prioridad));
  const madre = tareas.find((x) => x.id === t.revision);
  const falta = terminada(t) ? [] : esperaA(t, tareas);
  const cambiar = (cambio: object) => accion('PATCH', `tareas/${t.id}`, cambio);
  return (
    <>
      <Drawer.Header>
        <p className="flex items-center gap-2 pr-10 text-sm text-muted">
          <Sello p={t.p} /> {t.p.nombre}
        </p>
        <Drawer.Heading className="mt-2 pr-8 text-2xl leading-tight font-semibold break-words">{t.titulo}</Drawer.Heading>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <EstadoChip estado={t.estado} />
          {t.tiene && <span className="text-sm text-muted">{tr('La tiene {0}', t.tiene)}</span>}
        </div>
      </Drawer.Header>
      <Drawer.Body className="grid grid-cols-[minmax(0,1fr)] content-start gap-6 text-foreground">
        {pregunta && (
          <section className="grid grid-cols-[minmax(0,1fr)] gap-3">
            <h3 className="text-lg leading-snug font-semibold break-words whitespace-pre-line">{sinMarcas(mostrar(pregunta.texto))}</h3>
            {pregunta.motivo && <p className="text-pretty break-words">{pregunta.motivo}</p>}
            <Responder key={pregunta.texto} alResponder={cerrar} tarea={t} />
          </section>
        )}
        {ocupada(t) && (
          <section>
            <h3 className="mb-2 font-semibold">{tr('Ahora')}</h3>
            <Vivo detalle tarea={t} />
          </section>
        )}
        {t.estado === 'Aprobada' && (
          <p className="text-pretty">{tr('Pasó todas las revisiones. Integrarla la publica, y producción sigue bloqueada en este proyecto.')}</p>
        )}
        {corrida && corrida.reservados.length > 0 && (
          <Aviso titulo={tr('Solo para ti')}>
            <p>{tr('Son problemas de seguridad que alguien podría aprovechar. No se subieron al repositorio: decide tú con quién compartirlos.')}</p>
            <ul className="mt-3 grid gap-3">
              {corrida.reservados.map((h) => (
                <li key={h.titulo}>
                  <strong className="font-semibold">{mostrar(h.titulo)}</strong>
                  <Texto>{h.detalle}</Texto>
                </li>
              ))}
            </ul>
          </Aviso>
        )}
        {t.informe && (
          <section>
            <h3 className="mb-1 font-semibold">{tr('Informe')}</h3>
            <Texto>{t.informe}</Texto>
          </section>
        )}
        {propuestas.length > 0 && (
          <section>
            <h3 className="mb-1 font-semibold">{tr('Tareas propuestas')}</h3>
            <ul className="-mx-2 grid">
              {propuestas.map((x) => (
                <li key={x.id}>
                  <Otra tarea={x} />
                </li>
              ))}
            </ul>
          </section>
        )}
        {corrida?.resumen && !t.informe && (
          <section>
            <h3 className="mb-1 font-semibold">{tr('Qué hizo el agente')}</h3>
            <Texto>{corrida.resumen}</Texto>
          </section>
        )}
        <section>
          <h3 className="mb-1 font-semibold">{tr('Pedido')}</h3>
          <Texto>{t.detalle || tr('Sin más detalle que el título.')}</Texto>
        </section>
        {falta.length > 0 && (
          <section>
            <h3 className="mb-1 font-semibold">{tr('Empieza después de')}</h3>
            <ul className="-mx-2 grid">
              {falta.map((id) => {
                const otra = tareas.find((x) => x.id === id);
                return (
                  <li key={id}>
                    {otra ? (
                      <Otra tarea={otra} />
                    ) : (
                      <p className="px-2 py-2 text-danger-soft-foreground">{tr('"{0}" no existe. Corrige la propiedad depende de la nota.', id)}</p>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {madre && (
          <section>
            <h3 className="mb-1 font-semibold">{tr('La propuso una revisión')}</h3>
            <div className="-mx-2">
              <Otra tarea={madre} />
            </div>
          </section>
        )}
        <ElegirTipo deshabilitado={fija || (corrida !== null && !acabada(corrida))} valor={t.tipo} alElegir={(tipo) => cambiar({ tipo })} />
        <div className="grid grid-cols-2 gap-3">
          <Elegir deshabilitado={fija} etiqueta={tr('Prioridad')} opciones={comoOpciones(PRIORIDADES)} valor={t.prioridad} alElegir={(prioridad) => cambiar({ prioridad })} />
          {!revisa && <Elegir deshabilitado={fija} etiqueta={tr('Riesgo')} opciones={comoOpciones(RIESGOS)} valor={t.riesgo} alElegir={(riesgo) => cambiar({ riesgo })} />}
        </div>
        {equipo && (
          <div className="grid gap-3">
            <Elegir
              deshabilitado={fija}
              etiqueta={tr('Quién la hace')}
              opciones={[{ id: '', texto: tr('La primera Mac libre') }, ...equipo.personas.map(({ id, nombre }) => ({ id, texto: nombre }))]}
              valor={t.persona}
              alElegir={(persona) => cambiar({ persona })}
            />
            {!revisa && (
              <p className="text-sm">
                <span className="text-muted">{tr('Cuartos')}:</span> {t.cuartos.map((c) => (c === 'pasillo' ? tr('Pasillo') : c)).join(', ') || tr('El proyecto entero')}
              </p>
            )}
          </div>
        )}
        {!revisa && (
          <section>
            <h3 className="mb-2 font-semibold">{tr('Revisiones')}</h3>
            <Pruebas tarea={t} />
          </section>
        )}
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
          {t.pr && (
            <>
              <dt className="text-muted">PR</dt>
              <dd>
                <a className={ENLACE} href={t.pr} rel="noreferrer" target="_blank">
                  {t.pr.replace(/^https:\/\/github\.com\//, '')}
                </a>
              </dd>
            </>
          )}
          {corrida?.rama && (
            <>
              <dt className="text-muted">{tr('Rama')}</dt>
              <dd className="font-mono text-[13px] break-all">{corrida.rama}</dd>
            </>
          )}
          {corrida && corrida.consumo.salida > 0 && (
            <>
              <dt className="text-muted">{tr('Consumo')}</dt>
              <dd>{describirConsumo(corrida.consumo)}</dd>
            </>
          )}
          <dt className="text-muted">{tr('Nota')}</dt>
          <dd>
            {equipo ? <span className="font-mono text-[13px] break-all">{t.origen}</span> : <NotaDeObsidian origen={t.origen} />}
          </dd>
        </dl>
        {corrida && corrida.historial.length > 0 && (
          <Disclosure className="border-t border-separator pt-3">
            <Disclosure.Heading>
              <Disclosure.Trigger className="flex w-full items-center justify-between py-1 font-semibold">
                {tr('Historial')} <Disclosure.Indicator />
              </Disclosure.Trigger>
            </Disclosure.Heading>
            <Disclosure.Content>
              <Disclosure.Body className="pt-2">
                <ol className="grid grid-cols-[minmax(0,1fr)] gap-2.5 text-sm">
                  {corrida.historial.toReversed().map((h, i) => (
                    <li key={i} className="[overflow-wrap:anywhere]">
                      <time className="block text-muted" dateTime={new Date(h.cuando).toISOString()}>
                        {formatos().fecha.format(h.cuando)}
                      </time>
                      {sinMarcas(mostrar(h.texto))}
                    </li>
                  ))}
                </ol>
              </Disclosure.Body>
            </Disclosure.Content>
          </Disclosure>
        )}
      </Drawer.Body>
      {corrida?.sinLeer && (
        <Drawer.Footer>
          <Button
            onPress={() => {
              void accion('POST', `tareas/${t.id}/leido`, {});
              cerrar();
            }}
          >
            {tr('Ya lo leí')}
          </Button>
        </Drawer.Footer>
      )}
      {!terminada(t) && (
        <Drawer.Footer>
          {sePuedeMover(t, 'Lista') && <Button onPress={() => mover([t], 'Lista')}>{tr('Pasar a Lista')}</Button>}
          {sePuedeMover(t, 'Idea') && (
            <Button variant="secondary" onPress={() => mover([t], 'Idea')}>
              {tr(ocupada(t) ? 'Detener y volver a Idea' : 'Volver a Idea')}
            </Button>
          )}
        </Drawer.Footer>
      )}
    </>
  );
};

const NotaDeObsidian = ({ origen }: { origen: string }) => {
  const { boveda } = useMundo();
  return (
    <a className={ENLACE} href={`obsidian://open?path=${encodeURIComponent(`${boveda}/${origen}`)}`}>
      {tr('Abrir en Obsidian')}
    </a>
  );
};
