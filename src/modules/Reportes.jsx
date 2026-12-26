import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import roboto400 from '@fontsource/roboto/files/roboto-latin-400-normal.woff?url';
import roboto500 from '@fontsource/roboto/files/roboto-latin-500-normal.woff?url';
import roboto700 from '@fontsource/roboto/files/roboto-latin-700-normal.woff?url';
import serif400 from '@fontsource/source-serif-4/files/source-serif-4-latin-400-normal.woff?url';
import serif400i from '@fontsource/source-serif-4/files/source-serif-4-latin-400-italic.woff?url';
import serif600 from '@fontsource/source-serif-4/files/source-serif-4-latin-600-normal.woff?url';
import { carpetaDePeriodo, CARPETA_REPORTES } from '../domain/archivos.js';
import { armarReporte, nombreArchivo, VENTAS_POR_PAGINA } from '../domain/reporte.js';
import { nombrePeriodo } from '../domain/periodo.js';
import { descargar } from '../lib/descarga.js';
import { plural } from '../lib/formato.js';
import { IconExcel, IconExportar, IconPdf, IconRevisar } from '../lib/icons.js';
import { leerColores } from '../lib/tokens.js';
import { rutaDe } from '../navigation.js';
import { useCopias, useDatos, usePeriodo } from '../store/DatosContext.jsx';
import { usePerfil } from '../store/PerfilContext.jsx';
import { Banner, CampoSelect, Interruptor } from '../ui/formulario.jsx';
import { Boton, EmptyState, PageHeader } from '../ui/ui.jsx';
import { CierreDelPeriodo } from './CierrePeriodo.jsx';
import { ReglasPorConfirmar } from './comun.jsx';

const FUENTES = { sans: { 400: roboto400, 500: roboto500, 700: roboto700 }, serif: { 400: serif400, '400i': serif400i, 600: serif600 } };

