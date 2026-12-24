import { Button, Spinner, Toast } from '@heroui/react';
import { useEffect, useMemo, useState } from 'react';
import { I18nProvider } from 'react-aria-components';

import type { Instantanea } from '../../compartido/tipos.ts';
import { useFabrica } from './api.ts';
import { ElegirBoveda } from './Boveda.tsx';
import { Cabina } from './Cabina.tsx';
import { Ficha } from './Ficha.tsx';
import { fijarIdioma, tr } from './idioma.ts';
import { Contexto, mirar, VISTAS, type Vista } from './mundo.ts';
import { Nueva } from './Nueva.tsx';
import { Paleta } from './Paleta.tsx';
import { Aviso, CambiarIdioma } from './piezas.tsx';
import { Seguidas } from './Seguidas.tsx';

export const App = () => {
  const { datos, conectado } = useFabrica();
  const [enEquipo, setEnEquipo] = useState(false);
  const idioma = datos?.idioma ?? 'es';
  fijarIdioma(idioma);
  useEffect(() => {
    document.documentElement.lang = idioma;
  }, [idioma]);
  return (
    <I18nProvider key={idioma} locale={idioma}>
      <Toast.Provider placement="bottom end" />
      {!conectado && (
        <div className="px-4 pt-4 md:px-6">
          <Aviso titulo={tr('Sin conexión con la fábrica')}>{tr('Lo que ves puede estar viejo. Comprueba que siga abierta en tu Mac.')}</Aviso>
        </div>
      )}
      {datos ? (
        datos.boveda || datos.proyectos.length > 0 || enEquipo ? (
          <Tablero datos={datos} />
        ) : (
          <Bienvenida
            idioma={datos.idioma}
            soloEquipo={() => {
              location.hash = 'proyectos';
              setEnEquipo(true);
            }}
          />
        )
      ) : (
        conectado && (
          <div className="grid min-h-[60vh] place-items-center">
            <Spinner aria-label={tr('Cargando')} />
          </div>
        )
      )}
    </I18nProvider>
  );
};

const deLaUrl = (): Vista => VISTAS.find(({ id }) => id === location.hash.slice(1))?.id ?? 'entregas';

const Tablero = ({ datos }: { datos: Instantanea }) => {
  const [vista, setVista] = useState<Vista>(deLaUrl);
  const [filtro, setFiltro] = useState('');
  const [abierta, setAbierta] = useState('');
  const [capa, setCapa] = useState<'' | 'nueva' | 'paleta' | 'seguidas'>('');

  useEffect(() => {
    const alCambiar = () => setVista(deLaUrl());
    const tecla = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCapa('paleta');
      }
    };
    addEventListener('hashchange', alCambiar);
    addEventListener('keydown', tecla);
    return () => {
      removeEventListener('hashchange', alCambiar);
      removeEventListener('keydown', tecla);
    };
  }, []);

  const mundo = useMemo(
    () => ({
      ...mirar(datos),
      vista,
      // El proyecto pudo quitarse mientras se filtraba por él.
      filtro: datos.proyectos.some((p) => p.id === filtro) ? filtro : '',
      abrir: setAbierta,
      nueva: () => setCapa('nueva'),
      paleta: () => setCapa('paleta'),
      seguidas: () => setCapa('seguidas'),
      ir: (v: Vista, proyecto = '') => {
        history.replaceState(null, '', `#${v}`);
        setVista(v);
        setFiltro(proyecto);
      },
    }),
    [datos, vista, filtro],
  );
  return (
    <Contexto value={mundo}>
      <Cabina />
      <Ficha cerrar={() => setAbierta('')} id={abierta} />
      <Nueva abierta={capa === 'nueva'} cerrar={() => setCapa('')} />
      <Seguidas abierta={capa === 'seguidas'} cerrar={() => setCapa('')} />
      <Paleta abierta={capa === 'paleta'} cerrar={() => setCapa((c) => (c === 'paleta' ? '' : c))} />
    </Contexto>
  );
};

const Bienvenida = ({ idioma, soloEquipo }: { idioma: Instantanea['idioma']; soloEquipo: () => void }) => (
  <div className="mx-auto grid max-w-lg gap-5 px-4 pt-[12vh]">
    <div className="justify-self-end">
      <CambiarIdioma idioma={idioma} />
    </div>
    <h1 className="text-3xl font-semibold">{tr('¿Dónde guardamos tus tareas?')}</h1>
    <ElegirBoveda />
    <div className="grid gap-3 border-t border-separator pt-5">
      <p className="text-pretty">{tr('Si solo vas a trabajar en proyectos de un equipo, no hace falta: sus tareas viven en el repositorio de cada uno.')}</p>
      <Button className="justify-self-start" variant="secondary" onPress={soloEquipo}>
        {tr('Sumar un proyecto de equipo')}
      </Button>
    </div>
  </div>
);
