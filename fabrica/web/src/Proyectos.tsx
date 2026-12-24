import { AlertDialog, Button, Card, Chip, Description, Dropdown, Input, Label, Meter, Modal, Spinner, TextField } from '@heroui/react';
import { CircleAlert, MoreHorizontal, Plus, Rocket, ShieldCheck } from 'lucide-react';
import { useState } from 'react';

import type { Fijo } from '../../compartido/idioma.ts';
import { acabada, type Proyecto as Registrado, type VistaDeEquipo } from '../../compartido/tipos.ts';
import { accion, useAccion } from './api.ts';
import { ElegirBoveda } from './Boveda.tsx';
import { mostrar, tr } from './idioma.ts';
import { integradaHoy, ocupada, tokens, useMundo, type Proyecto } from './mundo.ts';
import { Elegir, Sello } from './piezas.tsx';

type Dialogo = { que: 'boveda' } | { que: 'quitar' | 'habilitar' | 'ajustes'; p: Registrado } | { que: 'registrar' } | null;

export const Proyectos = () => {
  const { proyectos, boveda } = useMundo();
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const cerrar = () => setDialogo(null);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl leading-tight font-semibold">{tr('Proyectos')}</h1>
        <div className="flex flex-wrap gap-2">
          {!boveda && (
            <Button variant="ghost" onPress={() => setDialogo({ que: 'boveda' })}>
              {tr('Elegir bóveda de Obsidian')}
            </Button>
          )}
          <Button variant="secondary" onPress={() => setDialogo({ que: 'registrar' })}>
            <Plus className="size-4" /> {tr('Registrar proyecto')}
          </Button>
        </div>
      </div>
      {proyectos.length === 0 && (
        <Card>
          <Card.Content className="text-muted">{tr('Todavía no hay ninguno. Registra el primero para poder crear tareas.')}</Card.Content>
        </Card>
      )}
      <ul className="grid gap-4 lg:grid-cols-2">
        {proyectos.map((p) => p.registro && <Tarjeta key={p.id} p={p} pedir={setDialogo} registro={p.registro} />)}
      </ul>
      <Modal.Backdrop isOpen={dialogo?.que === 'boveda' && !boveda} onOpenChange={(si) => !si && cerrar()}>
        <Modal.Container placement="center" scroll="inside">
          <Modal.Dialog className="sm:max-w-lg">
            <Modal.CloseTrigger aria-label={tr('Cerrar')} />
            <Modal.Header>
              <Modal.Heading className="text-xl font-semibold">{tr('¿Dónde guardamos tus tareas?')}</Modal.Heading>
            </Modal.Header>
            <Modal.Body>
              <ElegirBoveda />
            </Modal.Body>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
      <Modal.Backdrop isOpen={dialogo?.que === 'registrar'} onOpenChange={(si) => !si && cerrar()}>
        <Modal.Container placement="center" scroll="inside">
          <Modal.Dialog className="sm:max-w-xl">
            <Modal.CloseTrigger aria-label={tr('Cerrar')} />
            <Registrar cerrar={cerrar} />
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
      <Modal.Backdrop isOpen={dialogo?.que === 'ajustes'} onOpenChange={(si) => !si && cerrar()}>
        <Modal.Container placement="center" scroll="inside">
          <Modal.Dialog className="sm:max-w-lg">
            <Modal.CloseTrigger aria-label={tr('Cerrar')} />
            {dialogo?.que === 'ajustes' && <Ajustes cerrar={cerrar} p={dialogo.p} />}
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
      <Confirmar cerrar={cerrar} dialogo={dialogo} />
    </div>
  );
};

