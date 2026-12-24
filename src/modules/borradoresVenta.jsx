// Lo que se dejó escrito en una venta y todavía no se guarda, a la vista mientras se revisa.

import { ESTADO_LINEA } from '../domain/calculo.js';
import { fechaHora } from '../lib/formato.js';
import { IconBorrador, IconCorregir } from '../lib/icons.js';
import { useQuitarBorrador } from '../store/useBorrador.js';
import { Boton } from '../ui/ui.jsx';

const NOMBRE = { pregunta: 'Pregunta sin guardar', respuesta: 'Respuesta sin guardar', correccion: 'Corrección sin guardar' };
const CAMPOS = { a: 'Para', precioReal: 'Precio real', comision1: 'Comisión 1', comision2: 'Comisión 2', motivo: 'Motivo' };

/** Lo escrito, en una línea por dato. */
function Escrito({ valor }) {
  const texto = valor.pregunta ?? valor.respuesta;
  return (
    <>
      {texto !== undefined && <p>{texto.trim() || 'Sin texto'}</p>}
      {Object.entries(CAMPOS).filter(([c]) => c in valor).map(([c, nombre]) => <p key={c}>{nombre}: {valor[c].trim() || 'vacío'}</p>)}
    </>
  );
}

/**
 * @param entradas   { pregunta?, respuesta?, correccion? } de esta venta, cada una con { valor, fecha }
 * @param onContinuar tipo => abre el formulario con lo escrito
 */
export function BorradoresDeVenta({ entradas = {}, linea, periodo, onContinuar }) {
  const quitar = useQuitarBorrador();
  // La respuesta se escribe en la propia consulta, salvo que ya se haya cerrado o quitado.
  const enConsulta = linea.consulta && !linea.consulta.cerrada;
  const tipos = Object.keys(NOMBRE).filter((t) => entradas[t] && !(t === 'respuesta' && enConsulta));
  return tipos.map((tipo) => (
    <section key={tipo} className="borrador" aria-label={NOMBRE[tipo]}>
      <h3><IconBorrador className="icono" aria-hidden="true" />{NOMBRE[tipo]}</h3>
      <div className="borrador__texto"><Escrito valor={entradas[tipo].valor} /></div>
      <p className="nota">Borrador del {fechaHora(entradas[tipo].fecha)}</p>
      <div className="borrador__acciones">
        {tipo !== 'respuesta' && (
          <Boton icono={IconCorregir} onClick={() => onContinuar(tipo)} disabled={linea.estado === ESTADO_LINEA.EXCLUIDA} motivo="La venta está excluida">Continuar</Boton>
        )}
        <Boton variante="fantasma" onClick={() => { if (window.confirm('¿Descartar el borrador? Lo escrito se borra.')) quitar({ tipo, periodo: periodo.id, id: linea.id }); }}>Descartar borrador</Boton>
      </div>
    </section>
  ));
}
