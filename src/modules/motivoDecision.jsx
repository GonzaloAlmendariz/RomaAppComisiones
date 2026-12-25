// Motivo de una decisión: por qué se revisó, se marcó Provis o se excluyó una venta. Es opcional y se escribe
// antes de decidir, porque al decidir se abre la venta siguiente. También se puede anotar después.

import { useEffect, useMemo, useState } from 'react';
import { ESTADO_LINEA } from '../domain/calculo.js';
import { MOTIVOS_DE_LA_VENTA, MOTIVOS_DEL_CLIENTE } from '../domain/clientes.js';
import { decisionDe } from '../domain/antecedentes.js';
import { fechaHora } from '../lib/formato.js';
import { IconAgregar } from '../lib/icons.js';
import { usePerfil } from '../store/PerfilContext.jsx';
import { useBorrador } from '../store/useBorrador.js';
import { CampoTexto } from '../ui/formulario.jsx';
import { Boton } from '../ui/ui.jsx';

const SUGERIDOS = [...MOTIVOS_DEL_CLIENTE, ...MOTIVOS_DE_LA_VENTA, 'Autorizado por gerencia'];

/**
 * @param onGuardar (detalle | null) => void: guarda el motivo de una venta ya decidida
 * @returns { campo, tomar } tomar(): el motivo escrito, para guardarlo con la decisión, o null
 */
export function useMotivo({ linea, periodo, editable, onGuardar }) {
  const { perfil } = usePerfil();
  const guardado = linea.motivoDecision?.motivo ?? '';
  const borrador = useBorrador({ tipo: 'motivo', periodo: periodo.id, id: linea.id }, { motivo: guardado }, { activo: editable });
  const [abierto, setAbierto] = useState(false);
  useEffect(() => { setAbierto(false); }, [linea.id]);
  const usados = useMemo(() => [...new Set([...SUGERIDOS, ...periodo.lineas.map((l) => l.motivoDecision?.motivo).filter(Boolean)])], [periodo]);

  const escrito = borrador.b.motivo.trim();
  const detalle = () => (escrito ? { motivo: escrito, persona: perfil.nombre, fecha: new Date().toISOString() } : null);
  const tomar = () => { borrador.terminar(); return detalle(); };
  // Una corrección tiene su propio motivo, junto a los montos.
  const conMotivo = linea.estado !== ESTADO_LINEA.CORREGIDA;
  const decidida = linea.estado !== ESTADO_LINEA.POR_REVISAR && Boolean(decisionDe(linea));

  let campo = null;
  if (conMotivo && editable && (abierto || borrador.hayBorrador)) {
    campo = (
      <form className="motivo" data-recorrido="motivo" noValidate onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setAbierto(false); } }}
        onSubmit={(e) => { e.preventDefault(); if (decidida && escrito !== guardado) { onGuardar(tomar()); setAbierto(false); } }}>
        <CampoTexto etiqueta="Motivo (opcional)" valor={borrador.b.motivo} onCambio={(v) => borrador.setB({ motivo: v })} list="motivos-decision" maxLength={120} autoFocus={abierto} />
        <datalist id="motivos-decision">{usados.map((m) => <option key={m} value={m} />)}</datalist>
        {decidida
          ? <Boton type="submit" disabled={escrito === guardado} motivo="El motivo no cambió">Guardar motivo</Boton>
          : <p className="nota">Se guarda con la decisión que elijas.</p>}
      </form>
    );
  } else if (conMotivo && (guardado || (editable && (decidida || linea.estado === ESTADO_LINEA.POR_REVISAR)))) {
    const { persona, fecha: cuando } = linea.motivoDecision ?? {};
    campo = (
      <div className="motivo motivo--cerrado" data-recorrido="motivo">
        {guardado && <p>Motivo: {guardado} <span className="nota">{[persona, cuando && fechaHora(cuando)].filter(Boolean).join(', ')}</span></p>}
        {editable && <Boton variante="fantasma" icono={guardado ? undefined : IconAgregar} onClick={() => setAbierto(true)}>{guardado ? 'Cambiar motivo' : 'Anotar motivo'}</Boton>}
      </div>
    );
  }
  return { campo, tomar };
}
