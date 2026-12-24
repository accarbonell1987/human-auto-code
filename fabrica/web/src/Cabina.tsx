import { Button, ButtonGroup, Card, Chip, Description, Dropdown, Kbd, Label, Slider, Tabs, Toolbar } from '@heroui/react';
import { ChevronDown, Pause, Play, Plus, Search } from 'lucide-react';
import { Fragment, useEffect, useRef, useState } from 'react';

import { accion } from './api.ts';
import { Cinta, Estacion, TodoListo } from './Dibujos.tsx';
import { mostrar, tr } from './idioma.ts';
import { contar, duracion, integradaHoy, responder, sinMarcas, tokens, useMundo, useReloj, VISTAS, type Tarea, type Vista } from './mundo.ts';
import { Entregas } from './Entregas.tsx';
import { Aviso, CambiarIdioma, Otra, Sello, Vivo } from './piezas.tsx';
import { Proyectos } from './Proyectos.tsx';
import { Tareas } from './Tareas.tsx';
import { Tiempo } from './Tiempo.tsx';

/** Todos los proyectos a la vez, sobre la misma línea de tiempo. */
export const Cabina = () => {
  const { vista, ir, paleta, nueva, pausada, bovedaError, de, idioma } = useMundo();
  const esperan = de('Tu decisión').length;
  useEffect(() => {
    document.title = esperan > 0 ? `(${esperan}) ${tr('Fábrica')}` : tr('Fábrica');
  }, [esperan]);
  return (
    <div className={`mx-auto max-w-[1480px] px-4 pb-8 md:px-6 ${pausada ? 'quieto' : ''}`}>
      <header className="flex flex-wrap items-center justify-between gap-3 py-4">
        <Tabs selectedKey={vista} onSelectionChange={(clave) => ir(clave as Vista)}>
          <Tabs.ListContainer>
            <Tabs.List aria-label={tr('Secciones')}>
              {VISTAS.map(({ id, nombre }) => (
                <Tabs.Tab key={id} id={id}>
                  {tr(nombre)}
                  <Tabs.Indicator />
                </Tabs.Tab>
              ))}
            </Tabs.List>
          </Tabs.ListContainer>
        </Tabs>
        <Toolbar aria-label={tr('Acciones')} className="flex-wrap gap-2">
          <Button aria-label={tr('Buscar')} variant="tertiary" onPress={paleta}>
            <Search className="size-4" /> <span className="max-sm:hidden">{tr('Buscar')}</span>
            <Kbd className="hidden sm:inline-flex">
              <Kbd.Content>⌘K</Kbd.Content>
            </Kbd>
          </Button>
          <Button aria-label={tr(pausada ? 'Reanudar' : 'Pausar')} variant="tertiary" onPress={() => accion('POST', 'pausa', { pausada: !pausada })}>
            {pausada ? <Play className="size-4" /> : <Pause className="size-4" />}
            <span className="max-sm:hidden">{tr(pausada ? 'Reanudar' : 'Pausar')}</span>
          </Button>
          <Button onPress={nueva}>
            <Plus className="size-4" /> {tr('Nueva tarea')}
          </Button>
          <CambiarIdioma idioma={idioma} />
        </Toolbar>
      </header>
      {bovedaError && (
        <div className="mb-4">
          <Aviso titulo={tr('No se leen las tareas')}>{mostrar(bovedaError)}</Aviso>
        </div>
      )}
      <main>{vista === 'tareas' ? <Tareas /> : vista === 'proyectos' ? <Proyectos /> : vista === 'cabina' ? <Portada /> : <Entregas />}</main>
    </div>
  );
};

const enCola = (t: Tarea) => t.estado === 'Lista' || t.estado === 'Por retomar';

