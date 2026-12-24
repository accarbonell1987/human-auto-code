import Markdown from 'react-markdown';
import saltos from 'remark-breaks';
import gfm from 'remark-gfm';

/** Texto de la nota o de un agente. Sin imágenes: cargarían direcciones que nadie revisó. */
export const Texto = ({ children }: { children: string }) => (
  <div className="texto">
    <Markdown
      disallowedElements={['img']}
      remarkPlugins={[gfm, saltos]}
      components={{
        a: ({ href, children: dentro }) => (
          <a href={href} rel="noreferrer" target="_blank">
            {dentro}
          </a>
        ),
        table: ({ children: filas }) => (
          <div className="overflow-x-auto">
            <table>{filas}</table>
          </div>
        ),
      }}
    >
      {children}
    </Markdown>
  </div>
);
