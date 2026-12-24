import { Button, Checkbox, CheckboxGroup, Chip, Description, Input, Label, Modal, Switch, TextArea, TextField } from '@heroui/react';
import { useState } from 'react';

import { RIESGOS, terminada, type Prioridad, type Riesgo, type Tipo } from '../../compartido/tipos.ts';
import { useAccion } from './api.ts';
import { tr } from './idioma.ts';
import { useMundo, type Proyecto } from './mundo.ts';
import { comoOpciones, Elegir, ElegirTipo } from './piezas.tsx';

const PRIORIDAD = /(^|\s)!(alta|media|baja|high|medium|low)\b/i;
const DE_INGLES: Record<string, Prioridad> = { high: 'Alta', medium: 'Media', low: 'Baja' };

/** "Tienda: exportar pedidos !alta" ya trae el proyecto y la prioridad. */
const leer = (texto: string, proyectos: Proyecto[]) => {
  const prioridad = PRIORIDAD.exec(texto)?.[2]?.toLowerCase();
  const limpio = texto.replace(PRIORIDAD, '').trim();
  const p = proyectos.find((x) => limpio.toLowerCase().startsWith(`${x.nombre.toLowerCase()}:`));
  const titulo = (p ? limpio.slice(p.nombre.length + 1) : limpio).trim();
  return {
    p,
    titulo: titulo.charAt(0).toUpperCase() + titulo.slice(1),
    prioridad: DE_INGLES[prioridad ?? ''] ?? ((prioridad ? prioridad.charAt(0).toUpperCase() + prioridad.slice(1) : 'Media') as Prioridad),
  };
};

