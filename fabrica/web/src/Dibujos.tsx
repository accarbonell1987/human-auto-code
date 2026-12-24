/** Dibujos animados. Se mueven solo mientras hay trabajo: si algo está quieto, es que nadie trabaja ahí. */

export type Escena = 'lee' | 'escribe' | 'prueba' | 'verifica' | 'revisa' | 'ataca';
const POR_PASO: Record<string, Escena> = {
  Contexto: 'lee', Construir: 'escribe', Probar: 'prueba', Verificación: 'verifica', 'Revisor de código': 'revisa', Evaluador: 'prueba', 'Casos de abuso': 'ataca', Integrar: 'verifica',
};

const linea = { fill: 'none', stroke: 'currentColor', strokeWidth: 3, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const Renglones = ({ anchos, x = 26, y = 32, clase = '' }: { anchos: number[]; x?: number; y?: number; clase?: string }) =>
  anchos.map((w, i) => <path key={i} {...linea} className={clase} d={`M${x + (i % 3 === 1 ? 6 : 0)} ${y + i * 9}h${w}`} pathLength={1} style={{ animationDelay: `${i * 0.45}s` }} />);
const Ventana = () => (
  <>
    <rect {...linea} height="56" opacity="0.45" rx="8" width="68" x="14" y="20" />
    <path {...linea} d="M14 34h68" opacity="0.45" />
  </>
);

const DIBUJO: Record<Escena, React.ReactNode> = {
  lee: (
    <>
      <rect {...linea} height="64" opacity="0.45" rx="8" width="52" x="22" y="16" />
      <g opacity="0.55"><Renglones anchos={[32, 24, 30, 20, 28]} x={32} y={30} /></g>
      <rect className="d-barrido" fill="currentColor" height="11" opacity="0.28" rx="3" width="60" x="18" y="24" />
    </>
  ),
  escribe: (
    <>
      <Ventana />
      <Renglones anchos={[30, 34, 20, 40]} clase="d-escribe" x={24} y={43} />
    </>
  ),
  prueba: (
    <>
      <Ventana />
      <rect fill="currentColor" height="13" opacity="0.35" rx="6.5" width="30" x="44" y="54" />
      <circle className="d-onda" cx="59" cy="60" fill="none" r="11" stroke="currentColor" strokeWidth="2.5" />
      <path className="d-cursor" d="M58 58l5 17 4-7 7-3z" fill="currentColor" stroke="var(--surface)" strokeWidth="2" />
    </>
  ),
  verifica: [26, 48, 70].map((y, i) => (
    <g key={y}>
      <circle {...linea} cx="28" cy={y} opacity="0.35" r="8" />
      <path {...linea} className="d-tilde" d={`M24 ${y}l3 3 6-6`} pathLength={1} style={{ animationDelay: `${i * 0.7}s` }} />
      <path {...linea} d={`M46 ${y}h${[32, 24, 30][i]}`} opacity="0.45" />
    </g>
  )),
  revisa: (
    <>
      <g opacity="0.45"><Renglones anchos={[44, 30, 38, 24, 42]} x={20} y={28} /></g>
      <g className="d-lupa"><circle cx="40" cy="38" fill="var(--surface)" fillOpacity="0.7" r="13" stroke="currentColor" strokeWidth="3" /><path {...linea} d="M50 48l9 9" strokeWidth="4" /></g>
    </>
  ),
  ataca: (
    <>
      <path {...linea} d="M48 18l24 8v18c0 16-10 27-24 34-14-7-24-18-24-34V26z" fill="currentColor" fillOpacity="0.14" />
      <path {...linea} d="M38 47l7 7 14-14" />
      {[[8, 30], [88, 40], [10, 66]].map(([x, y], i) => <circle key={i} className="d-golpe" cx={x} cy={y} fill="currentColor" r="3.5" style={{ '--dx': `${(48 - x!) * 0.32}px`, '--dy': `${(48 - y!) * 0.32}px`, animationDelay: `${i * 0.6}s` } as React.CSSProperties} />)}
    </>
  ),
};

export const Trabajo = ({ paso, quieta, control }: { paso: string; quieta: boolean; control: boolean }) => (
  <span className={`dibujo block size-20 shrink-0 rounded-2xl ${quieta ? 'quieto bg-default text-muted' : control ? 'bg-warning-soft text-warning-soft-foreground' : 'bg-accent-soft text-accent-soft-foreground'}`}>
    <svg key={paso} aria-hidden="true" className="size-full" viewBox="0 0 96 96">{DIBUJO[POR_PASO[paso] ?? 'escribe']}</svg>
  </span>
);

const rueda = (dientes: number, r: number) => {
  const punto = (a: number, d: number) => `${(Math.cos(a) * d).toFixed(2)} ${(Math.sin(a) * d).toFixed(2)}`;
  const paso = (Math.PI * 2) / dientes;
  return `M${Array.from({ length: dientes }, (_, i) => [[-0.27, r - 2], [-0.16, r + 2], [0.16, r + 2], [0.27, r - 2]].map(([a, d]) => punto((i + a!) * paso, d!)).join('L')).join('L')}Z`;
};

/** Las cuatro estaciones de la línea. */
export const Estacion = ({ cual, viva }: { cual: 'cola' | 'taller' | 'control' | 'salida'; viva: boolean }) => (
  <svg aria-hidden="true" className={`dibujo size-12 shrink-0 ${viva ? '' : 'quieto'}`} viewBox="0 0 48 48">
    {cual === 'cola' && [[7, 27], [25, 27], [16, 9]].map(([x, y]) => <g key={`${x}${y}`}><rect {...linea} fill="currentColor" fillOpacity="0.12" height="15" rx="3" strokeWidth="2.5" width="15" x={x} y={y} /><path {...linea} d={`M${x! + 5} ${y! + 5}h5`} strokeWidth="2.5" /></g>)}
    {cual === 'taller' && (
      <>
        <g transform="translate(19 28)"><g className="d-gira"><path {...linea} d={rueda(9, 13)} fill="currentColor" fillOpacity="0.12" strokeWidth="2.5" /><circle {...linea} r="4.5" strokeWidth="2.5" /></g></g>
        <g transform="translate(36.5 12.5)"><g className="d-gira-al-reves"><path {...linea} d={rueda(6, 7.5)} fill="currentColor" fillOpacity="0.12" strokeWidth="2.5" /><circle fill="currentColor" r="2" /></g></g>
      </>
    )}
    {cual === 'control' && (
      <>
        <path {...linea} d="M6 15V9a3 3 0 0 1 3-3h6M33 6h6a3 3 0 0 1 3 3v6M42 33v6a3 3 0 0 1-3 3h-6M15 42H9a3 3 0 0 1-3-3v-6" strokeWidth="2.5" />
        <rect {...linea} fill="currentColor" fillOpacity="0.12" height="18" rx="3" strokeWidth="2.5" width="18" x="15" y="15" />
        <path {...linea} className="d-escaner" d="M10 24h28" strokeWidth="2.5" />
      </>
    )}
    {cual === 'salida' && (
      <>
        <circle {...linea} cx="24" cy="24" fill="currentColor" fillOpacity="0.12" r="17" strokeWidth="2.5" />
        <path {...linea} d="M16 24.5l5.5 5.5L32 19" strokeWidth="3" />
      </>
    )}
  </svg>
);

/** El tramo entre dos estaciones. Cuando una tarea pasa de verdad, cruza una caja. */
export const Cinta = ({ viva, cruces }: { viva: boolean; cruces: number }) => (
  <span aria-hidden="true" className={`cinta relative h-3 min-w-3 flex-1 ${viva ? '' : 'quieto'}`}>
    <svg className="absolute inset-0 size-full overflow-visible"><line className="d-corre" stroke="currentColor" strokeDasharray="5 7" strokeLinecap="round" strokeWidth="2.5" x1="0" x2="100%" y1="50%" y2="50%" /></svg>
    {cruces > 0 && <span key={cruces} className="caja"><span /></span>}
  </span>
);

/** Se dibuja una sola vez, cuando ya no queda nada por decidir. */
export const TodoListo = () => (
  <svg aria-hidden="true" className="mx-auto size-20 text-success" viewBox="0 0 96 96">
    <circle {...linea} className="d-una-vez" cx="48" cy="48" pathLength={1} r="34" strokeWidth="5" />
    <path {...linea} className="d-una-vez" d="M33 49l11 11 20-22" pathLength={1} strokeWidth="6" style={{ animationDelay: '0.25s' }} />
  </svg>
);

/** Tilde que se dibuja al completar un paso. */
export const Tilde = () => <svg aria-hidden="true" className="size-4 text-success" viewBox="0 0 16 16"><path {...linea} className="d-una-vez" d="M3 8.5l3.2 3.2L13 5" pathLength={1} strokeWidth="2" /></svg>;
