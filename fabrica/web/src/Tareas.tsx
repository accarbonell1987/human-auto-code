import {
  Button,
  Card,
  Checkbox,
  Description,
  Label,
  ListBox,
  SearchField,
  Table,
  ToggleButton,
  ToggleButtonGroup,
  type Selection,
  type SortDescriptor,
} from '@heroui/react';
import { useState } from 'react';

import { PRIORIDADES, RIESGOS } from '../../compartido/tipos.ts';
import { tr } from './idioma.ts';
import { ESTADOS, mover, sePuedeMover, useMundo, type Estado, type Tarea } from './mundo.ts';
import { comoOpciones, Elegir, EstadoChip, Sello } from './piezas.tsx';

const buscable = (texto: string) => texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const COMPARAR: Record<string, (a: Tarea, b: Tarea) => number> = {
  titulo: (a, b) => a.titulo.localeCompare(b.titulo, 'es'),
  proyecto: (a, b) => a.p.nombre.localeCompare(b.p.nombre, 'es'),
  estado: (a, b) => ESTADOS.indexOf(a.estado) - ESTADOS.indexOf(b.estado),
  prioridad: (a, b) => PRIORIDADES.indexOf(a.prioridad) - PRIORIDADES.indexOf(b.prioridad),
  // El más alto primero.
  riesgo: (a, b) => RIESGOS.indexOf(b.riesgo) - RIESGOS.indexOf(a.riesgo),
};