const Portada = () => {
  const { tareas, de, avisos, abrir } = useMundo();
  const aprobadas = de('Aprobada');
  const informes = tareas.filter((t) => t.corrida?.sinLeer);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_350px]">
      <h1 className="sr-only">{tr('Cabina')}</h1>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-4">
        <Flujo />
        <Agentes />
        <Tiempo cola={tareas.filter(enCola)} />
      </div>
      <aside className="grid content-start gap-4 max-lg:contents">
        <div className="min-w-0 max-lg:order-first">
          <Decisiones />
        </div>
        {informes.length > 0 && (
          <Card>
            <Card.Header>
              <Card.Title>{tr('Informes por leer')}</Card.Title>
            </Card.Header>
            <Card.Content className="-mx-2 grid gap-1">
              {informes.map((t) => (
                <Otra key={t.id} tarea={t}>
                  <Resultado t={t} />
                </Otra>
              ))}
            </Card.Content>
          </Card>
        )}
        {aprobadas.length > 0 && (
          <Card>
            <Card.Header>
              <Card.Title>{tr('Aprobadas, sin integrar')}</Card.Title>
              <Card.Description>{tr('Integrarlas las publica, y producción sigue bloqueada en su proyecto.')}</Card.Description>
            </Card.Header>
            <Card.Content className="grid gap-1">
              {aprobadas.map((t) => (
                <Button key={t.id} fullWidth className="h-auto min-h-10 justify-start py-2 text-left whitespace-normal" variant="ghost" onPress={() => abrir(t.id)}>
                  <Sello p={t.p} /> {t.titulo}
                </Button>
              ))}
            </Card.Content>
          </Card>
        )}
        {avisos.length > 0 && (
          <Card>
            <Card.Header>
              <Card.Title>{tr('Para revisar')}</Card.Title>
            </Card.Header>
            <Card.Content>
              <ul className="grid list-disc gap-1.5 pl-4 text-sm">
                {avisos.map((aviso) => (
                  <li key={aviso} className="[overflow-wrap:anywhere]">
                    {mostrar(aviso)}
                  </li>
                ))}
              </ul>
            </Card.Content>
          </Card>
        )}
        <Capacidad />
      </aside>
    </div>
  );
};

/** Lo más importante de un informe: si hay algo urgente o, si no, cuántas tareas propone. */
const Resultado = ({ t }: { t: Tarea }) => {
  const { tareas } = useMundo();
  const urgentes = t.corrida?.reservados.length ?? 0;
  const propuestas = tareas.filter((x) => x.revision === t.id).length;
  return (
    <Chip className="whitespace-nowrap" color={urgentes > 0 ? 'danger' : 'default'} size="sm" variant="soft">
      {urgentes > 0 ? tr('Solo para ti: {0}', urgentes) : contar(propuestas, 'propuesta', 'propuestas')}
    </Chip>
  );
};

const Capacidad = () => {
  const { limite, pausada, tareas, de, consumoDeHoy } = useMundo();
  // Mientras se arrastra manda la mano; al soltar, el servidor.
  const [arrastre, setArrastre] = useState<number | null>(null);
  useEffect(() => setArrastre(null), [limite]);
  const total = Object.values(consumoDeHoy).reduce((suma, c) => ({ entrada: 0, cache: 0, salida: suma.salida + c.salida }), { entrada: 0, cache: 0, salida: 0 });
  return (
    <Card className="max-lg:order-last">
      <Card.Content className="grid gap-4">
        <Slider
          maxValue={Math.max(5, limite)}
          minValue={1}
          step={1}
          value={arrastre ?? limite}
          onChange={(n) => setArrastre(Number(n))}
          onChangeEnd={(n) => accion('POST', 'limite', { limite: Number(n) })}
        >
          <Label>{tr('Proyectos a la vez')}</Label>
          <Slider.Output />
          <Slider.Track>
            <Slider.Fill />
            <Slider.Thumb />
          </Slider.Track>
        </Slider>
        <Description>
          {pausada
            ? tr('La fábrica está en pausa: no empieza nada nuevo.')
            : tr('{0} ahora, {1} en cola.', contar(de('En curso').length, 'agente trabaja', 'agentes trabajan'), tareas.filter(enCola).length)}
        </Description>
        <p className="flex items-baseline justify-between border-t border-separator pt-4">
          <span className="font-medium">{tr('Tokens escritos hoy')}</span>
          <strong className="text-xl font-semibold tabular-nums">{tokens(total)}</strong>
        </p>
      </Card.Content>
    </Card>
  );
};

