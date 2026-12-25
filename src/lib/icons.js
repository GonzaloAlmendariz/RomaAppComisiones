// Registro único de iconos (Lucide). Las pantallas importan el concepto, nunca el glifo.
import {
  ArrowDown, ArrowLeft, ArrowRight, BookOpen, ChevronDown, CircleHelp, Ban, CircleCheck, History, Hourglass, House, Settings, UserRoundPen, CalendarDays, CalendarRange, Coins, Check, ChevronLeft, ChevronRight, CircleAlert, ClipboardCheck, Download,
  CloudOff, Copy, MessageSquareWarning, KeyRound, Laptop, LogOut, Database, FileSpreadsheet, FileText, LayoutDashboard, LoaderCircle, Maximize2, MessageCircleQuestionMark, Plus, Package, TrendingUp, Wallet, Target, Info, NotebookPen, Pencil, Search, Tag, SlidersHorizontal, Store, Undo2, Upload, UserRound, X,
} from 'lucide-react';

export const IconGuia = BookOpen;
export const IconResumen = LayoutDashboard;
export const IconRevisar = ClipboardCheck;
export const IconVendedor = UserRound;
export const IconLocal = Store;
export const IconCargar = Upload;
export const IconExportar = Download;
export const IconHistorial = History;
export const IconProducto = Package;
export const IconRegla = SlidersHorizontal;
export const IconPeriodo = CalendarRange;
export const IconCorregir = Pencil;
export const IconBorrador = NotebookPen;
export const IconExcluir = Ban;
export const IconMarcarRevisada = Check;
export const IconDeshacer = Undo2;
export const IconCerrar = X;
export const IconAmpliar = Maximize2;
export const IconVolver = ArrowLeft;
export const IconAnterior = ChevronLeft;
export const IconSiguiente = ChevronRight;
export const IconBuscar = Search;
export const IconObservacion = CircleAlert;
export const IconInicio = House;
export const IconPerfil = UserRoundPen;
export const IconIr = ArrowRight;
export const IconPasa = ArrowDown;
export const IconAlDia = CircleCheck;
export const IconPlazo = Hourglass;
export const IconAjustes = Settings;
export const IconPago = Wallet;
export const IconVentas = TrendingUp;
export const IconCuota = Target;
export const IconInfo = Info;
export const IconProblema = MessageSquareWarning;
export const IconExcel = FileSpreadsheet;
export const IconPdf = FileText;

export const IconDatos = Database;
export const IconAgregar = Plus;
export const IconGuardando = LoaderCircle;
export const IconSinGuardar = CloudOff;
export const IconClave = KeyRound;
export const IconLaptop = Laptop;
export const IconSalir = LogOut;

/** Icono de cada módulo según navigation.js. */
export const ICONO_MODULO = {
  inicio: IconInicio,
  perfil: IconPerfil,
  ajustes: IconAjustes,
  resumen: IconResumen,
  revisar: IconRevisar,
  vendedor: IconVendedor,
  local: IconLocal,
  cargar: IconCargar,
  exportar: IconExportar,
  historial: IconHistorial,
  producto: IconProducto,
  regla: IconRegla,
  datos: IconDatos,
  clave: IconClave,
  guia: IconGuia,
};
export const IconConsulta = MessageCircleQuestionMark;
export const IconCopiar = Copy;
export const IconDesplegar = ChevronDown;
export const IconAyuda = CircleHelp;
export const IconFecha = CalendarDays;
export const IconPrecio = Tag;
export const IconComision = Coins;
export const IconDocumento = FileText;