const Tarjeta = ({ p, registro, pedir }: { p: Proyecto; registro: Registrado; pedir: (d: Dialogo) => void }) => {
  const { tareas, consumoDeHoy, corridas, ir } = useMundo();
  const suyas = tareas.filter((t) => t.p.id === p.id);
  const activa = suyas.find(ocupada);
  const { produccion, prueba, alIntegrar } = registro.despliegue;
  const permitida = produccion === 'permitida';
  const conTrabajo = corridas.some((c) => c.proyectoId === p.id && !acabada(c));
  const gastos = Object.values(consumoDeHoy).map((c) => c.salida);
  const suyo = consumoDeHoy[p.id];
  const cuentas = [
    ['Te esperan', suyas.filter((t) => t.estado === 'Tu decisión').length],
    ['En Lista', suyas.filter((t) => t.estado === 'Lista').length],
    ['Integradas hoy', suyas.filter(integradaHoy).length],
  ] as const;
  return (
    <li>
      <Card className="grid h-full grid-cols-[minmax(0,1fr)] content-start gap-4 p-5">
        <div className="flex items-center gap-3">
          <Sello grande p={p} />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-lg leading-tight font-semibold">{p.nombre}</h2>
            <p className="truncate text-sm text-muted">{tr(p.equipo ? 'Equipo · rama {0}' : 'Obsidian · rama {0}', registro.rama)}</p>
          </div>
          <Dropdown>
            <Button isIconOnly aria-label={tr('Acciones de {0}', p.nombre)} size="sm" variant="ghost">
              <MoreHorizontal className="size-4" />
            </Button>
            <Dropdown.Popover>
              <Dropdown.Menu
                disabledKeys={conTrabajo ? ['quitar'] : []}
                onAction={(clave) => {
                  if (clave === 'tareas') ir('tareas', p.id);
                  if (clave === 'pausa') void accion('POST', 'pausa', { pausada: !p.pausado, proyecto: p.id });
                  if (clave === 'bloquear') void accion('POST', `proyectos/${p.id}/produccion`, { permitida: false });
                  if (clave === 'ajustes' || clave === 'quitar') pedir({ que: clave, p: registro });
                }}
              >
                <Dropdown.Item id="tareas" textValue={tr('Ver sus tareas')}>
                  <Label>{tr('Ver sus tareas')}</Label>
                </Dropdown.Item>
                <Dropdown.Item id="pausa" textValue={tr(p.pausado ? 'Reanudar' : 'Pausar')}>
                  <Label>{tr(p.pausado ? 'Reanudar' : 'Pausar')}</Label>
                </Dropdown.Item>
                <Dropdown.Item id="ajustes" textValue={tr('Ajustes')}>
                  <Label>{tr('Ajustes')}</Label>
                </Dropdown.Item>
                {permitida ? (
                  <Dropdown.Item id="bloquear" textValue={tr('Bloquear producción')}>
                    <Label>{tr('Bloquear producción')}</Label>
                  </Dropdown.Item>
                ) : null}
                <Dropdown.Item id="quitar" textValue={tr('Quitar de la fábrica')} variant="danger">
                  <Label>{tr('Quitar de la fábrica')}</Label>
                  {conTrabajo && <Description>{tr('Tiene tareas empezadas')}</Description>}
                </Dropdown.Item>
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown>
        </div>
        <p className="min-h-6 break-words">
          {p.pausado ? (
            tr('En pausa. No toma tareas nuevas.')
          ) : activa ? (
            <>
              {tr(activa.estado === 'Control' ? 'En control' : 'Trabajando')}: <strong className="font-semibold">{activa.titulo}</strong>
            </>
          ) : (
            tr('Sin trabajo en marcha.')
          )}
        </p>
        <dl className="grid grid-cols-3 gap-2 text-sm">
          {cuentas.map(([nombre, n]) => (
            <div key={nombre} className="flex flex-col-reverse justify-end">
              <dt className="text-muted">{tr(nombre)}</dt>
              <dd className={`text-2xl leading-tight font-semibold tabular-nums ${nombre === 'Te esperan' && n > 0 ? 'text-danger-soft-foreground' : ''}`}>{n}</dd>
            </div>
          ))}
        </dl>
        {p.equipo && <Cuartos equipo={p.equipo} tareas={suyas} />}
        {/* La barra compara proyectos: con uno solo estaría siempre llena. */}
        {suyo && gastos.length > 1 ? (
          <Meter aria-label={tr('Consumo de hoy de {0}', p.nombre)} size="sm" value={(suyo.salida / Math.max(1, ...gastos)) * 100} valueLabel={tr('{0} tokens escritos', tokens(suyo))}>
            <Label className="text-sm">{tr('Consumo de hoy')}</Label>
            <Meter.Output className="text-sm" />
            <Meter.Track>
              <Meter.Fill />
            </Meter.Track>
          </Meter>
        ) : (
          <p className="flex justify-between text-sm">
            <span className="font-medium">{tr('Consumo de hoy')}</span> {suyo ? tr('{0} tokens escritos', tokens(suyo)) : tr('Nada todavía')}
          </p>
        )}
        <div className="grid gap-3 border-t border-separator pt-4" aria-live="polite">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <div className="min-w-0 flex-[1_1_200px] text-sm">
              <p className="font-semibold">{tr(permitida ? 'Producción habilitada' : 'Producción bloqueada')}</p>
              <p className="text-muted">
                {tr(permitida ? 'Siempre con una copia restaurada antes.' : alIntegrar ? 'Integrar aquí publica: lo aprobado queda esperando.' : 'Integra sin publicar.')}
              </p>
            </div>
            {permitida ? (
              <Chip color="success" variant="soft">
                <ShieldCheck className="size-3.5" /> <Chip.Label>{tr('Publica sola')}</Chip.Label>
              </Chip>
            ) : (
              <Button isPending={prueba.enCurso} size="sm" variant="outline" onPress={() => pedir({ que: 'habilitar', p: registro })}>
                {prueba.enCurso && <Spinner color="current" size="sm" />}
                {tr(prueba.enCurso ? 'Probando la copia' : 'Habilitar producción')}
              </Button>
            )}
          </div>
          {prueba.texto && (
            <p className={`max-h-40 overflow-auto text-sm whitespace-pre-line [overflow-wrap:anywhere] ${prueba.enCurso ? 'text-muted' : 'text-danger-soft-foreground'}`}>{mostrar(prueba.texto)}</p>
          )}
        </div>
      </Card>
    </li>
  );
};