export default function Reportes() {
  const { datos, enLinea } = useDatos();
  const { periodo, calculo } = usePeriodo();
  const { perfil } = usePerfil();
  const { copias, carpeta } = useCopias();
  const navegar = useNavigate();
  const [params, setParams] = useSearchParams();
  const codigo = params.get('vendedor') ?? '';
  const [conDetalle, setConDetalle] = useState(false);
  const [preparando, setPreparando] = useState(null);
  const [resultado, setResultado] = useState(null);

  const elegido = calculo.liquidaciones.find((l) => l.codigoVendedor === codigo) ?? null;
  const porRevisar = elegido ? elegido.porRevisar : calculo.lineas.filter((l) => l.estado === 'por-revisar').length;
  const borrador = porRevisar > 0 && periodo.estado !== 'cerrado';
  const ventasIncluidas = elegido ? elegido.lineas : calculo.lineas.length;
  const hojasDetalle = (elegido ? [elegido] : calculo.liquidaciones).reduce((a, l) => a + Math.ceil(l.lineas / VENTAS_POR_PAGINA), 0);
  const opciones = [['', 'Todos los vendedores'], ...calculo.liquidaciones.map((l) => [l.codigoVendedor, `${l.vendedor.nombre} (código ${l.codigoVendedor})`])];

  const elegir = (valor) => setParams((p) => {
    const n = new URLSearchParams(p);
    if (valor) n.set('vendedor', valor); else n.delete('vendedor');
    return n;
  }, { replace: true });

  const exportar = async (tipo) => {
    setPreparando(tipo);
    setResultado(null);
    // El permiso se pide al inicio: después de preparar el documento el navegador ya no pregunta.
    const enCarpeta = !datos.demo && Boolean(carpeta) && await copias.pedirPermiso().catch(() => false);
    const entregar = async (blob, nombre) => {
      const ruta = [carpetaDePeriodo(periodo), CARPETA_REPORTES];
      const guardado = enCarpeta && await copias.guardarArchivo(ruta, nombre, blob).catch((e) => { console.error(e); return null; });
      if (guardado) { setResultado({ tono: 'exito', texto: `Se guardó "${guardado.nombre}" en ${[carpeta, ...ruta].join(' / ')}.` }); return; }
      descargar(blob, nombre);
      setResultado({ tono: 'exito', texto: `Se descargó el archivo "${nombre}".${carpeta && !datos.demo ? ` No se pudo guardar en la carpeta ${carpeta}.` : ''}` });
    };
    // Deja que el botón muestre «Preparando» antes del trabajo pesado.
    await new Promise((r) => { setTimeout(r, 50); });
    try {
      const reporte = armarReporte({ datos, periodo, calculo, codigos: elegido ? [elegido.codigoVendedor] : null, elaboradoPor: enLinea?.soporte ? '' : perfil.nombre });
      const nombre = nombreArchivo('Liquidación', periodo.id, elegido?.vendedor.nombre, reporte.borrador && 'borrador', reporte.provisional && 'provisional');
      const colores = leerColores();
      if (tipo === 'excel') {
        const { libroExcel } = await import('../reportes/excel.js');
        await entregar(await libroExcel(reporte, colores), `${nombre}.xlsx`);
      } else {
        const { documentoPdf } = await import('../reportes/pdf.jsx');
        await entregar(await documentoPdf({ reporte, colores, fuentes: FUENTES, conDetalle }), `${nombre}.pdf`);
      }
    } catch (error) {
      console.error(error);
      setResultado({ tono: 'peligro', texto: 'No se pudo preparar el documento. Vuelve a intentarlo.' });
    } finally {
      setPreparando(null);
    }
  };

  const encabezado = (
    <PageHeader antetitulo={nombrePeriodo(periodo)} titulo="Reportes" estado={<ReglasPorConfirmar periodo={periodo} />} />
  );
  if (!calculo.liquidaciones.length) {
    return (
      <div className="pagina pagina--documento">
        {encabezado}
        <section className="tarjeta tarjeta--vacia">
          <EmptyState icono={IconExportar} titulo="El periodo no tiene ventas"
            accion={<Boton onClick={() => navegar(rutaDe('carga', { periodo: periodo.id }))}>Ir a Carga de ventas</Boton>} />
        </section>
      </div>
    );
  }

  return (
    <div className="pagina pagina--documento">
      {encabezado}

      {borrador && (
        <Banner accion={<Boton icono={IconRevisar} onClick={() => navegar(rutaDe('revisar', { periodo: periodo.id }))}>Revisar ventas</Boton>}>
          <strong>{porRevisar === 1 ? 'Queda' : 'Quedan'} {plural(porRevisar, 'venta', 'ventas')} con observación por resolver.</strong> El documento saldrá marcado como borrador.
        </Banner>
      )}

      <CierreDelPeriodo periodo={periodo} calculo={calculo} />

      <section className="tarjeta reporte-opciones" aria-label="Contenido del reporte" data-recorrido="reporte-opciones">
        <CampoSelect etiqueta="Vendedores" valor={codigo} onCambio={elegir} opciones={opciones} ancho />
        <Interruptor etiqueta="Incluir el detalle de ventas en el PDF" activo={conDetalle} onCambio={setConDetalle}
          detalle={`${plural(ventasIncluidas, 'venta', 'ventas')}, aproximadamente ${plural(hojasDetalle, 'hoja adicional', 'hojas adicionales')}${hojasDetalle > 40 ? '. Puede tardar unos segundos' : ''}`} />
      </section>

      <div className="reporte-formatos" data-recorrido="reporte-formatos">
        <section className="tarjeta reporte-formato" aria-labelledby="formato-pdf">
          <IconPdf className="reporte-formato__icono" aria-hidden="true" />
          <h2 id="formato-pdf" className="reporte-formato__titulo">PDF para imprimir y firmar</h2>
          <p className="reporte-formato__texto">
            {elegido ? 'Liquidación, cuota y cálculo paso a paso del vendedor, con espacio para su visto bueno.'
              : 'Portada, resumen del periodo y una página por vendedor, con espacio para su visto bueno.'}
          </p>
          <Boton variante="primario" icono={IconPdf} onClick={() => exportar('pdf')} disabled={Boolean(preparando)}
            motivo="Espera a que termine el otro documento">
            {preparando === 'pdf' ? 'Preparando el PDF' : 'Exportar a PDF'}
          </Boton>
        </section>
        <section className="tarjeta reporte-formato" aria-labelledby="formato-excel">
          <IconExcel className="reporte-formato__icono" aria-hidden="true" />
          <h2 id="formato-excel" className="reporte-formato__titulo">Excel con fórmulas</h2>
          <p className="reporte-formato__texto">
            {elegido ? 'Una hoja con las ventas del vendedor, su cálculo y la liquidación al pie. Cada monto calculado lleva su fórmula.'
              : 'Un resumen y una hoja por vendedor, con sus ventas, su cálculo y la liquidación al pie. Cada monto calculado lleva su fórmula.'}
          </p>
          <Boton icono={IconExcel} onClick={() => exportar('excel')} disabled={Boolean(preparando)}
            motivo="Espera a que termine el otro documento">
            {preparando === 'excel' ? 'Preparando el Excel' : 'Exportar a Excel'}
          </Boton>
        </section>
      </div>

      <p className={`reporte-resultado reporte-resultado--${resultado?.tono ?? 'vacio'}`} role="status">{resultado?.texto ?? ''}</p>
    </div>
  );
}
