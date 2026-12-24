import { useState } from 'react';
import { columnasVisibles, FORMATOS, letraDe } from '../domain/formatos.js';
import { descargar } from '../lib/descargar.js';
import { IconExportar, IconInfo } from '../lib/icons.js';
import { leerColores } from '../lib/tokens.js';
import { useDatos, usePeriodo } from '../store/DatosContext.jsx';
import { PanelLateral } from '../ui/formulario.jsx';
import { Boton } from '../ui/ui.jsx';

const enNumero = (v) => (typeof v === 'number' ? v.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2 }) : v);

/** Las primeras filas del archivo como se ven en Excel, con datos inventados. */
function Ejemplo({ columnas }) {
  const filas = columnas[0].ejemplo.map((_, i) => i);
  return (
    <div className="hoja-ejemplo" data-dato-archivo tabIndex={0} role="group" aria-label="Ejemplo del archivo. Se desplaza hacia los lados.">
      <table>
        <thead>
          <tr aria-hidden="true"><th />{columnas.map((c, i) => <th key={c.columna}>{letraDe(i)}</th>)}</tr>
          <tr><th aria-hidden="true">1</th>{columnas.map((c) => <th key={c.columna} scope="col">{c.columna}</th>)}</tr>
        </thead>
        <tbody>
          {filas.map((i) => (
            <tr key={i}><th aria-hidden="true">{i + 2}</th>{columnas.map((c) => <td key={c.columna} className={typeof c.ejemplo[i] === 'number' ? 'fin' : undefined}>{enNumero(c.ejemplo[i])}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Columnas({ titulo, columnas, nota, ...resto }) {
  if (!columnas.length) return null;
  return (
    <section aria-label={titulo} {...resto}>
      <h3 className="titulo-formato">{titulo}</h3>
      {nota && <p className="nota">{nota}</p>}
      <table className="tabla-cambios tabla-formato">
        <thead><tr><th scope="col">Columna</th><th scope="col">Dato y uso</th><th scope="col">Formato</th></tr></thead>
        <tbody>
          {columnas.map((c) => (
            <tr key={c.columna}>
              <td data-dato-archivo><strong>{c.columna}</strong></td>
              <td>{c.dato}<span className="nota">{c.uso}</span></td>
              <td><span className="tabla-formato__formato">{c.formato}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** Descarga la plantilla. La de cuotas ya trae a los vendedores activos con la cuota que tienen registrada. */
export function BotonPlantilla({ id }) {
  const { datos } = useDatos();
  const { periodo } = usePeriodo();
  const [estado, setEstado] = useState('');
  const bajar = async () => {
    setEstado('preparando');
    try {
      const { plantillaExcel } = await import('../reportes/plantillas.js');
      const filas = id !== 'cuotas' ? [] : datos.vendedores.filter((v) => v.estado !== 'retirado').sort((a, b) => a.codigo.localeCompare(b.codigo)).map((v) => {
        const [c1, c2] = periodo.config.cuotas[v.codigo] ?? [];
        return { codigo: v.codigo, vendedor: v.nombre, cuota1: c1 ? c1 / 100 : null, cuota2: c2 ? c2 / 100 : null };
      });
      descargar(await plantillaExcel(id, leerColores(), filas), FORMATOS[id].plantilla);
      setEstado('');
    } catch {
      setEstado('falla');
    }
  };
  return (
    <>
      <Boton icono={IconExportar} onClick={bajar} disabled={estado === 'preparando'} motivo="Preparando la plantilla">Descargar plantilla</Boton>
      {estado === 'falla' && <p className="error" role="alert">No se pudo preparar la plantilla. Vuelve a intentarlo.</p>}
    </>
  );
}

/** Qué columnas lleva un archivo, para qué sirve cada una y cómo se escribe. */
export function FormatoArchivo({ id }) {
  const formato = FORMATOS[id];
  const columnas = columnasVisibles(id);
  return (
    <div className="formulario-panel">
      <p>{formato.origen}</p>
      <Ejemplo columnas={columnas.filter((c) => c.ejemplo)} />
      <Columnas data-recorrido="formato-archivo" titulo="Columnas obligatorias" columnas={columnas.filter((c) => c.obligatoria)}
        nota="Pueden venir en cualquier orden. Las que no figuran aquí se ignoran." />
      <Columnas titulo="Columnas opcionales" columnas={columnas.filter((c) => !c.obligatoria)} />
      <section aria-label="Lectura del archivo">
        <h3 className="titulo-formato">Lectura del archivo</h3>
        <ul className="lista-formato">
          <li>Los encabezados pueden estar debajo de un título, y se leen con o sin tildes, mayúsculas o puntos. También se reconocen nombres equivalentes, como {columnas.filter((c) => c.obligatoria && c.otros?.length).slice(-2).map((c) => `"${c.otros.at(-1)}" en lugar de "${c.columna}"`).join(' o ')}.</li>
          {id === 'ventas' && <li>Sirve un archivo con todos los vendedores, uno por vendedor o un libro con una hoja por vendedor. Se pueden elegir varios a la vez.</li>}
          {id === 'ventas' && <li>Puede tener columnas propias, que no se usan, y columnas ocultas. Si hay ventas en filas u hojas ocultas, se avisa antes de cargarlas.</li>}
          <li>Los montos se leen como 1250.50, 1,250.50 o 1.250,50.</li>
          {id === 'ventas' && <li>Las fechas se leen como 22/09/2026, 22-09-26 o 22 de setiembre de 2026. Siempre va primero el día.</li>}
          <li>Si Excel quitó los ceros de un código, se reconoce por el que ya está registrado.</li>
          {id === 'ventas' && <li>Si un dato no se entiende, se indica la celda y cómo corregirla. Las demás ventas se cargan solo si lo confirmas.</li>}
          {formato.notas?.map((n) => <li key={n}>{n}</li>)}
        </ul>
      </section>
    </div>
  );
}

export function PanelFormato({ id, onCerrar }) {
  const formato = FORMATOS[id];
  return (
    <PanelLateral abierto={Boolean(formato)} onCerrar={onCerrar} ancho="amplio" antetitulo="Formato del archivo" titulo={formato?.nombre}
      pie={formato && <>{formato.plantilla && <BotonPlantilla id={id} />}<Boton variante="primario" onClick={onCerrar}>Cerrar</Boton></>}>
      {formato && <FormatoArchivo id={id} />}
    </PanelLateral>
  );
}

export const BotonFormato = ({ onClick, de }) => <Boton icono={IconInfo} onClick={onClick} aria-label={`Ver formato: ${de}`}>Ver formato</Boton>;