export const Nueva = ({ abierta, cerrar }: { abierta: boolean; cerrar: () => void }) => {
  const { proyectos, tareas, filtro, ir } = useMundo();
  const [texto, setTexto] = useState('');
  const [detalle, setDetalle] = useState('');
  const [manual, setManual] = useState('');
  const [riesgo, setRiesgo] = useState<Riesgo>('Medio');
  const [tipo, setTipo] = useState<Tipo>('Automático');
  const [depende, setDepende] = useState('');
  const [cuartos, setCuartos] = useState<string[]>([]);
  const [persona, setPersona] = useState('');
  const [ya, setYa] = useState(true);
  const { enviar, esperando } = useAccion();
  const { p: escrito, titulo, prioridad } = leer(texto, proyectos);
  const p = escrito ?? proyectos.find((x) => x.id === (manual || filtro)) ?? proyectos[0];
  // Las del mismo proyecto primero: casi siempre es una de ellas.
  const previas = tareas.filter((t) => !terminada(t)).sort((a, b) => Number(b.p === p) - Number(a.p === p) || a.titulo.localeCompare(b.titulo, 'es'));
  const equipo = p?.equipo;
  const revisa = tipo === 'Revisar';
  // Los de otro proyecto no valen si se cambia después de elegirlos.
  const suyos = revisa ? [] : cuartos.filter((c) => equipo?.cuartos.some(({ id }) => id === c));
  const quien = equipo?.personas.some(({ id }) => id === persona) ? persona : '';
  const crear = async () => {
    if (!titulo || !p) return;
    if (!(await enviar('POST', 'tareas', { titulo, detalle, proyecto: p.nombre, prioridad, riesgo: revisa ? 'Bajo' : riesgo, tipo, depende, cuartos: suyos, persona: quien, estado: ya ? 'Lista' : 'Idea' }))) return;
    setTexto('');
    setDetalle('');
    setRiesgo('Medio');
    setTipo('Automático');
    setDepende('');
    setCuartos([]);
    setPersona('');
    cerrar();
  };
  return (
    <Modal.Backdrop isOpen={abierta} onOpenChange={(si) => !si && cerrar()}>
      <Modal.Container placement="center">
        <Modal.Dialog className="sm:max-w-xl">
          <Modal.CloseTrigger aria-label={tr('Cerrar')} />
          <Modal.Header>
            <Modal.Heading className="text-xl font-semibold">{tr('Nueva tarea')}</Modal.Heading>
          </Modal.Header>
          {p ? (
            <>
              <Modal.Body>
                <form
                  className="grid gap-4"
                  id="nueva"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void crear();
                  }}
                >
                  <TextField autoFocus maxLength={160} value={texto} variant="secondary" onChange={setTexto}>
                    <Label>{tr('Qué hay que hacer')}</Label>
                    <Input autoComplete="off" placeholder={tr('{0}: avisar si falta un dato !alta', p.nombre)} />
                    <Description>{tr('Con el proyecto adelante y !alta, !media o !baja, se completa solo.')}</Description>
                  </TextField>
                  <TextField value={detalle} variant="secondary" onChange={setDetalle}>
                    <Label>{tr(revisa ? 'Qué mirar' : 'Cómo se sabe que está bien')}</Label>
                    <TextArea rows={4} />
                    {revisa && <Description>{tr('Una parte del producto o algo que te preocupa. Vacío, lo revisa entero.')}</Description>}
                  </TextField>
                  <ElegirTipo valor={tipo} alElegir={setTipo} />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Elegir deshabilitado={escrito !== undefined} etiqueta={tr('Proyecto')} opciones={proyectos.map((x) => ({ id: x.id, texto: x.nombre }))} valor={p.id} alElegir={setManual} />
                    {!revisa && <Elegir etiqueta={tr('Riesgo')} opciones={comoOpciones(RIESGOS)} valor={riesgo} alElegir={setRiesgo} />}
                  </div>
                  {previas.length > 0 && (
                    <Elegir
                      etiqueta={tr('Empieza después de')}
                      opciones={[{ id: '', texto: tr('No depende de otra') }, ...previas.map((t) => ({ id: t.id, texto: `${t.titulo} (${t.p.nombre})` }))]}
                      valor={depende}
                      alElegir={setDepende}
                    />
                  )}
                  {equipo && (
                    <>
                      {equipo.cuartos.length > 1 && !revisa && (
                        <CheckboxGroup value={suyos} onChange={setCuartos}>
                          <Label>{tr('Qué cuartos toca')}</Label>
                          <Description>{tr('Nadie más trabaja ahí mientras se hace. Sin ninguno, toma el proyecto entero.')}</Description>
                          <div className="mt-1 flex flex-wrap gap-x-5 gap-y-2">
                            {equipo.cuartos.map(({ id }) => (
                              <Checkbox key={id} value={id} variant="secondary">
                                <Checkbox.Content className="flex items-center gap-2">
                                  <Checkbox.Control>
                                    <Checkbox.Indicator />
                                  </Checkbox.Control>
                                  {id === 'pasillo' ? tr('Pasillo') : id}
                                </Checkbox.Content>
                              </Checkbox>
                            ))}
                          </div>
                        </CheckboxGroup>
                      )}
                      <Elegir etiqueta={tr('Quién la hace')} opciones={[{ id: '', texto: tr('La primera Mac libre') }, ...equipo.personas.map(({ id, nombre }) => ({ id, texto: nombre }))]} valor={quien} alElegir={setPersona} />
                    </>
                  )}
                  <Switch isSelected={ya} onChange={setYa}>
                    <Switch.Content className="flex items-start gap-3">
                      <Switch.Control className="mt-0.5 shrink-0">
                        <Switch.Thumb />
                      </Switch.Control>
                      <span className="grid gap-0.5">
                        <span className="font-medium">{tr('Dejarla en Lista')}</span>
                        <span className="text-sm font-normal text-muted">{tr('Un agente la toma apenas haya lugar. Si no, queda como Idea.')}</span>
                      </span>
                    </Switch.Content>
                  </Switch>
                </form>
              </Modal.Body>
              <Modal.Footer>
                <Chip size="sm" variant="soft">
                  {tr('Prioridad {0}', tr(prioridad).toLowerCase())}
                </Chip>
                <Button form="nueva" isDisabled={!titulo} isPending={esperando} type="submit">
                  {tr('Crear tarea')}
                </Button>
              </Modal.Footer>
            </>
          ) : (
            <>
              <Modal.Body>{tr('Primero registra un proyecto: ahí trabajan los agentes.')}</Modal.Body>
              <Modal.Footer>
                <Button
                  onPress={() => {
                    cerrar();
                    ir('proyectos');
                  }}
                >
                  {tr('Ir a Proyectos')}
                </Button>
              </Modal.Footer>
            </>
          )}
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
};
