import { useEffect, useState } from 'react';
import { IconAlDia } from '../lib/icons.js';
import { CARGOS, usePerfil } from '../store/PerfilContext.jsx';
import { Boton, Region } from '../ui/ui.jsx';
import { Interruptor, Selector } from '../ui/formulario.jsx';

export default function Perfil() {
  const { perfil, guardar, abrirBienvenida } = usePerfil();
  const [borrador, setBorrador] = useState(perfil);
  const [guardado, setGuardado] = useState(false);
  const cambio = borrador.nombre.trim() !== perfil.nombre || borrador.cargo !== perfil.cargo || borrador.presentacion !== perfil.presentacion;

  useEffect(() => { if (cambio) setGuardado(false); }, [cambio]);

  const enviar = (e) => {
    e.preventDefault();
    guardar(borrador);
    setGuardado(true);
  };

  return (
    <div className="config__documento">
      <div className="perfil">
        <Region titulo="Datos personales">
          <form className="formulario formulario--plano" data-recorrido="form-perfil" onSubmit={enviar}>
            <label className="campo" htmlFor="perfil-nombre">
              <span className="campo__etiqueta">Nombre</span>
              <span className="campo__control">
                <input id="perfil-nombre" value={borrador.nombre} maxLength={60} autoComplete="given-name" placeholder="Por ejemplo, Marta"
                  onChange={(e) => setBorrador((b) => ({ ...b, nombre: e.target.value }))} className="campo__texto" />
              </span>
            </label>
            <label className="campo" htmlFor="perfil-cargo">
              <span className="campo__etiqueta">Cargo</span>
              <Selector id="perfil-cargo" value={borrador.cargo} onChange={(e) => setBorrador((b) => ({ ...b, cargo: e.target.value }))}>
                {Object.entries(CARGOS).map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}
              </Selector>
            </label>
            <Interruptor etiqueta="Mostrar la presentación al abrir la app" detalle="Aparece una vez por sesión. Se omite con cualquier tecla."
              activo={borrador.presentacion} onCambio={(v) => setBorrador((b) => ({ ...b, presentacion: v }))} />
            <div className="formulario__acciones">
              <Boton variante="primario" type="submit" disabled={!cambio} motivo="No hay cambios por guardar">Guardar perfil</Boton>
              {guardado && !cambio && <span className="estado-ok"><IconAlDia className="icono" aria-hidden="true" /> Perfil guardado</span>}
            </div>
          </form>
        </Region>
        <Region titulo="Bienvenida">
          <div className="perfil__bienvenida">
            <p>Muestra otra vez la bienvenida, con el acceso a la guía de uso.</p>
            <Boton onClick={abrirBienvenida}>Ver la bienvenida</Boton>
          </div>
        </Region>
      </div>
    </div>
  );
}