const LINEA = [
  { cual: 'cola', nombre: 'En cola', color: 'text-muted', es: enCola },
  { cual: 'taller', nombre: 'Trabajando', color: 'text-accent', es: (t: Tarea) => t.estado === 'En curso' },
  { cual: 'control', nombre: 'En control', color: 'text-warning-soft-foreground', es: (t: Tarea) => t.estado === 'Control' },
  { cual: 'salida', nombre: 'Integradas hoy', color: 'text-success-soft-foreground', es: integradaHoy },
] as const;

/** Por dónde pasa el trabajo. La caja cruza cuando una tarea avanza de verdad. */
const Flujo = () => {
  const { tareas, de, pausada } = useMundo();
  const antes = useRef<Map<string, number> | null>(null);
  const [cruces, setCruces] = useState([0, 0, 0, 0]);
  useEffect(() => {
    const ahora = new Map(tareas.map((t) => [t.id, LINEA.findIndex((e) => e.es(t))]));
    const previo = antes.current;
    antes.current = ahora;
    if (!previo) return;
    const llegan = [...ahora].filter(([id, i]) => i > 0 && previo.has(id) && previo.get(id) !== i).map(([, i]) => i);
    if (llegan.length > 0) setCruces((c) => c.map((n, i) => (llegan.includes(i) ? n + 1 : n)));
  }, [tareas]);
  const frenadas = de('Tu decisión').length;
  return (
    <Card>
      <Card.Content>
        <ol aria-label={tr('Recorrido del trabajo')} className="flex items-start justify-between gap-1 sm:items-center sm:gap-4">
          {LINEA.map((estacion, i) => {
            const n = tareas.filter(estacion.es).length;
            const viva = n > 0 && !(pausada && estacion.cual !== 'salida');
            return (
              <Fragment key={estacion.cual}>
                {i > 0 && (
                  <li aria-hidden="true" className="flex min-w-3 flex-1 text-muted max-sm:mt-[18px]">
                    <Cinta cruces={cruces[i]!} viva={viva && estacion.cual !== 'salida'} />
                  </li>
                )}
                <li className="flex shrink-0 items-center gap-2.5 max-sm:w-16 max-sm:flex-col max-sm:gap-1 max-sm:text-center">
                  <span className={estacion.color}>
                    <Estacion cual={estacion.cual} viva={viva} />
                  </span>
                  <span>
                    <span className="flex items-center gap-2 text-2xl leading-none font-semibold tabular-nums max-sm:justify-center">
                      {n}
                      {estacion.cual === 'taller' && frenadas > 0 && (
                        <Chip className="max-xl:hidden" color="danger" size="sm" variant="soft">
                          {tr(frenadas === 1 ? '1 te espera' : '{0} te esperan', frenadas)}
                        </Chip>
                      )}
                    </span>
                    <span className="mt-1 block text-sm leading-tight text-muted">{tr(estacion.nombre)}</span>
                  </span>
                </li>
              </Fragment>
            );
          })}
        </ol>
      </Card.Content>
    </Card>
  );
};

const Decisiones = () => {
  const { de } = useMundo();
  const decisiones = de('Tu decisión');
  if (decisiones.length === 0) {
    return (
      <Card className="text-center">
        <TodoListo />
        <Card.Header className="items-center">
          <Card.Title>{tr('Nada te espera')}</Card.Title>
          <Card.Description>{tr('Si un agente necesita algo de ti, aparece aquí.')}</Card.Description>
        </Card.Header>
      </Card>
    );
  }
  return (
    <section aria-labelledby="te-esperan" aria-live="polite" className="grid gap-3">
      <h2 className="flex items-center gap-2 px-1 text-lg font-semibold" id="te-esperan">
        {tr('Te esperan')}
        <Chip color="danger" variant="primary">
          {decisiones.length}
        </Chip>
      </h2>
      {decisiones.map((t) => (
        <Decision key={t.id} t={t} />
      ))}
    </section>
  );
};

