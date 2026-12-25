import { useEffect, useState } from 'react';
import { fechaHora } from '../lib/formato.js';
import { IconCopiar } from '../lib/icons.js';
import { Boton, DataTable, Region } from '../ui/ui.jsx';

const texto = (e) => [e.cuando, e.pantalla, `versión ${e.version}`, e.laptop, e.mensaje, ...e.lugares].join('\n');

/** Fallas de la app en cualquier laptop. Solo lo ve el acceso de soporte. */
export function Errores({ enLinea }) {
  const { errores, version } = enLinea;
  const [lista, setLista] = useState(null);
  const [copiado, setCopiado] = useState(false);
  useEffect(() => { errores().then(setLista, () => {}); }, [errores]);
  const copiar = () => navigator.clipboard.writeText(lista.slice(0, 20).map(texto).join('\n\n')).then(() => setCopiado(true), () => {});
  return (
    <Region titulo="Registro de errores" subtitulo={`Sin nombres, montos ni documentos. Esta laptop usa la versión ${version}`}>
      {lista?.length > 0 && <div className="formulario__acciones datos__acciones"><Boton icono={IconCopiar} onClick={copiar}>{copiado ? 'Copiado' : 'Copiar los 20 más recientes'}</Boton></div>}
      <DataTable etiqueta="Registro de errores" filas={(lista ?? []).map((e, i) => ({ ...e, id: i }))} vacio={<p role="status">{lista ? 'Sin errores.' : 'Se muestra con conexión.'}</p>}
        columnas={[
          { id: 'cuando', titulo: 'Fecha', valor: (e) => e.cuando, celda: (e) => fechaHora(e.cuando) },
          { id: 'pantalla', titulo: 'Pantalla', valor: (e) => e.pantalla },
          { id: 'mensaje', titulo: 'Error', valor: (e) => e.mensaje },
          { id: 'version', titulo: 'Versión', valor: (e) => e.version },
          { id: 'laptop', titulo: 'Laptop', valor: (e) => e.laptop },
        ]} />
    </Region>
  );
}
