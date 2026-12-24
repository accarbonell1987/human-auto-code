import { Button, Description, Input, Label, TextField } from '@heroui/react';
import { useState } from 'react';

import { useAccion } from './api.ts';
import { tr } from './idioma.ts';

/** Para las tareas propias. Los proyectos de equipo no la usan. */
export const ElegirBoveda = () => {
  const [ruta, setRuta] = useState('~/Documents/Fábrica');
  const { enviar, esperando } = useAccion();
  return (
    <form
      className="grid gap-5"
      onSubmit={(evento) => {
        evento.preventDefault();
        void enviar('POST', 'boveda', { ruta });
      }}
    >
      <p className="text-pretty">
        {tr('La fábrica crea ahí una bóveda de Obsidian con una plantilla y un tablero. Cada tarea es una nota tuya. Si la carpeta ya es una bóveda, solo agrega lo que falte.')}
      </p>
      <TextField isRequired value={ruta} variant="secondary" onChange={setRuta}>
        <Label>{tr('Carpeta de la bóveda')}</Label>
        <Input autoComplete="off" spellCheck={false} />
        <Description>{tr('Después ábrela en Obsidian con "Abrir carpeta como bóveda".')}</Description>
      </TextField>
      <Button className="justify-self-start" isPending={esperando} type="submit">
        {tr('Crear bóveda')}
      </Button>
    </form>
  );
};