const Decision = ({ t }: { t: Tarea }) => {
  const { abrir } = useMundo();
  const ahora = useReloj(30_000);
  const [primera, ...otras] = t.pregunta?.opciones ?? [];
  const desde = t.tramos.at(-1)?.desde ?? t.corrida?.historial.at(-1)?.cuando;
  return (
    <Card>
      <Card.Header>
        <div className="mb-1 flex items-center gap-2 text-sm text-muted">
          <Sello p={t.p} />
          <span className="min-w-0 flex-1 truncate">{t.p.nombre}</span>
          {desde && (
            <Chip color="danger" size="sm" variant="soft">
              {duracion(ahora - desde)}
            </Chip>
          )}
        </div>
        <Card.Title className="line-clamp-6 text-base leading-snug break-words whitespace-pre-line">{sinMarcas(mostrar(t.pregunta?.texto ?? ''))}</Card.Title>
        {t.pregunta?.motivo && <Card.Description className="mt-1 break-words">{t.pregunta.motivo}</Card.Description>}
      </Card.Header>
      <Card.Footer className="grid grid-cols-[minmax(0,1fr)] gap-1">
        {primera && (
          <ButtonGroup fullWidth className="items-stretch">
            <Button className="h-auto min-h-10 min-w-0 flex-1 justify-start py-2 text-left whitespace-normal" onPress={() => responder(t, primera.texto)}>
              {mostrar(primera.texto)}
            </Button>
            <Dropdown>
              <Button isIconOnly aria-label={tr('Otras respuestas')} className="h-auto min-h-10 shrink-0">
                <ButtonGroup.Separator />
                <ChevronDown className="size-4" />
              </Button>
              <Dropdown.Popover className="max-w-[320px]" placement="bottom end">
                <Dropdown.Menu
                  items={[...otras.map((o, i) => ({ id: String(i), texto: mostrar(o.texto), efecto: o.efecto })), { id: 'otra', texto: tr('Escribir otra respuesta'), efecto: '' }]}
                  onAction={(clave) => {
                    const opcion = otras[Number(clave)];
                    if (opcion) void responder(t, opcion.texto);
                    else abrir(t.id);
                  }}
                >
                  {({ id, texto, efecto }) => (
                    <Dropdown.Item className="flex flex-col items-start gap-0.5" id={id} textValue={texto}>
                      <Label>{texto}</Label>
                      {efecto && <Description>{efecto}</Description>}
                    </Dropdown.Item>
                  )}
                </Dropdown.Menu>
              </Dropdown.Popover>
            </Dropdown>
          </ButtonGroup>
        )}
        <Button fullWidth size="sm" variant={primera ? 'ghost' : 'primary'} onPress={() => abrir(t.id)}>
          {tr(primera ? 'Ver la tarea' : 'Responder')}
        </Button>
      </Card.Footer>
    </Card>
  );
};

/** Los agentes que trabajan ahora, uno al lado del otro. */
const Agentes = () => {
  const { de, abrir } = useMundo();
  const marcha = [...de('En curso'), ...de('Control')];
  if (marcha.length === 0) {
    return (
      <Card>
        <Card.Content className="text-muted">{tr('Ningún agente está trabajando.')}</Card.Content>
      </Card>
    );
  }
  return (
    <section aria-label={tr('Agentes trabajando')} className={`grid gap-4 ${marcha.length === 4 ? 'sm:grid-cols-2' : 'sm:grid-cols-[repeat(auto-fit,minmax(270px,1fr))]'}`}>
      {marcha.map((t) => (
        <Card key={t.id} className="relative transition-shadow has-[button:hover]:shadow-md">
          <Card.Header>
            <div className="flex items-start gap-2.5">
              <Sello p={t.p} />
              <Card.Title className="min-w-0 flex-1 text-base leading-snug break-words">
                <button
                  className="cursor-pointer text-left outline-none after:absolute after:inset-0 after:rounded-[inherit] focus-visible:after:outline-2 focus-visible:after:outline-focus"
                  type="button"
                  onClick={() => abrir(t.id)}
                >
                  {t.titulo}
                </button>
              </Card.Title>
            </div>
          </Card.Header>
          <Card.Content className="justify-end">
            <Vivo tarea={t} />
          </Card.Content>
        </Card>
      ))}
    </section>
  );
};
