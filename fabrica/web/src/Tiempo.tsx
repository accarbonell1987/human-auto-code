import { Badge, Button, Card, Popover, ToggleButton, ToggleButtonGroup } from '@heroui/react';
import { useState } from 'react';

import type { Tramo } from '../../compartido/tipos.ts';
import { formatos, tr } from './idioma.ts';
import { camino, duracion, ocupada, useMundo, useReloj, type Tarea } from './mundo.ts';
import { EstadoChip, Sello } from './piezas.tsx';

const TONO: Record<Tramo['tipo'], string> = {
  agente: 'bg-accent text-accent-foreground',
  control: 'bg-warning text-warning-foreground',
  espera: 'bg-danger text-danger-foreground',
};
const NOMBRE = { agente: 'Agente', control: 'Control', espera: 'Te espera' } as const;
const TIPOS = ['agente', 'control', 'espera'] as const;

const HORA_MS = 3_600_000;
/** Porcentaje del ancho donde cae el presente. A la derecha va lo que está en cola. */
const AHORA = 82;
/** Horas a la vista y cada cuánto va una marca. */
const PERIODOS = [
  { horas: 2, paso: 0.5 },
  { horas: 8, paso: 2 },
  { horas: 24, paso: 6 },
];

/** Qué hizo cada proyecto y cuándo. Una tarea anterior a este registro no tiene tramos y su fila queda vacía. */
export const Tiempo = ({ cola }: { cola: Tarea[] }) => {
  const { proyectos, tareas, pausada, ir } = useMundo();
  const [horas, setHoras] = useState(8);
  const ahora = useReloj(30_000);
  const { paso } = PERIODOS.find((p) => p.horas === horas)!;
  const inicio = ahora - horas * HORA_MS;
  const x = (cuando: number) => Math.min(AHORA, Math.max(0, ((cuando - inicio) / (horas * HORA_MS)) * AHORA));
  const marcas = Array.from({ length: Math.ceil(horas / paso) - 1 }, (_, i) => ahora - (i + 1) * paso * HORA_MS);
  if (proyectos.length === 0) {
    return (
      <Card>
        <Card.Content className="flex flex-wrap items-center justify-between gap-3">
          {tr('Registra un proyecto para empezar.')}
          <Button variant="secondary" onPress={() => ir('proyectos')}>
            {tr('Ir a Proyectos')}
          </Button>
        </Card.Content>
      </Card>
    );
  }
  return (
    <Card className="min-w-0">
      <Card.Header className="flex-row flex-wrap items-center gap-x-5 gap-y-3">
        <Card.Title className="mr-auto text-lg">{tr('Qué hizo cada proyecto')}</Card.Title>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
          {TIPOS.map((tipo) => (
            <li key={tipo} className="flex items-center gap-1.5">
              <span className={`rounded-full ${tipo === 'espera' ? 'h-1.5 w-4' : 'size-3'} ${TONO[tipo]}`} />
              {tr(NOMBRE[tipo])}
            </li>
          ))}
        </ul>
        <ToggleButtonGroup
          disallowEmptySelection
          aria-label={tr('Período')}
          selectedKeys={[String(horas)]}
          selectionMode="single"
          size="sm"
          onSelectionChange={(claves) => setHoras(Number([...claves][0]))}
        >
          {PERIODOS.map((p, i) => (
            <ToggleButton key={p.horas} id={String(p.horas)}>
              {i > 0 && <ToggleButtonGroup.Separator />}
              {p.horas} h
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      </Card.Header>
      <Card.Content>
        <div className="divide-y divide-separator">
          {proyectos.map((p) => {
            const suyas = tareas.filter((t) => t.p.id === p.id);
            const enCola = cola.filter((t) => t.p.id === p.id).length;
            const activa = suyas.find(ocupada);
            const frenada = suyas.some((t) => t.estado === 'Tu decisión');
            const { nombre, va, pasos } = activa ? camino(activa) : { nombre: null, va: 0, pasos: [] };
            return (
              <div key={p.id} className="grid grid-cols-[minmax(0,1fr)] items-center gap-x-4 gap-y-2 py-2.5 md:grid-cols-[210px_minmax(0,1fr)]">
                <Button fullWidth className="h-auto justify-start gap-3 px-2 py-1.5 text-left" variant="ghost" onPress={() => ir('tareas', p.id)}>
                  <Badge.Anchor>
                    <Sello grande p={p} />
                    {(activa || frenada) && (
                      <Badge color={frenada ? 'danger' : activa?.estado === 'Control' ? 'warning' : 'accent'} placement="bottom-right" size="sm" />
                    )}
                  </Badge.Anchor>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{p.nombre}</span>
                    <span className="block truncate text-sm font-normal text-muted">
                      {p.pausado ? tr('En pausa') : nombre ? tr('{0}, {1} de {2}', tr(nombre), va + 1, pasos.length) : tr(frenada ? 'Espera tu respuesta' : 'Sin agente')}
                    </span>
                  </span>
                </Button>
                <div className={`relative h-13 ${p.pausado || pausada ? 'quieto' : ''}`}>
                  <span aria-hidden="true" className="absolute inset-y-0 border-l border-foreground/50" style={{ left: `${AHORA}%` }} />
                  <div key={horas} className="revela absolute inset-0">
                    {suyas.flatMap((t) =>
                      t.tramos
                        .filter((r) => (r.hasta ?? ahora) > inicio)
                        .map((r) => <Barra key={`${t.id}${r.desde}`} ahora={ahora} ancho={x(r.hasta ?? ahora) - x(r.desde)} izq={x(r.desde)} tarea={t} tramo={r} />),
                    )}
                  </div>
                  {enCola > 0 && (
                    <span
                      className="absolute top-1 right-0 flex h-9 items-center justify-center rounded-xl bg-default px-1 text-sm text-muted"
                      style={{ left: `calc(${AHORA}% + 10px)` }}
                    >
                      <span className="truncate">
                        {enCola} <span className="max-md:hidden">{tr('en cola')}</span>
                        <span className="md:hidden">{tr('más')}</span>
                      </span>
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <div aria-hidden="true" className="relative h-6 border-t border-separator text-sm text-muted tabular-nums md:ml-[226px]">
          {marcas.map((m, i) => (
            <span key={i} className="absolute top-1 -translate-x-1/2" style={{ left: `${x(m)}%` }}>
              {formatos().reloj.format(m)}
            </span>
          ))}
          <strong className="absolute top-1 -translate-x-1/2 font-semibold text-foreground" style={{ left: `${AHORA}%` }}>
            {tr('Ahora')}
          </strong>
        </div>
      </Card.Content>
    </Card>
  );
};

const Barra = ({ tarea, tramo, izq, ancho, ahora }: { tarea: Tarea; tramo: Tramo; izq: number; ancho: number; ahora: number }) => {
  const { abrir } = useMundo();
  const viva = tramo.hasta === undefined;
  const espera = tramo.tipo === 'espera';
  const conTitulo = ancho > 11 && !espera;
  // Un tramo recién empezado mide casi nada: anclado a la derecha crece hacia atrás y no pisa "Ahora".
  const lugar = viva ? { right: `calc(${100 - AHORA}% + 2px)` } : { left: `min(${izq}%, ${AHORA}% - 10px)` };
  return (
    <Popover>
      <Button
        aria-label={`${tarea.titulo}: ${tr(NOMBRE[tramo.tipo])}`}
        className={`absolute min-w-2 justify-start overflow-hidden text-sm hover:brightness-110 ${conTitulo ? 'px-2.5' : 'px-0'} ${espera ? 'bottom-0 h-1.5 rounded-full' : 'top-1 h-9 rounded-xl'} ${TONO[tramo.tipo]} ${viva && !espera ? 'viva' : ''}`}
        style={{ ...lugar, width: `calc(${ancho}% - 2px)` }}
      >
        {conTitulo && <span className="relative z-1 truncate max-md:hidden">{tarea.titulo}</span>}
      </Button>
      <Popover.Content className="w-72">
        <Popover.Dialog className="grid gap-2">
          <p className="flex items-center gap-2 text-sm text-muted">
            <Sello p={tarea.p} /> {tarea.p.nombre} <EstadoChip estado={tarea.estado} />
          </p>
          <Popover.Heading className="font-semibold break-words">{tarea.titulo}</Popover.Heading>
          <p className="text-sm text-muted">
            {tr('{0} durante {1}, desde las {2}.', tr(NOMBRE[tramo.tipo]), duracion((tramo.hasta ?? ahora) - tramo.desde), formatos().reloj.format(tramo.desde))}
          </p>
          <Button size="sm" variant="secondary" onPress={() => abrir(tarea.id)}>
            {tr('Abrir tarea')}
          </Button>
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
};
