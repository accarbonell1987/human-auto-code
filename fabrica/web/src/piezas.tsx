import { Alert, Avatar, Button, Chip, Description, Disclosure, DisclosureGroup, Label, ListBox, ProgressBar, Radio, RadioGroup, Select, TextArea, TextField, ToggleButton, ToggleButtonGroup } from '@heroui/react';
import { ArrowRight, Check, X } from 'lucide-react';
import { useState } from 'react';

import { IDIOMAS, type Fijo, type Idioma } from '../../compartido/idioma.ts';
import { REVISIONES, TIPOS, type Pregunta, type Tipo, type TipoDeRevision } from '../../compartido/tipos.ts';
import { accion } from './api.ts';
import { Tilde, Trabajo } from './Dibujos.tsx';
import { mostrar, tr } from './idioma.ts';
import { camino, contar, lapso, responder, situacion, useMundo, useReloj, type Estado, type Proyecto, type Tarea } from './mundo.ts';
import { Texto } from './Texto.tsx';

export const Sello = ({ p, grande = false }: { p: Proyecto; grande?: boolean }) => (
  <Avatar aria-hidden="true" className={`shrink-0 ${grande ? 'size-10' : 'size-6'}`}>
    <Avatar.Fallback className={`font-semibold text-white ${grande ? 'text-sm' : 'text-[11px]'}`} style={{ background: p.color }}>
      {p.siglas}
    </Avatar.Fallback>
  </Avatar>
);

export const Aviso = ({ titulo, children }: { titulo: string; children: React.ReactNode }) => (
  <Alert status="danger">
    <Alert.Indicator />
    <Alert.Content>
      <Alert.Title>{titulo}</Alert.Title>
      <Alert.Description className="break-words">{children}</Alert.Description>
    </Alert.Content>
  </Alert>
);

/** Cambia el tablero, los avisos y el idioma en que preguntan los agentes. */
export const CambiarIdioma = ({ idioma }: { idioma: Idioma }) => (
  <ToggleButtonGroup
    disallowEmptySelection
    aria-label={tr('Idioma')}
    selectedKeys={[idioma]}
    selectionMode="single"
    onSelectionChange={(claves) => void accion('POST', 'idioma', { idioma: [...claves][0] })}
  >
    {IDIOMAS.map((id, i) => (
      <ToggleButton key={id} aria-label={{ es: 'Español', en: 'English' }[id]} className="px-3" id={id}>
        {i > 0 && <ToggleButtonGroup.Separator />}
        {id.toUpperCase()}
      </ToggleButton>
    ))}
  </ToggleButtonGroup>
);

const COLOR: Partial<Record<Estado, 'accent' | 'success' | 'warning' | 'danger'>> = {
  'Tu decisión': 'danger',
  'En curso': 'accent',
  Control: 'warning',
  Aprobada: 'success',
  Integrada: 'success',
  'Informe listo': 'success',
};
export const EstadoChip = ({ estado }: { estado: Estado }) => (
  <Chip className="whitespace-nowrap" color={COLOR[estado] ?? 'default'} size="sm" variant={estado === 'Idea' ? 'tertiary' : 'soft'}>
    {tr(estado)}
  </Chip>
);

export const comoOpciones = <T extends Fijo>(valores: readonly T[]) => valores.map((id) => ({ id, texto: tr(id) }));

type Opciones<T> = {
  etiqueta: string;
  valor: T;
  opciones: readonly { id: T; texto: string }[];
  alElegir: (valor: T) => void;
  oculta?: boolean;
  /** Qué significa lo elegido. */
  efecto?: string;
  deshabilitado?: boolean;
  className?: string;
};
export const Elegir = <T extends string>({ etiqueta, valor, opciones, alElegir, oculta = false, efecto = '', deshabilitado = false, className = '' }: Opciones<T>) => (
  <Select
    {...(oculta ? { 'aria-label': etiqueta } : {})}
    className={className}
    isDisabled={deshabilitado}
    value={valor}
    variant="secondary"
    onChange={(clave) => clave !== null && alElegir(String(clave) as T)}
  >
    {!oculta && <Label>{etiqueta}</Label>}
    <Select.Trigger>
      <Select.Value />
      <Select.Indicator />
    </Select.Trigger>
    {efecto && <Description>{efecto}</Description>}
    <Select.Popover>
      <ListBox>
        {opciones.map(({ id, texto }) => (
          <ListBox.Item key={id} id={id} textValue={texto}>
            {texto}
            <ListBox.ItemIndicator />
          </ListBox.Item>
        ))}
      </ListBox>
    </Select.Popover>
  </Select>
);