/** Quién trabaja en cada parte del repositorio. */
const Cuartos = ({ equipo, tareas }: { equipo: VistaDeEquipo; tareas: { id: string; titulo: string }[] }) => (
  <section className="grid grid-cols-[minmax(0,1fr)] gap-2 border-t border-separator pt-4 text-sm">
    <h3 className="font-semibold">{tr('Cuartos')}</h3>
    {equipo.error && <p className="text-pretty text-danger-soft-foreground [overflow-wrap:anywhere]">{mostrar(equipo.error)}</p>}
    <ul className="grid gap-1.5">
      {equipo.cuartos.map(({ id, responde, tiene, tarea }) => {
        const titulo = tareas.find((t) => t.id === tarea)?.titulo;
        return (
          <li key={id} className="flex flex-wrap items-baseline justify-between gap-x-4">
            <span>
              {id === 'pasillo' ? tr('Pasillo') : id}
              {responde && <span className="text-muted"> · {tr('responde {0}', responde)}</span>}
            </span>
            <span className={`min-w-0 break-words ${tiene ? 'font-medium' : 'text-muted'}`}>{tiene ? (titulo ? `${tiene}: ${titulo}` : tiene) : tr('Libre')}</span>
          </li>
        );
      })}
    </ul>
    {equipo.cuartos.length === 1 && <p className="text-pretty text-muted">{tr('Sin cuartos en docs/auto-code/equipo.json, el equipo avanza una tarea por vez.')}</p>}
  </section>
);

const Confirmar = ({ dialogo, cerrar }: { dialogo: Dialogo; cerrar: () => void }) => {
  const abierto = dialogo?.que === 'quitar' || dialogo?.que === 'habilitar' ? dialogo : null;
  // Mientras se cierra sigue diciendo lo mismo.
  const [ultimo, setUltimo] = useState(abierto);
  if (abierto && abierto !== ultimo) setUltimo(abierto);
  const quitar = ultimo?.que === 'quitar';
  return (
    <AlertDialog.Backdrop isOpen={abierto !== null} onOpenChange={(si) => !si && cerrar()}>
      <AlertDialog.Container>
        <AlertDialog.Dialog className="sm:max-w-md">
          <AlertDialog.Header>
            <AlertDialog.Icon status={quitar ? 'danger' : 'accent'}>{quitar ? <CircleAlert className="size-5" /> : <Rocket className="size-5" />}</AlertDialog.Icon>
            <AlertDialog.Heading className="break-words">
              {tr(quitar ? '¿Quitar {0} de la fábrica?' : '¿Habilitar producción en {0}?', ultimo?.p.nombre ?? '')}
            </AlertDialog.Heading>
          </AlertDialog.Header>
          <AlertDialog.Body>
            {tr(quitar
              ? 'Se pierde su configuración, incluido el permiso de producción. El repositorio y las notas de Obsidian no se tocan.'
              : 'Primero hace una copia de producción, la restaura aparte y la comprueba. Si sale bien, desde ahí publica sin preguntarte.')}
          </AlertDialog.Body>
          <AlertDialog.Footer>
            <Button slot="close" variant="tertiary">
              {tr('Cancelar')}
            </Button>
            <Button
              slot="close"
              variant={quitar ? 'danger' : 'primary'}
              onPress={() => {
                if (!ultimo) return;
                if (quitar) void accion('DELETE', `proyectos/${ultimo.p.id}`);
                else void accion('POST', `proyectos/${ultimo.p.id}/produccion`, { permitida: true });
              }}
            >
              {tr(quitar ? 'Quitar proyecto' : 'Probar la copia y habilitar')}
            </Button>
          </AlertDialog.Footer>
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  );
};

