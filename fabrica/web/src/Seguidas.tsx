import { Button, Kbd, Modal } from '@heroui/react';
import { ArrowRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { GRACIA_MS } from '../../compartido/tipos.ts';
import { useAccion } from './api.ts';
import { TodoListo } from './Dibujos.tsx';
import { mostrar, tr } from './idioma.ts';
import { sinMarcas, useMundo, useReloj, type Tarea } from './mundo.ts';
import { Opciones, primeraOpcion, respuestaDe, Sello } from './piezas.tsx';

/** Todas las decisiones, una detrás de otra. La lista se fija al abrir: lo que llegue después espera a la próxima. */
export const Seguidas = ({ abierta, cerrar }: { abierta: boolean; cerrar: () => void }) => (
  <Modal.Backdrop isOpen={abierta} onOpenChange={(si) => !si && cerrar()}>
    <Modal.Container placement="center" scroll="inside">
      <Modal.Dialog className="sm:max-w-2xl">
        <Modal.CloseTrigger aria-label={tr('Cerrar')} />
        <Pasada cerrar={cerrar} />
      </Modal.Dialog>
    </Modal.Container>
  </Modal.Backdrop>
);

type Dada = { t: Tarea; respuesta: string; cuando: number };

const Pasada = ({ cerrar }: { cerrar: () => void }) => {
  const { de, tareas } = useMundo();
  const [cola] = useState(() => de('Tu decisión').filter((t) => t.pregunta));
  const [va, setVa] = useState(0);
  const [elegida, setElegida] = useState(primeraOpcion(cola[0]?.pregunta));
  const [otra, setOtra] = useState('');
  const [dadas, setDadas] = useState<Dada[]>([]);
  const { enviar, esperando } = useAccion();
  const ahora = useReloj(500);
  const t = cola[va];
  const pregunta = t?.pregunta;
  // La pudo responder en otra ventana, o el agente preguntar otra cosa: lo elegido aquí ya no valdría.
  const vigente = esperando || tareas.find((x) => x.id === t?.id)?.pregunta?.texto === pregunta?.texto;
  const respuesta = pregunta && vigente ? respuestaDe(pregunta, elegida, otra) : '';
  const ultima = dadas.at(-1);
  const seDeshace = ultima !== undefined && ahora - ultima.cuando < GRACIA_MS;

  const pasarA = (i: number) => {
    setElegida(primeraOpcion(cola[i]?.pregunta));
    setOtra('');
    setVa(i);
  };
  const responder = async () => {
    if (!t || !respuesta || esperando) return;
    if (!(await enviar('POST', `tareas/${t.id}/respuesta`, { respuesta }))) return;
    setDadas([...dadas, { t, respuesta, cuando: Date.now() }]);
    pasarA(va + 1);
  };
  /** Un aviso flotante taparía los botones: deshacer va dentro de la ventana. */
  const deshacer = async () => {
    if (!ultima || !(await enviar('DELETE', `tareas/${ultima.t.id}/respuesta`))) return;
    setDadas(dadas.slice(0, -1));
    pasarA(cola.indexOf(ultima.t));
  };

  // Al cambiar de pregunta el foco va a ella: si queda en Cerrar, Enter cierra.
  const grupo = useRef<HTMLDivElement>(null);
  useEffect(() => grupo.current?.focus(), [va]);
  useEffect(() => {
    if (!pregunta) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLTextAreaElement || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Enter' && !e.repeat && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        void responder();
      }
      const n = Number(e.key);
      if (n >= 1 && n <= pregunta.opciones.length) setElegida(String(n - 1));
      if (n === pregunta.opciones.length + 1) {
        // Si no, el número queda escrito en el cuadro que se abre.
        e.preventDefault();
        setElegida('otra');
      }
    };
    addEventListener('keydown', tecla, true);
    return () => removeEventListener('keydown', tecla, true);
  });

  if (!t || !pregunta) {
    const faltan = cola.length - dadas.length;
    return (
      <>
        <Modal.Body className="grid justify-items-center gap-3 py-8 text-center text-foreground">
          <TodoListo />
          <Modal.Heading className="text-xl font-semibold">{tr(faltan === 0 ? 'No queda nada esperándote' : faltan === 1 ? 'Queda una para más tarde' : 'Quedan {0} para más tarde', faltan)}</Modal.Heading>
          <ul className="grid gap-2 text-left">
            {dadas.map((d) => (
              <li key={d.t.id} className="flex items-start gap-2.5">
                <Sello p={d.t.p} />
                <span className="min-w-0">
                  <span className="block font-medium break-words">{mostrar(d.respuesta)}</span>
                  <span className="block text-sm text-muted">{d.t.titulo}</span>
                </span>
              </li>
            ))}
          </ul>
        </Modal.Body>
        <Modal.Footer className="justify-center">
          {seDeshace && (
            <Button isDisabled={esperando} variant="tertiary" onPress={deshacer}>
              {tr('Deshacer la última')}
            </Button>
          )}
          <Button autoFocus onPress={cerrar}>
            {tr('Listo')}
          </Button>
        </Modal.Footer>
      </>
    );
  }
  return (
    <form
      className="contents"
      onSubmit={(e) => {
        e.preventDefault();
        void responder();
      }}
    >
      <Modal.Header>
        <div className="flex flex-wrap items-center gap-2 pr-10 text-sm text-muted">
          <Sello p={t.p} /> {t.p.nombre}
          <span className="ml-auto tabular-nums">
            {tr('{0} de {1}', va + 1, cola.length)}
          </span>
        </div>
      </Modal.Header>
      <Modal.Body className="text-foreground">
        <div key={t.id} ref={grupo} aria-label={mostrar(pregunta.texto)} className="entra grid grid-cols-[minmax(0,1fr)] content-start gap-3 outline-none" role="group" tabIndex={-1}>
          <Modal.Heading className="text-xl leading-snug font-semibold break-words whitespace-pre-line">{sinMarcas(mostrar(pregunta.texto))}</Modal.Heading>
          {pregunta.motivo && <p className="text-pretty break-words text-muted">{pregunta.motivo}</p>}
          {vigente ? (
            <div className="mt-1 grid gap-4">
              <Opciones alElegir={setElegida} alEscribir={setOtra} elegida={elegida} otra={otra} pregunta={pregunta} />
            </div>
          ) : (
            <p className="rounded-lg bg-surface-secondary p-3.5">{tr('Esta pregunta ya se respondió o cambió. Sigue con la próxima.')}</p>
          )}
        </div>
      </Modal.Body>
      <Modal.Footer className="flex-wrap">
        {seDeshace && (
          <Button className="sm:mr-auto" isDisabled={esperando} variant="ghost" onPress={deshacer}>
            {tr('Deshacer la anterior')}
          </Button>
        )}
        <Button variant="tertiary" onPress={() => pasarA(va + 1)}>
          {tr(vigente ? 'Más tarde' : 'Seguir')}
        </Button>
        <Button isDisabled={!respuesta} isPending={esperando} type="submit">
          {tr(va === cola.length - 1 ? 'Responder y terminar' : 'Responder y seguir')} <ArrowRight className="size-4" />
          <Kbd className="hidden sm:inline-flex">
            <Kbd.Abbr keyValue="enter" />
          </Kbd>
        </Button>
      </Modal.Footer>
    </form>
  );
};