const EFECTO: Record<Tipo, Fijo> = {
  Automático: 'El agente mira el pedido y decide si es un error o un cambio.',
  Cambio: 'Agrega, cambia o quita algo que hace el producto.',
  Error: 'Encuentra la causa, la corrige y deja un test.',
  Pantalla: 'Diseña o rediseña una pantalla y la prueba en móvil y escritorio.',
  Simplificar: 'Ordena el código sin cambiar lo que hace el producto.',
  Revisar: 'No cambia nada: entrega un informe y propone tareas como Idea.',
};
export const ElegirTipo = ({ valor, alElegir, deshabilitado = false }: { valor: Tipo; alElegir: (tipo: Tipo) => void; deshabilitado?: boolean }) => (
  <Elegir alElegir={alElegir} deshabilitado={deshabilitado} efecto={tr(EFECTO[valor])} etiqueta={tr('Tipo de trabajo')} opciones={comoOpciones(TIPOS)} valor={valor} />
);

/** Una fila que abre otra tarea. */
export const Otra = ({ tarea: t, children }: { tarea: Tarea; children?: React.ReactNode }) => {
  const { abrir } = useMundo();
  return (
    <Button fullWidth className="h-auto min-h-10 justify-start gap-2.5 px-2 py-2 text-left whitespace-normal" variant="ghost" onPress={() => abrir(t.id)}>
      <Sello p={t.p} /> <span className="min-w-0 flex-1">{t.titulo}</span> {children ?? <EstadoChip estado={t.estado} />}
    </Button>
  );
};

