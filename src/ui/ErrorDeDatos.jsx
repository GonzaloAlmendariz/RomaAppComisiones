import { Component, useState } from 'react';
import { abrirCopia, resumenDatos } from '../domain/copia.js';
import { fechaHora, plural } from '../lib/formato.js';
import { IconSinGuardar } from '../lib/icons.js';
import { borradores } from '../store/borradoresEquipo.js';
import { restaurarCopia } from '../store/mutators.js';
import { usePerfil } from '../store/PerfilContext.jsx';
import { ACEPTA_COPIA, ZonaArchivo } from './formulario.jsx';
import { Boton, EmptyState } from './ui.jsx';

const WEB = import.meta.env.MODE === 'web';
const TEXTO = {
  acceso: 'No se pudo leer lo guardado en este equipo. Los datos no se modificaron. Cierra las otras ventanas de la app y vuelve a intentarlo.',
  version: `Los datos se guardaron con una versión más reciente de la app. No se modificaron. ${WEB ? 'Vuelve a cargar la página para abrirlos.' : 'Instala esa versión para abrirlos.'}`,
  danado: 'Lo guardado en este equipo está incompleto o dañado. Vuelve a intentarlo. Si ocurre otra vez, restaura la última copia.',
};

function RestaurarAqui({ onRestaurar }) {
  const [copia, setCopia] = useState(null);
  const [falla, setFalla] = useState(false);
  const { perfil, reponer } = usePerfil();
  const elegir = async (archivo) => { if (archivo) { setFalla(false); setCopia(await abrirCopia(archivo)); } };
  const r = copia?.datos && resumenDatos(copia.datos);
  const restaurar = () => onRestaurar(restaurarCopia(copia, perfil.nombre || copia.perfil?.nombre)()).then(() => {
    borradores.reponer(copia.borradores);
    reponer(copia.perfil);
    window.location.assign('/inicio');
  }, () => setFalla(true));
  return (
    <div className="error-datos__copia">
      <ZonaArchivo accept={ACEPTA_COPIA} lista={Boolean(r)} onArchivo={elegir}
        titulo={r ? `Copia del ${fechaHora(copia.creada)}` : 'Elige o arrastra el archivo de la copia'}
        detalle={r ? `${plural(r.periodos, 'periodo', 'periodos')}, ${plural(r.ventas, 'venta', 'ventas')} y ${plural(r.vendedores, 'vendedor', 'vendedores')}` : 'Su nombre empieza con "Copia de comisiones"'} />
      {copia?.error && <p className="error" role="alert">{copia.error}</p>}
      {falla && <p className="error" role="alert">No se pudo guardar la copia en este equipo. Comprueba que tenga espacio.</p>}
      <Boton onClick={restaurar} disabled={!r} motivo="Falta elegir la copia">Restaurar copia</Boton>
    </div>
  );
}

/** Hay datos guardados y no se pueden usar: se dice, sin mostrar otros en su lugar, y se ofrece la copia. */
export function ErrorDeDatos({ motivo = 'acceso', onRestaurar }) {
  return (
    <main className="error-datos">
      <h1 className="solo-lectores">Comisiones</h1>
      <EmptyState icono={IconSinGuardar} titulo="No se pudieron abrir los datos"
        accion={<Boton variante="primario" onClick={() => window.location.reload()}>Reintentar</Boton>}>
        <p>{TEXTO[motivo]}</p>
      </EmptyState>
      {motivo === 'danado' && onRestaurar && <RestaurarAqui onRestaurar={onRestaurar} />}
    </main>
  );
}

/** Una falla al dibujar no deja la ventana en blanco: muestra «respaldo» en su lugar. */
export class LimiteDeError extends Component {
  state = { falla: false };

  static getDerivedStateFromError() { return { falla: true }; }

  render() { return this.state.falla ? this.props.respaldo : this.props.children; }
}

/** Falló una pantalla y el resto de la app sigue: el menú queda disponible. */
export function ErrorDePantalla({ onReportar }) {
  return (
    <div className="pagina">
      <EmptyState icono={IconSinGuardar} titulo="No se pudo mostrar esta pantalla"
        accion={(
          <div className="error-pantalla__acciones">
            <Boton variante="primario" onClick={() => window.location.reload()}>Volver a cargar</Boton>
            {onReportar && <Boton onClick={onReportar}>Reportar un problema</Boton>}
          </div>
        )}>
        <p>Lo que ya se había guardado se conserva. Las demás secciones del menú siguen disponibles.</p>
      </EmptyState>
    </div>
  );
}
