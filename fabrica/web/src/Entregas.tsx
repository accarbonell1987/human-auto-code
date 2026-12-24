import { Button, Card, Chip, ToggleButton, ToggleButtonGroup } from '@heroui/react';
import { CornerDownRight, ListChecks } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

import { TodoListo } from './Dibujos.tsx';
import { entregadas, ETAPAS, frenos, llego, seSabe, ultimosDias, type Etapa } from './resultados.ts';
import { formatos, tr } from './idioma.ts';
import { contar, duracion, useMundo, useReloj, type Tarea } from './mundo.ts';
import { Sello } from './piezas.tsx';

const PERIODOS = [
  { dias: 1, texto: 'Hoy' },
  { dias: 7, texto: '7 días' },
  { dias: 30, texto: '30 días' },
] as const;

/** Lo que le importa a quien responde por el resultado: qué salió, dónde está y qué lo frena. */
export const Entregas = () => {
  const { tareas, proyectos } = useMundo();
  const [periodo, setPeriodo] = useState(1);
  const [etapa, setEtapa] = useState<Etapa>('cuando');
  const ahora = useReloj(60_000);
  const dias = ultimosDias(periodo, ahora);
  const cuentas = ETAPAS.map((e) => ({
    ...e,
    n: entregadas(tareas, e.id, dias).length,
    sinDatos: proyectos.filter((p) => !seSabe(p, e.id, tareas)),
  }));
  const ninguno = (e: (typeof cuentas)[number]) => e.sinDatos.length > 0 && e.sinDatos.length === proyectos.length;
  const [completadas, , produccion] = cuentas as [(typeof cuentas)[number], (typeof cuentas)[number], (typeof cuentas)[number]];
  const hechas = contar(completadas.n, 'tarea completada', 'tareas completadas');
  const titular =
    completadas.n === 0
      ? tr('Todavía no se completó ninguna tarea')
      : produccion.sinDatos.length > 0
        ? hechas
        : tr('{0}, {1} en producción', hechas, produccion.n === 0 ? tr('ninguna') : produccion.n);
  const elegida = cuentas.find((e) => e.id === etapa)!;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 pt-2 md:pt-6">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 flex-[1_1_340px]">
          <p className="text-muted first-letter:uppercase">{periodo === 1 ? formatos().larga.format(ahora) : tr('Últimos {0} días', periodo)}</p>
          <h1 className="mt-1 text-3xl leading-tight font-semibold md:text-4xl">
            {titular}
          </h1>
        </div>
        <ToggleButtonGroup disallowEmptySelection aria-label={tr('Período')} selectedKeys={[String(periodo)]} selectionMode="single" size="sm" onSelectionChange={(claves) => setPeriodo(Number([...claves][0]))}>
          {PERIODOS.map((p, i) => (
            <ToggleButton key={p.dias} id={String(p.dias)}>
              {i > 0 && <ToggleButtonGroup.Separator />}
              {tr(p.texto)}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <Card className="gap-0 p-0">
          <ToggleButtonGroup
            disallowEmptySelection
            fullWidth
            isDetached
            aria-label={tr('Etapa')}
            className="grid grid-cols-3 gap-0 border-b border-separator"
            selectedKeys={[etapa]}
            selectionMode="single"
            onSelectionChange={(claves) => setEtapa([...claves][0] as Etapa)}
          >
            {cuentas.map((e) => (
              <ToggleButton
                key={e.id}
                className="etapa h-full w-full flex-col items-start justify-start gap-1 rounded-none bg-transparent px-4 py-4 text-left whitespace-normal md:px-6 md:py-5"
                id={e.id}
              >
                {ninguno(e) ? (
                  <span className="flex h-9 items-center text-base leading-tight font-medium text-muted">{tr('Sin datos')}</span>
                ) : (
                  <span className="text-4xl leading-none font-semibold text-foreground tabular-nums">{e.n}</span>
                )}
                <span className="text-sm leading-tight font-normal text-muted">{tr(e.nombre)}</span>
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          <Card.Content className="grid grid-cols-[minmax(0,1fr)] gap-3 p-3 md:p-4">
            {!ninguno(elegida) && (periodo === 1 ? <Salidas dias={dias} etapa={etapa} /> : <Periodo dias={dias} etapa={etapa} />)}
            {elegida.sinDatos.length > 0 && <SinDatos nombres={elegida.sinDatos.map((p) => p.nombre)} />}
          </Card.Content>
        </Card>
        <Frenos />
      </div>
    </div>
  );
};

const SinDatos = ({ nombres }: { nombres: string[] }) => {
  const { ir } = useMundo();
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-2 py-1 text-sm text-muted">
      <p className="min-w-0 flex-[1_1_240px] text-pretty">{tr('No se sabe qué hay publicado en {0}. Agrega su dirección en los ajustes del proyecto.', formatos().lista.format(nombres))}</p>
      <Button size="sm" variant="tertiary" onPress={() => ir('proyectos')}>
        {tr('Ir a Proyectos')}
      </Button>
    </div>
  );
};

const Llego = ({ t }: { t: Tarea }) => {
  const { tareas } = useMundo();
  if (llego(t, 'produccion')) return <Chip color="success" size="sm" variant="soft">{tr('Producción')}</Chip>;
  if (llego(t, 'desarrollo')) return <Chip color="accent" size="sm" variant="soft">{tr('Desarrollo')}</Chip>;
  if (seSabe(t.p, 'desarrollo', tareas) || seSabe(t.p, 'produccion', tareas)) return <Chip size="sm" variant="soft">{tr('Por subir')}</Chip>;
  return null;
};

const varias = (etapa: Etapa) => tr(ETAPAS.find((e) => e.id === etapa)!.varias);

const vacio = (etapa: Etapa, dias: number) => (
  <p className="px-2 py-6 text-center text-muted">{tr(dias === 1 ? 'Hoy todavía no hay {0}.' : 'En los últimos {1} días no hay {0}.', varias(etapa), dias)}</p>
);

const Salidas = ({ etapa, dias }: { etapa: Etapa; dias: number[] }) => {
  const { tareas, abrir } = useMundo();
  const suyas = entregadas(tareas, etapa, dias);
  if (suyas.length === 0) return vacio(etapa, 1);
  return (
    <ul className="grid">
      {suyas.map(({ t }) => (
        <li key={t.id}>
          <Button fullWidth className="h-auto justify-start gap-3 px-2 py-3 text-left whitespace-normal" variant="ghost" onPress={() => abrir(t.id)}>
            <Sello grande p={t.p} />
            <span className="min-w-0 flex-1">
              <span className="block font-medium break-words">{t.titulo}</span>
              <span className="block text-sm font-normal text-muted">{t.p.nombre}</span>
            </span>
            <Llego t={t} />
          </Button>
        </li>
      ))}
    </ul>
  );
};

const EJE = { tickLine: false, axisLine: false, tick: { fill: 'var(--muted)', fontSize: 12 } } as const;

/** Con más de un día ya no se lee tarea por tarea: importa el ritmo y de qué producto es. */
const Periodo = ({ etapa, dias }: { etapa: Etapa; dias: number[] }) => {
  const { proyectos, tareas, ir } = useMundo();
  const suyas = entregadas(tareas, etapa, dias);
  if (suyas.length === 0) return vacio(etapa, dias.length);
  const datos = dias.map((dia) => ({ dia, n: suyas.filter((s) => s.dia === dia).length }));
  const filas = proyectos
    .map((p) => ({ p, n: suyas.filter((s) => s.t.p.id === p.id).length }))
    .filter((f) => f.n > 0)
    .sort((a, b) => b.n - a.n);
  const tope = Math.max(1, ...filas.map((f) => f.n));
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <ResponsiveContainer height={150} width="100%">
        <BarChart accessibilityLayer barCategoryGap="28%" data={datos} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--separator)" vertical={false} />
          <XAxis {...EJE} dataKey="dia" minTickGap={28} tickFormatter={(dia: number) => formatos().corta.format(dia)} tickMargin={8} />
          <YAxis {...EJE} allowDecimals={false} tickCount={3} width={28} />
          <Tooltip content={<Globo varias={varias(etapa)} />} cursor={{ fill: 'var(--default)', opacity: 0.6 }} isAnimationActive={false} />
          <Bar dataKey="n" fill="var(--accent)" isAnimationActive={false} maxBarSize={24} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
      <ul className="grid">
        {filas.map(({ p, n }) => (
          <li key={p.id}>
            <Button fullWidth className="h-auto justify-start gap-3 px-2 py-1.5 text-left" variant="ghost" onPress={() => ir('tareas', p.id)}>
              <Sello p={p} />
              <span className="w-36 shrink-0 truncate font-normal">{p.nombre}</span>
              <span aria-hidden="true" className="flex h-1.5 flex-1">
                <span className="rounded-full bg-accent" style={{ width: `${(n / tope) * 100}%` }} />
              </span>
              <span className="w-8 text-right tabular-nums">{n}</span>
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
};

/** Recharts le pasa el día y el valor de la barra señalada. */
const Globo = ({ varias, active, payload, label }: { varias: string; active?: boolean; payload?: { value?: unknown }[]; label?: string | number }) =>
  active && payload?.length ? (
    <div className="rounded-xl bg-overlay px-3 py-2 text-sm text-overlay-foreground shadow-overlay">
      <p className="text-muted first-letter:uppercase">{formatos().larga.format(Number(label))}</p>
      <p>
        <strong className="font-semibold tabular-nums">{Number(payload[0]?.value ?? 0)}</strong> {varias}
      </p>
    </div>
  ) : null;

const Frenos = () => {
  const { tareas, abrir, ir, seguidas } = useMundo();
  const ahora = useReloj(30_000);
  const todos = useMemo(() => frenos(tareas), [tareas]);
  const paradas = new Set(todos.flatMap((f) => [f.t, ...f.detras])).size;
  const tuyas = todos.filter((f) => f.tuya).length;
  if (todos.length === 0) {
    return (
      <Card className="text-center">
        <TodoListo />
        <Card.Header className="items-center">
          <Card.Title>{tr('Nada frenado')}</Card.Title>
          <Card.Description>{tr('No hay tareas en espera.')}</Card.Description>
        </Card.Header>
      </Card>
    );
  }
  return (
    <Card className="gap-2">
      <Card.Header className="px-1">
        <Card.Title className="text-xl">{contar(paradas, 'tarea frenada', 'tareas frenadas')}</Card.Title>
      </Card.Header>
      <Card.Content>
        <ul className="-mx-1 grid">
          {todos.map((f) => (
            <li key={f.t.id}>
              <Button fullWidth className="h-auto items-start justify-start gap-3 px-2 py-2.5 text-left whitespace-normal" variant="ghost" onPress={() => (f.enProyectos ? ir('proyectos') : abrir(f.t.id))}>
                <Sello p={f.t.p} />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium break-words">{f.t.titulo}</span>
                  <span className={`block text-sm font-normal ${f.tuya ? 'text-danger-soft-foreground' : 'text-warning-soft-foreground'}`}>
                    {f.desde === undefined ? tr(f.causa) : tr('{0}, hace {1}', tr(f.causa), duracion(ahora - f.desde))}
                  </span>
                  {f.detras.map((x) => (
                    <span key={x.id} className="mt-1 flex items-start gap-1.5 text-sm font-normal text-muted">
                      <CornerDownRight aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                      <span className="min-w-0 break-words">{tr('Frena: {0}', x.titulo)}</span>
                    </span>
                  ))}
                </span>
              </Button>
            </li>
          ))}
        </ul>
      </Card.Content>
      {tuyas > 0 && (
        <Card.Footer>
          <Button fullWidth onPress={seguidas}>
            <ListChecks className="size-4" /> {tr(tuyas === 1 ? 'Responder la que falta' : 'Responder las {0}', tuyas)}
          </Button>
        </Card.Footer>
      )}
    </Card>
  );
};
