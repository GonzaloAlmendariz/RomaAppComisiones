import { useEffect, useMemo, useState } from 'react';
import { bytesDeCopia, COMPRIME, resumenDatos } from '../domain/copia.js';
import { leerHistorial } from '../domain/historial.js';
import { hoyIso } from '../domain/periodo.js';
import { descargar } from '../lib/descarga.js';
import { fechaHora, numero } from '../lib/formato.js';
import { useDatos, useEnLinea, useGuardado } from '../store/DatosContext.jsx';
import { PanelLateral } from '../ui/formulario.jsx';
import { Boton } from '../ui/ui.jsx';
import { textoDeError } from './errores.js';

const FILAS = [['periodos', 'Periodos'], ['ventas', 'Ventas'], ['corregidas', 'Ventas corregidas a mano'], ['vendedores', 'Vendedores']];

async function descargarCopia(datos, nombre) {
  const trozos = [];
  for await (const t of bytesDeCopia(datos)) trozos.push(t);
  descargar(new Blob(trozos, { type: COMPRIME ? 'application/gzip' : 'application/json' }), `Copia de comisiones ${hoyIso()} ${nombre}.json${COMPRIME ? '.gz' : ''}`);
}

const VISIBLES = 5;
const claveCambio = (c) => JSON.stringify([c.fecha, c.titulo, c.sobre, c.vendedor]);
/** Cambios registrados que están en «a» y no en «b», del más reciente al más antiguo. */
function soloEn(a, b) {
  const otros = new Set(leerHistorial(b).map(claveCambio));
  return leerHistorial(a).filter((c) => !otros.has(claveCambio(c)));
}

function Cambios({ titulo, cambios }) {
  return (
    <section>
      <h3>{titulo}</h3>
      <ul className="conflicto__cambios">
        {cambios.slice(0, VISIBLES).map((c) => <li key={c.id}><strong>{c.titulo}</strong><span>{[c.sobre?.nombre, fechaHora(c.fecha)].filter(Boolean).join(', ')}</span></li>)}
        {cambios.length > VISIBLES && <li><span>{`${cambios.length - VISIBLES} cambios anteriores`}</span></li>}
        {!cambios.length && <li><span>Sin cambios en el historial</span></li>}
      </ul>
    </section>
  );
}

/** Las dos laptops cambiaron los datos por separado. Se comparan, se elige cuál queda y la otra se descarga como copia. */
export default function Conflicto({ abierto, onCerrar }) {
  const { datos, recargar } = useDatos();
  const { guardado } = useGuardado();
  const { verServidor, usarEnLinea, usarLaptop } = useEnLinea();
  const [enLinea, setEnLinea] = useState(null);
  const [elegida, setElegida] = useState('');
  const [falla, setFalla] = useState('');
  const [enCurso, setEnCurso] = useState(false);
  const aqui = useMemo(() => resumenDatos(datos), [datos]);
  const alla = useMemo(() => enLinea && resumenDatos(enLinea.datos), [enLinea]);

  const diferencias = useMemo(() => enLinea && { aqui: soloEn(datos, enLinea.datos), alla: soloEn(enLinea.datos, datos) }, [datos, enLinea]);

  useEffect(() => {
    if (!abierto) return;
    setEnLinea(null);
    setFalla('');
    verServidor().then(setEnLinea, (e) => setFalla(textoDeError(e)));
  }, [abierto, verServidor]);

  const conservar = async () => {
    setEnCurso(true);
    try {
      if (elegida === 'linea') { await descargarCopia(datos, 'de esta laptop'); await usarEnLinea(); await recargar(); } else { await descargarCopia(enLinea.datos, 'en línea'); await usarLaptop(); }
      onCerrar();
    } catch (e) { setFalla(textoDeError(e)); }
    setEnCurso(false);
  };

  return (
    <PanelLateral abierto={abierto} onCerrar={onCerrar} titulo="Cambios en las dos laptops"
      pie={(
        <>
          <Boton onClick={onCerrar}>Decidir después</Boton>
          <Boton variante="primario" onClick={conservar} disabled={!enLinea || !elegida || enCurso} motivo={enCurso ? 'Guardando' : enLinea ? 'Falta elegir una versión' : 'Falta comparar las versiones'}>Conservar versión</Boton>
        </>
      )}>
      <div className="formulario-panel">
        <p>Se trabajó en las dos laptops sin que una recibiera los cambios de la otra. Queda una sola versión, y la otra se descarga como copia para consultarla.</p>
        {!enLinea && !falla && <p role="status">Comparando las versiones</p>}
        {falla && <p className="error" role="alert">{falla}</p>}
        {alla && (
          <>
            <table className="tabla-cambios">
              <thead><tr><th scope="col">Dato</th><th scope="col" className="fin">Esta laptop</th><th scope="col" className="fin">En línea</th></tr></thead>
              <tbody>
                <tr><td>Último guardado</td><td className="fin">{fechaHora(guardado)}</td><td className="fin">{fechaHora(enLinea.guardado)}</td></tr>
                {FILAS.map(([k, nombre]) => <tr key={k}><td>{nombre}</td><td className="fin">{numero(aqui[k], 0)}</td><td className="fin">{numero(alla[k], 0)}</td></tr>)}
              </tbody>
            </table>
            <Cambios titulo="Cambios que solo están en esta laptop" cambios={diferencias.aqui} />
            <Cambios titulo="Cambios que solo están en línea" cambios={diferencias.alla} />
            <fieldset className="conflicto__opciones">
              <legend className="campo__etiqueta">Versión que se conserva</legend>
              {[['laptop', 'La de esta laptop'], ['linea', 'La que está en línea']].map(([v, t]) => (
                <label key={v}><input type="radio" name="version" value={v} checked={elegida === v} onChange={() => setElegida(v)} /><span>{t}</span></label>
              ))}
            </fieldset>
          </>
        )}
      </div>
    </PanelLateral>
  );
}