const AL_INTEGRAR = [
  { id: 'produccion', texto: 'Se publica en producción' },
  { id: 'nada', texto: 'No llega a producción' },
] as const;
const alIntegrarOpciones = () => AL_INTEGRAR.map(({ id, texto }) => ({ id, texto: tr(texto) }));
type AlIntegrar = (typeof AL_INTEGRAR)[number]['id'];

const Ajustes = ({ p, cerrar }: { p: Registrado; cerrar: () => void }) => {
  const [verificacion, setVerificacion] = useState(p.verificacion);
  const [alIntegrar, setAlIntegrar] = useState<AlIntegrar>(p.despliegue.alIntegrar ? 'produccion' : 'nada');
  const [desarrollo, setDesarrollo] = useState(p.versiones.desarrollo.direccion);
  const [produccion, setProduccion] = useState(p.versiones.produccion.direccion);
  const { enviar, esperando } = useAccion();
  const cambia = (alIntegrar === 'produccion') !== p.despliegue.alIntegrar;
  return (
    <>
      <Modal.Header>
        <Modal.Heading className="text-xl font-semibold break-words">{tr('Ajustes de {0}', p.nombre)}</Modal.Heading>
      </Modal.Header>
      <Modal.Body>
        <form
          className="grid gap-4"
          id="ajustes"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await enviar('PATCH', `proyectos/${p.id}`, { verificacion, alIntegrar: alIntegrar === 'produccion', desarrollo, produccion })) cerrar();
          }}
        >
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
            <dt className="text-muted">{tr('Carpeta')}</dt>
            <dd className="font-mono text-[13px] break-all">{p.carpeta}</dd>
            {p.grupo && (
              <>
                <dt className="text-muted">{tr('Comparte turno')}</dt>
                <dd>{p.grupo}</dd>
              </>
            )}
            <dt className="text-muted">{tr('Despliegue')}</dt>
            <dd className="break-words">{p.despliegue.documento || tr('Sin documento')}</dd>
          </dl>
          <TextField isRequired value={verificacion} variant="secondary" onChange={setVerificacion}>
            <Label>{tr('Comando de verificación')}</Label>
            <Input autoComplete="off" className="font-mono text-sm" spellCheck={false} />
          </TextField>
          <Elegir etiqueta={tr('Al integrar')} opciones={alIntegrarOpciones()} valor={alIntegrar} alElegir={setAlIntegrar} />
          {cambia && p.despliegue.produccion === 'permitida' && <p className="text-sm text-muted">{tr('Producción vuelve a quedar bloqueada hasta probar otra copia.')}</p>}
          <fieldset className="grid gap-3 border-t border-separator pt-4">
            <legend className="float-left font-medium">{tr('Qué hay publicado')}</legend>
            <p className="clear-both text-sm text-muted">{tr('Si una dirección del proyecto responde con su commit, la fábrica sabe qué tareas ya se subieron. Solo la lee.')}</p>
            <Direccion error={p.versiones.desarrollo.error} etiqueta={tr('Dirección en desarrollo')} valor={desarrollo} alEscribir={setDesarrollo} />
            <Direccion error={p.versiones.produccion.error} etiqueta={tr('Dirección en producción')} valor={produccion} alEscribir={setProduccion} />
          </fieldset>
        </form>
      </Modal.Body>
      <Modal.Footer>
        <Button form="ajustes" isPending={esperando} type="submit">
          {tr('Guardar')}
        </Button>
      </Modal.Footer>
    </>
  );
};