export const Tareas = () => {
  const { tareas, proyectos, abrir, filtro, ir } = useMundo();
  const [busca, setBusca] = useState('');
  const [estado, setEstado] = useState<Estado | 'todos'>('todos');
  const [orden, setOrden] = useState<SortDescriptor>({ column: 'estado', direction: 'ascending' });
  const [marcadas, setMarcadas] = useState<Selection>(new Set());
  const sentido = orden.direction === 'descending' ? -1 : 1;
  const visibles = tareas
    .filter((t) => (!filtro || t.p.id === filtro) && (estado === 'todos' || t.estado === estado) && buscable(t.titulo).includes(buscable(busca.trim())))
    .sort((a, b) => sentido * (COMPARAR[String(orden.column)]?.(a, b) ?? 0) || COMPARAR.prioridad!(a, b) || b.creada - a.creada);
  // Lo que un filtro oculta no se mueve sin que se vea.
  const elegidas = visibles.filter((t) => marcadas === 'all' || marcadas.has(t.id));
  const vacio = <p className="p-6 text-center text-muted">{tr(tareas.length === 0 ? 'Todavía no hay tareas. Crea la primera aquí o en Obsidian.' : 'Ninguna tarea coincide con los filtros.')}</p>;
  const boton = (a: 'Idea' | 'Lista', texto: 'Pasar a Lista' | 'Volver a Idea') => {
    const n = elegidas.filter((t) => sePuedeMover(t, a)).length;
    return (
      n > 0 && (
        <Button
          size="sm"
          variant="secondary"
          onPress={() => {
            void mover(elegidas, a);
            setMarcadas(new Set());
          }}
        >
          {tr(texto)}
          {n < elegidas.length && ` (${n})`}
        </Button>
      )
    );
  };
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <h1 className="text-3xl leading-tight font-semibold">{tr('Tareas')}</h1>
      {proyectos.length > 1 && (
        <ToggleButtonGroup
          disallowEmptySelection
          isDetached
          aria-label={tr('Proyecto')}
          className="flex-wrap justify-start"
          selectedKeys={[filtro || 'todos']}
          selectionMode="single"
          size="sm"
          onSelectionChange={(claves) => {
            const clave = String([...claves][0]);
            ir('tareas', clave === 'todos' ? '' : clave);
          }}
        >
          {[{ id: 'todos', nombre: tr('Todos') }, ...proyectos].map((p) => (
            <ToggleButton key={p.id} id={p.id}>
              {p.nombre}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      )}
      <div className="flex flex-wrap gap-2">
        <SearchField aria-label={tr('Buscar tareas')} className="min-w-0 flex-[1_1_220px]" value={busca} onChange={setBusca}>
          <SearchField.Group>
            <SearchField.SearchIcon />
            <SearchField.Input placeholder={tr('Buscar por título')} />
            <SearchField.ClearButton aria-label={tr('Borrar búsqueda')} />
          </SearchField.Group>
        </SearchField>
        <Elegir
          oculta
          className="w-48"
          etiqueta={tr('Estado')}
          opciones={[{ id: 'todos' as const, texto: tr('Todos los estados') }, ...comoOpciones(ESTADOS)]}
          valor={estado}
          alElegir={setEstado}
        />
      </div>
      {elegidas.length > 0 && (
        <Card className="sticky top-2 z-10 flex-row flex-wrap items-center gap-2 py-2 shadow-lg max-md:hidden">
          <strong className="mr-auto">{tr(elegidas.length === 1 ? '1 seleccionada' : '{0} seleccionadas', elegidas.length)}</strong>
          {boton('Lista', 'Pasar a Lista')}
          {boton('Idea', 'Volver a Idea')}
        </Card>
      )}
      <div className="hidden md:block">
        <Table>
          <Table.ScrollContainer>
            <Table.Content
              aria-label={tr('Tareas')}
              className="min-w-[720px]"
              selectedKeys={marcadas}
              selectionMode="multiple"
              sortDescriptor={orden}
              onRowAction={(clave) => abrir(String(clave))}
              onSelectionChange={setMarcadas}
              onSortChange={setOrden}
            >
              <Table.Header>
                <Table.Column className="w-10 pe-0">
                  <Marca etiqueta={tr('Seleccionar todas')} />
                </Table.Column>
                {([['titulo', 'Tarea'], ['proyecto', 'Proyecto'], ['estado', 'Estado'], ['prioridad', 'Prioridad'], ['riesgo', 'Riesgo']] as const).map(([id, texto]) => (
                  <Table.Column key={id} allowsSorting id={id} isRowHeader={id === 'titulo'}>
                    {({ sortDirection }) => <Table.SortableColumnHeader sortDirection={sortDirection}>{tr(texto)}</Table.SortableColumnHeader>}
                  </Table.Column>
                ))}
              </Table.Header>
              <Table.Body renderEmptyState={() => vacio}>
                {visibles.map((t) => (
                  <Table.Row key={t.id} className="cursor-pointer" id={t.id}>
                    <Table.Cell className="pe-0">
                      <Marca etiqueta={tr('Seleccionar {0}', t.titulo)} />
                    </Table.Cell>
                    <Table.Cell className="font-medium">
                      {t.titulo}
                      {t.tipo !== 'Automático' && <span className="block text-sm font-normal text-muted">{tr(t.tipo)}</span>}
                    </Table.Cell>
                    <Table.Cell>
                      <span className="flex items-center gap-2">
                        <Sello p={t.p} />
                        {t.p.nombre}
                      </span>
                    </Table.Cell>
                    <Table.Cell>
                      <EstadoChip estado={t.estado} />
                    </Table.Cell>
                    <Table.Cell>{tr(t.prioridad)}</Table.Cell>
                    <Table.Cell>{tr(t.riesgo)}</Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table.Content>
          </Table.ScrollContainer>
        </Table>
      </div>
      <Card className="p-1 md:hidden">
        <ListBox aria-label={tr('Tareas')} renderEmptyState={() => vacio} selectionMode="none" onAction={(clave) => abrir(String(clave))}>
          {visibles.map((t) => (
            <ListBox.Item key={t.id} className="gap-3 py-2.5" id={t.id} textValue={t.titulo}>
              <Sello p={t.p} />
              <span className="min-w-0 flex-1">
                <Label className="block break-words whitespace-normal">{t.titulo}</Label>
                <Description>{[...(t.tipo === 'Automático' ? [] : [tr(t.tipo)]), tr('Prioridad {0}', tr(t.prioridad).toLowerCase())].join(' · ')}</Description>
              </span>
              <EstadoChip estado={t.estado} />
            </ListBox.Item>
          ))}
        </ListBox>
      </Card>
    </div>
  );
};

const Marca = ({ etiqueta }: { etiqueta: string }) => (
  <Checkbox aria-label={etiqueta} slot="selection" variant="secondary">
    <Checkbox.Content>
      <Checkbox.Control>
        <Checkbox.Indicator />
      </Checkbox.Control>
    </Checkbox.Content>
  </Checkbox>
);
