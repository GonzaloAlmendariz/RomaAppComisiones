import { PIEZAS } from './piezasMarca.js';

// Marca de la app: una R armada con cuatro piezas de cerámica cuadrada.
// Las piezas son también las cuatro etapas del periodo. Con «etapa» (1 a 4), las
// terminadas van en blanco, la actual en el color de acento y las que faltan, atenuadas.
export const ETAPAS = Object.freeze(['en-carga', 'en-revision', 'en-visto-bueno', 'cerrado']);

export function Marca({ className = '', animada = false, etapa = 4 }) {
  return (
    <svg className={`marca ${animada ? 'marca--animada' : ''} ${className}`} viewBox="0 0 40 40" aria-hidden="true" focusable="false">
      {PIEZAS.map((d, i) => (
        <path key={d} d={d} style={{ '--i': i }}
          className={`marca__pieza marca__pieza--${i + 1 < etapa ? 'hecha' : i + 1 === etapa ? 'actual' : 'pendiente'}`} />
      ))}
    </svg>
  );
}