const Direccion = ({ etiqueta, valor, error, alEscribir }: { etiqueta: string; valor: string; error: string; alEscribir: (valor: string) => void }) => (
  <TextField type="url" value={valor} variant="secondary" onChange={alEscribir}>
    <Label>{etiqueta}</Label>
    <Input autoComplete="off" placeholder="https://mi-app.com/health" spellCheck={false} />
    {error && <Description className="text-danger-soft-foreground">{tr('La última vez: {0}', mostrar(error))}</Description>}
  </TextField>
);

const VACIO = { nombre: '', carpeta: '', rama: '', verificacion: '', grupo: '', documento: '', persona: '' };

const Registrar = ({ cerrar }: { cerrar: () => void }) => {
  const [campos, setCampos] = useState(VACIO);
  const [alIntegrar, setAlIntegrar] = useState<AlIntegrar>('produccion');
  const { boveda } = useMundo();
  const [fuente, setFuente] = useState<Registrado['fuente']>(boveda ? 'obsidian' : 'repositorio');
  const deEquipo = fuente === 'repositorio';
  const { enviar, esperando } = useAccion();
  const campo = (nombre: keyof typeof VACIO, etiqueta: Fijo, ayuda: Fijo, obligatorio = false) => (
    <TextField isRequired={obligatorio} value={campos[nombre]} variant="secondary" onChange={(valor) => setCampos({ ...campos, [nombre]: valor })}>
      <Label>{tr(etiqueta)}</Label>
      <Input autoComplete="off" spellCheck={false} />
      <Description>{tr(ayuda)}</Description>
    </TextField>
  );
  return (
    <>
      <Modal.Header>
        <Modal.Heading className="text-xl font-semibold">{tr('Registrar un proyecto')}</Modal.Heading>
      </Modal.Header>
      <Modal.Body>
        <form
          className="grid gap-4"
          id="registrar"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await enviar('POST', 'proyectos', { ...campos, fuente, alIntegrar: alIntegrar === 'produccion' })) cerrar();
          }}
        >
          <div>
            <Elegir
              deshabilitado={!boveda}
              etiqueta={tr('Dónde están sus tareas')}
              opciones={[
                { id: 'obsidian', texto: tr('En mi Obsidian, solo para mí') },
                { id: 'repositorio', texto: tr('En su repositorio, para un equipo') },
              ]}
              valor={fuente}
              alElegir={setFuente}
            />
            {deEquipo && (
              <p className="mt-1.5 text-sm text-pretty text-muted">
                {tr('Cada persona lo registra en su propia fábrica y ven las mismas tareas. Si falta docs/auto-code/equipo.json, se crea contigo como administrador en la rama de destino.')}
              </p>
            )}
          </div>
          {deEquipo && campo('persona', 'Tu usuario de GitHub', 'Si lo dejas vacío, usa el de tu cuenta de gh')}
          {campo('carpeta', 'Carpeta', 'Ruta completa, por ejemplo ~/Development/mi-app', true)}
          {campo('rama', 'Rama de destino', 'Donde se integra el trabajo, por ejemplo develop', true)}
          <div>
            <Elegir etiqueta={tr('Qué pasa al integrar en esa rama')} opciones={alIntegrarOpciones()} valor={alIntegrar} alElegir={setAlIntegrar} />
            <p className="mt-1.5 text-sm text-muted">{tr('Si se publica en producción, la fábrica revisa el cambio pero no lo integra hasta comprobar una copia de seguridad.')}</p>
          </div>
          {campo('verificacion', 'Comando de verificación', 'Si lo dejas vacío, busca scripts/verify.sh o los scripts verify y test')}
          {campo('nombre', 'Nombre', 'Si lo dejas vacío, usa el de la carpeta')}
          {!deEquipo && campo('grupo', 'Comparte turno con', 'Escribe la misma palabra en los proyectos que no deben avanzar a la vez')}
          {campo('documento', 'Documento de despliegue', 'Ruta dentro del repositorio, si ya existe')}
        </form>
      </Modal.Body>
      <Modal.Footer>
        <Button form="registrar" isPending={esperando} type="submit">
          {tr(esperando ? 'Comprobando' : 'Registrar')}
        </Button>
      </Modal.Footer>
    </>
  );
};
