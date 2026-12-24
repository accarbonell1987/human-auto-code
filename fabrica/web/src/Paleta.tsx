import { ListBox, Modal, SearchField } from '@heroui/react';
import { FolderGit2, ListChecks, Pause, Play, Plus } from 'lucide-react';
import { Autocomplete, useFilter } from 'react-aria-components';

import { accion } from './api.ts';
import { tr } from './idioma.ts';
import { useMundo } from './mundo.ts';
import { Sello } from './piezas.tsx';

export const Paleta = ({ abierta, cerrar }: { abierta: boolean; cerrar: () => void }) => (
  <Modal.Backdrop isOpen={abierta} onOpenChange={(si) => !si && cerrar()}>
    <Modal.Container placement="top">
      <Modal.Dialog aria-label={tr('Buscar y hacer')} className="overflow-hidden p-0 sm:max-w-xl">
        <Resultados cerrar={cerrar} />
      </Modal.Dialog>
    </Modal.Container>
  </Modal.Backdrop>
);

const Resultados = ({ cerrar }: { cerrar: () => void }) => {
  const { pausada, proyectos, tareas, nueva, ir, abrir } = useMundo();
  const { contains } = useFilter({ sensitivity: 'base' });
  const cosas = [
    { id: 'nueva', texto: tr('Crear una tarea'), nota: tr('Acción'), icono: <Plus className="size-4" />, hacer: nueva },
    {
      id: 'pausa',
      texto: tr(pausada ? 'Reanudar la fábrica' : 'Pausar la fábrica'),
      nota: tr('Acción'),
      icono: pausada ? <Play className="size-4" /> : <Pause className="size-4" />,
      hacer: () => void accion('POST', 'pausa', { pausada: !pausada }),
    },
    { id: 'tareas', texto: tr('Ver todas las tareas'), nota: tr('Ir a'), icono: <ListChecks className="size-4" />, hacer: () => ir('tareas') },
    { id: 'proyectos', texto: tr('Ver los proyectos'), nota: tr('Ir a'), icono: <FolderGit2 className="size-4" />, hacer: () => ir('proyectos') },
    ...proyectos.map((p) => ({ id: `p-${p.id}`, texto: tr('Tareas de {0}', p.nombre), nota: tr('Proyecto'), icono: <Sello p={p} />, hacer: () => ir('tareas', p.id) })),
    ...tareas.map((t) => ({ id: t.id, texto: t.titulo, nota: tr(t.estado), icono: <Sello p={t.p} />, hacer: () => abrir(t.id) })),
  ];
  return (
    <Autocomplete filter={contains}>
      <SearchField autoFocus aria-label={tr('Buscar una tarea, un proyecto o una acción')} className="p-3" variant="secondary">
        <SearchField.Group>
          <SearchField.SearchIcon />
          <SearchField.Input placeholder={tr('Busca una tarea, un proyecto o una acción')} />
          <SearchField.ClearButton aria-label={tr('Borrar búsqueda')} />
        </SearchField.Group>
      </SearchField>
      <ListBox
        aria-label={tr('Resultados')}
        className="max-h-[50vh] overflow-y-auto px-2 pb-2"
        renderEmptyState={() => <p className="px-3 py-6 text-center text-muted">{tr('Nada coincide con esa búsqueda.')}</p>}
        selectionMode="none"
        onAction={(clave) => {
          cerrar();
          cosas.find((c) => c.id === clave)?.hacer();
        }}
      >
        {cosas.map((c) => (
          <ListBox.Item key={c.id} className="gap-3" id={c.id} textValue={c.texto}>
            <span className="grid size-6 shrink-0 place-items-center">{c.icono}</span>
            <span className="min-w-0 flex-1 truncate">{c.texto}</span>
            <span className="text-sm text-muted">{c.nota}</span>
          </ListBox.Item>
        ))}
      </ListBox>
    </Autocomplete>
  );
};