/** Responde de un vistazo: si sigue vivo, qué hace y cuánto falta. */
export const Vivo = ({ tarea: t, detalle = false }: { tarea: Tarea; detalle?: boolean }) => {
  const { pausada } = useMundo();
  const ahora = useReloj(1000);
  const { senal, enPausa, muda, quieta } = situacion(t, pausada, ahora);
  const { pasos, va, nombre } = camino(t);
  const enControl = t.estado === 'Control';
  const haciendo = mostrar(t.vivo?.accion?.texto || (enControl ? t.corrida?.actividad : '') || 'Arrancando');
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <div className="flex items-center gap-3">
        <Trabajo control={enControl} paso={nombre} quieta={quieta} />
        <div className="min-w-0 flex-1 text-sm">
          <p className={`font-medium break-words text-foreground ${detalle ? '' : 'line-clamp-2'}`}>{enPausa ? tr('En pausa') : haciendo}</p>
          {!enPausa && senal > 0 && (
            <p className={`tabular-nums ${muda ? 'text-danger-soft-foreground' : 'text-muted'}`}>
              {tr(muda ? 'Sin señal hace {0}' : 'Última señal hace {0}', lapso(ahora - senal))}
            </p>
          )}
          {t.vivo && (
            <p className="text-muted tabular-nums">
              {contar(t.vivo.archivos, 'archivo', 'archivos')}, {contar(t.vivo.commits, 'commit', 'commits')}
            </p>
          )}
        </div>
      </div>
      <ProgressBar
        color={quieta ? 'default' : enControl ? 'warning' : 'accent'}
        size="sm"
        value={((va + 0.5) / pasos.length) * 100}
        valueLabel={va === pasos.length - 1 ? tr('último paso') : tr('paso {0} de {1}', va + 1, pasos.length)}
      >
        <Label className="text-sm">{tr(nombre)}</Label>
        <ProgressBar.Output className="text-sm font-normal text-muted" />
        <ProgressBar.Track>
          <ProgressBar.Fill />
        </ProgressBar.Track>
      </ProgressBar>
      {detalle && (
        <ol className="grid gap-1 text-sm">
          {pasos.map((paso, i) => (
            <li key={paso} className={`flex items-center gap-2 ${i > va ? 'text-muted' : ''}`}>
              {i < va ? <Tilde /> : <span aria-hidden="true" className={`mx-1 size-2 rounded-full ${i === va ? 'bg-accent' : 'border border-muted'}`} />}
              <span className={i === va ? 'font-semibold' : ''}>{tr(paso)}</span>
              <span className="ml-auto text-muted">{tr(i < va ? 'Listo' : i === va ? 'Ahora' : 'Falta')}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
};

type EnOpciones = { pregunta: Pregunta; elegida: string; alElegir: (valor: string) => void; otra: string; alEscribir: (texto: string) => void };

/** Lo que se envía con lo elegido. Vacío si falta escribir la otra respuesta. */
export const respuestaDe = (pregunta: Pregunta, elegida: string, otra: string) =>
  elegida === 'otra' ? otra.trim() : (pregunta.opciones[Number(elegida)]?.texto ?? '');
export const primeraOpcion = (pregunta: Pregunta | null | undefined) => (pregunta?.opciones.length ? '0' : 'otra');

/** Las opciones con su efecto a la vista. La primera es la recomendada. */
export const Opciones = ({ pregunta, elegida, alElegir, otra, alEscribir }: EnOpciones) => {
  const opciones = [
    ...pregunta.opciones.map((o, i) => ({ texto: mostrar(o.texto), efecto: o.efecto, valor: String(i) })),
    { texto: tr('Otra respuesta'), efecto: tr('Escríbela y el agente la sigue al pie de la letra.'), valor: 'otra' },
  ];
  return (
    <>
      <RadioGroup aria-label={mostrar(pregunta.texto)} className="grid gap-2" value={elegida} variant="secondary" onChange={alElegir}>
        {opciones.map(({ texto, efecto, valor }) => (
          <Radio
            key={valor}
            className={`m-0 w-full rounded-lg border p-3.5 transition-colors ${elegida === valor ? 'border-foreground bg-surface-secondary' : 'border-border hover:bg-surface-secondary'}`}
            value={valor}
          >
            <Radio.Content className="flex w-full items-start gap-3">
              <Radio.Control className="mt-0.5">
                <Radio.Indicator />
              </Radio.Control>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2 font-semibold">
                  {texto}
                  {valor === '0' && opciones.length > 2 && (
                    <Chip size="sm" variant="soft">
                      {tr('Recomendada')}
                    </Chip>
                  )}
                </span>
                {efecto && <span className="mt-0.5 block text-sm text-pretty text-muted">{efecto}</span>}
              </span>
            </Radio.Content>
          </Radio>
        ))}
      </RadioGroup>
      {elegida === 'otra' && (
        <TextField autoFocus aria-label={tr('Tu respuesta')} maxLength={5000} value={otra} onChange={alEscribir}>
          <TextArea placeholder={tr('Qué debe hacer el agente')} rows={3} />
        </TextField>
      )}
    </>
  );
};

export const Responder = ({ tarea, alResponder }: { tarea: Tarea; alResponder: () => void }) => {
  const { pregunta } = tarea;
  const [elegida, setElegida] = useState(primeraOpcion(pregunta));
  const [otra, setOtra] = useState('');
  if (!pregunta) return null;
  const respuesta = respuestaDe(pregunta, elegida, otra);
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!respuesta) return;
        void responder(tarea, respuesta);
        alResponder();
      }}
    >
      <Opciones alElegir={setElegida} alEscribir={setOtra} elegida={elegida} otra={otra} pregunta={pregunta} />
      <Button className="justify-self-start" isDisabled={!respuesta} type="submit">
        {tr('Responder y seguir')} <ArrowRight className="size-4" />
      </Button>
    </form>
  );
};

/** Su informe viene en Markdown; el del resto es la salida de un comando. */
const DE_UN_AGENTE = new Set<TipoDeRevision>(['revisor', 'evaluador', 'abuso']);

/** Las del último commit revisado y, si las hubo, las anteriores. La más nueva primero. */
export const Pruebas = ({ tarea }: { tarea: Tarea }) => {
  const revisiones = tarea.corrida?.revisiones ?? [];
  if (revisiones.length === 0) return <p className="text-sm text-muted">{tr('Todavía no hay revisiones.')}</p>;
  return (
    <DisclosureGroup className="divide-y divide-separator rounded-lg border border-border">
      {revisiones.toReversed().map((r) => (
        <Disclosure key={`${r.tipo}${r.cuando}`} id={`${r.tipo}${r.cuando}`}>
          <Disclosure.Heading>
            <Disclosure.Trigger className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm font-medium">
              {r.aprobada ? <Check className="size-4 shrink-0 text-success" /> : <X className="size-4 shrink-0 text-danger" />}
              <span className="min-w-0 flex-1">{tr(REVISIONES[r.tipo])}</span>
              <span className={r.aprobada ? 'text-muted' : 'text-danger-soft-foreground'}>{tr(r.aprobada ? 'Pasó' : 'Falló')}</span>
              <Disclosure.Indicator />
            </Disclosure.Trigger>
          </Disclosure.Heading>
          <Disclosure.Content>
            <Disclosure.Body className="px-3.5 pb-3 text-sm">
              <p className="mb-2 text-muted">Commit {r.commit.slice(0, 7)}</p>
              {DE_UN_AGENTE.has(r.tipo) ? (
                <div className="max-h-96 overflow-auto">
                  <Texto>{r.informe || tr('Sin informe.')}</Texto>
                </div>
              ) : (
                <pre className="max-h-96 overflow-auto font-mono text-[13px] whitespace-pre-wrap [overflow-wrap:anywhere]">{mostrar(r.informe) || tr('Sin salida.')}</pre>
              )}
            </Disclosure.Body>
          </Disclosure.Content>
        </Disclosure>
      ))}
    </DisclosureGroup>
  );
};
