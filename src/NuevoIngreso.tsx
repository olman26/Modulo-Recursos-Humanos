import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode, FormEvent, KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import {
  User, Briefcase, Wallet, Gift, ClipboardCheck, Check, ChevronLeft, ChevronRight, ChevronDown,
  Save, Hash, Mail, Fingerprint, Calendar, Building2, MapPin, Clock, Home, ShieldCheck, Car,
  CheckCircle2, AlertTriangle, UserPlus, Landmark, Layers, Sparkles, Users, Award, Loader2, X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { PAISES, usePais } from "./PaisContext";
import type { PaisCode } from "./PaisContext";
import Bandera from "./Bandera";

// En tu PC usa el puerto 3002; en Azure usa el mismo sitio
const API = import.meta.env.DEV ? "http://localhost:3002/api" : "/api";
const API_URL = `${API}/nuevo-ingreso`;
const CREADO_POR = "omartinez@loto.hn";

// Lo que se muestra como país y lo que usan las tablas de estructura (áreas, departamentos, posiciones)
const CODIGO_PAIS: Record<PaisCode, string> = { HN: "HN", SV: "SV", NI: "NIC", LV: "LV" };

const DOCUMENTOS: Record<PaisCode, { id: string; fiscal: string; social: string }> = {
  HN: { id: "DNI", fiscal: "RTN", social: "IHSS" },
  SV: { id: "DUI", fiscal: "NIT", social: "ISSS" },
  NI: { id: "Cédula", fiscal: "RUC", social: "INSS" },
  LV: { id: "DNI", fiscal: "RTN", social: "IHSS" },
};

const OFICINAS_HN = [
  "Oficina La Esperanza", "Oficina TGU", "Oficina SPS",
  "Kiosco Mall Multiplaza SPS", "Kiosco Mall Multiplaza TGU", "Kiosco Mega Plaza SPS", "Kiosco Metromall TGU",
  "Kiosco City Mall SPS", "Kiosco City Mall TGU", "Kiosko Multiplaza SPS", "Kiosko City Mall SPS",
  "Lotocentro Choluteca", "Lotocentro Comayagua", "Lotocentro Danlí", "Lotocentro El Progreso",
  "Lotocentro Juticalpa", "Lotocentro La Ceiba", "Lotocentro La Entrada", "Lotocentro Puerto Cortés",
  "Lotocentro Roatán", "Lotocentro Santa Bárbara", "Lotocentro Santa Rosa", "Lotocentro Siguatepeque",
  "Lotocentro Tegucigalpa", "Lotocentro Tela", "Lotocentro Tercera Avenida SPS", "Lotocentro Tocoa",
  "Lotocentro Zonal Belén", "Set Loto TVC",
];
const OFICINAS: Record<PaisCode, string[]> = {
  HN: OFICINAS_HN,
  LV: OFICINAS_HN,
  SV: ["Oficina Central 1", "Oficina Central 2", "Oficina Central 3"],
  NI: [
    "Managua", "Loto Centro Santo Domingo", "Loto Centro Granada", "Loto Centro Masaya",
    "Loto Centro Tipitapa", "Loto Centro Santa Ana", "Loto Centro Huembes", "Loto Centro Ivan Montenegro",
    "Loto Centro Leon", "Loto Centro Bello Horizonte", "Loto Centro Rivas", "Lotocentro Oriental 1",
    "Lotocentro Multicentro Las Americas",
  ],
};

const BANCOS_HN = ["BANCO ATLANTIDA", "BANCO DE OCCIDENTE", "BAN PAIS", "BAC", "DAVIVIENDA", "FICOHSA", "LAFISE", "BANRURAL", "BANTRAB", "BANHCAFE"];
const BANCOS: Record<PaisCode, string[]> = {
  HN: BANCOS_HN,
  LV: BANCOS_HN,
  SV: ["Banco Agrícola", "Banco Cuscatlán", "BAC Credomatic", "Davivienda"],
  NI: ["LAFISE", "BAC", "BAMPRO", "FICOHSA", "AVANZ"],
};

const CATEGORIAS = ["A", "B", "C", "D"];
const JORNADAS_BASE = ["Diurna", "Mixta", "Nocturna"];
const JORNADAS: Record<PaisCode, string[]> = {
  HN: JORNADAS_BASE,
  LV: JORNADAS_BASE,
  SV: JORNADAS_BASE,
  NI: ["Lunes-Viernes", "Lunes-Sábado"],
};
const TIPOS_CONTRATO = ["Contrato indefinido", "Contrato temporal", "Externo", "Pasantía/Práctica profesional"];
const ESTADOS_CIVILES = ["Soltero/a", "Casado/a", "Unión Libre", "Divorciado/a", "Viudo/a"];
const GENEROS = ["Femenino", "Masculino"];
const ORGANIZACIONES_BASE = ["LOTO", "LOVEO", "Intercompany-CBN"];
const ORGANIZACIONES: Record<PaisCode, string[]> = {
  HN: ORGANIZACIONES_BASE,
  LV: ORGANIZACIONES_BASE,
  SV: ["LOTO"],
  NI: ["LOTO", "TENSA"],
};
const VEHICULOS = ["Turismo", "Camioneta", "Pick-up"];
const COMBUSTIBLES = ["KM-Gasolina", "KM-Diesel"];

// 18 departamentos y 298 municipios de Honduras (se usa para Honduras y Loveo)
const HONDURAS: Record<string, string[]> = {
  "Atlántida": ["La Ceiba", "El Porvenir", "Esparta", "Jutiapa", "La Masica", "San Francisco", "Tela", "Arizona"],
  "Colón": ["Trujillo", "Balfate", "Iriona", "Limón", "Sabá", "Santa Fe", "Santa Rosa de Aguán", "Sonaguera", "Tocoa", "Bonito Oriental"],
  "Comayagua": ["Comayagua", "Ajuterique", "El Rosario", "Esquías", "Humuya", "La Libertad", "Lamaní", "La Trinidad", "Lejamaní", "Meámbar", "Minas de Oro", "Ojos de Agua", "San Jerónimo", "San José de Comayagua", "San José del Potrero", "San Luis", "San Sebastián", "Siguatepeque", "Villa de San Antonio", "Las Lajas", "Taulabé"],
  "Copán": ["Santa Rosa de Copán", "Cabañas", "Concepción", "Copán Ruinas", "Corquín", "Cucuyagua", "Dolores", "Dulce Nombre", "El Paraíso", "Florida", "La Jigua", "La Unión", "Nueva Arcadia", "San Agustín", "San Antonio", "San Jerónimo", "San José", "San Juan de Opoa", "San Nicolás", "San Pedro", "Santa Rita", "Trinidad de Copán", "Veracruz"],
  "Cortés": ["San Pedro Sula", "Choloma", "Omoa", "Pimienta", "Potrerillos", "Puerto Cortés", "San Antonio de Cortés", "San Francisco de Yojoa", "San Manuel", "Santa Cruz de Yojoa", "Villanueva", "La Lima"],
  "Choluteca": ["Choluteca", "Apacilagua", "Concepción de María", "Duyure", "El Corpus", "El Triunfo", "Marcovia", "Morolica", "Namasigüe", "Orocuina", "Pespire", "San Antonio de Flores", "San Isidro", "San José", "San Marcos de Colón", "Santa Ana de Yusguare"],
  "El Paraíso": ["Yuscarán", "Alauca", "Danlí", "El Paraíso", "Güinope", "Jacaleapa", "Liure", "Morocelí", "Oropolí", "Potrerillos", "San Antonio de Flores", "San Lucas", "San Matías", "Soledad", "Teupasenti", "Texiguat", "Vado Ancho", "Yauyupe", "Trojes"],
  "Francisco Morazán": ["Distrito Central", "Alubarén", "Cedros", "Curarén", "El Porvenir", "Guaimaca", "La Libertad", "La Venta", "Lepaterique", "Maraita", "Marale", "Nueva Armenia", "Ojojona", "Orica", "Reitoca", "Sabanagrande", "San Antonio de Oriente", "San Buenaventura", "San Ignacio", "San Juan de Flores", "San Miguelito", "Santa Ana", "Santa Lucía", "Talanga", "Tatumbla", "Valle de Ángeles", "Villa de San Francisco", "Vallecillo"],
  "Gracias a Dios": ["Puerto Lempira", "Brus Laguna", "Ahuas", "Juan Francisco Bulnes", "Ramón Villeda Morales", "Wampusirpi"],
  "Intibucá": ["La Esperanza", "Camasca", "Colomoncagua", "Concepción", "Dolores", "Intibucá", "Jesús de Otoro", "Magdalena", "Masaguara", "San Antonio", "San Isidro", "San Juan", "San Marcos de la Sierra", "San Miguel Guancapla", "Santa Lucía", "Yamaranguila", "San Francisco de Opalaca"],
  "Islas de la Bahía": ["Roatán", "Guanaja", "José Santos Guardiola", "Utila"],
  "La Paz": ["La Paz", "Aguanqueterique", "Cabañas", "Cane", "Chinacla", "Guajiquiro", "Lauterique", "Marcala", "Mercedes de Oriente", "Opatoro", "San Antonio del Norte", "San José", "San Juan", "San Pedro de Tutule", "Santa Ana", "Santa Elena", "Santa María", "Santiago de Puringla", "Yarula"],
  "Lempira": ["Gracias", "Belén", "Candelaria", "Cololaca", "Erandique", "Gualcince", "Guarita", "La Campa", "La Iguala", "Las Flores", "La Unión", "La Virtud", "Lepaera", "Mapulaca", "Piraera", "San Andrés", "San Francisco", "San Juan Guarita", "San Manuel Colohete", "San Rafael", "San Sebastián", "Santa Cruz", "Talgua", "Tambla", "Tomalá", "Valladolid", "Virginia", "San Marcos de Caiquín"],
  "Ocotepeque": ["Ocotepeque", "Belén Gualcho", "Concepción", "Dolores Merendón", "Fraternidad", "La Encarnación", "La Labor", "Lucerna", "Mercedes", "San Fernando", "San Francisco del Valle", "San Jorge", "San Marcos", "Santa Fe", "Sensenti", "Sinuapa"],
  "Olancho": ["Juticalpa", "Campamento", "Catacamas", "Concordia", "Dulce Nombre de Culmí", "El Rosario", "Esquipulas del Norte", "Gualaco", "Guarizama", "Guata", "Guayape", "Jano", "La Unión", "Mangulile", "Manto", "Salamá", "San Esteban", "San Francisco de Becerra", "San Francisco de la Paz", "Santa María del Real", "Silca", "Yocón", "Patuca"],
  "Santa Bárbara": ["Santa Bárbara", "Arada", "Atima", "Azacualpa", "Ceguaca", "Concepción del Norte", "Concepción del Sur", "Chinda", "El Níspero", "Gualala", "Ilama", "Las Vegas", "Macuelizo", "Naranjito", "Nuevo Celilac", "Nueva Frontera", "Petoa", "Protección", "Quimistán", "San Francisco de Ojuera", "San José de las Colinas", "San Luis", "San Marcos", "San Nicolás", "San Pedro Zacapa", "San Vicente Centenario", "Santa Rita", "Trinidad"],
  "Valle": ["Nacaome", "Alianza", "Amapala", "Aramecina", "Caridad", "Goascorán", "Langue", "San Francisco de Coray", "San Lorenzo"],
  "Yoro": ["Yoro", "Arenal", "El Negrito", "El Progreso", "Jocón", "Morazán", "Olanchito", "Santa Rita", "Sulaco", "Victoria", "Yorito"],};
const EL_SALVADOR: Record<string, string[]> = {
  "Ahuachapán": ["Ahuachapán", "Apaneca", "Atiquizaya", "Concepción de Ataco", "El Refugio", "Guaymango", "Jujutla", "San Francisco Menéndez", "San Lorenzo", "San Pedro Puxtla", "Tacuba", "Turín"],
  "Cabañas": ["Cinquera", "Dolores", "Guacotecti", "Ilobasco", "Jutiapa", "San Isidro", "Sensuntepeque", "Tejutepeque", "Victoria"],
  "Chalatenango": ["Agua Caliente", "Arcatao", "Azacualpa", "Chalatenango", "Citalá", "Comalapa", "Concepción Quezaltepeque", "Dulce Nombre de María", "El Carrizal", "El Paraíso", "La Laguna", "La Palma", "La Reina", "Las Vueltas", "Nombre de Jesús", "Nueva Concepción", "Nueva Trinidad", "Ojos de Agua", "Potonico", "San Antonio Los Ranchos", "San Antonio de la Cruz", "San Fernando", "San Francisco Lempa", "San Francisco Morazán", "San Ignacio", "San Isidro Labrador", "San José Cancasque", "San José Las Flores", "San Luis del Carmen", "San Miguel de Mercedes", "San Rafael", "Santa Rita", "Tejutla"],
  "Cuscatlán": ["Candelaria", "Cojutepeque", "El Carmen", "El Rosario", "Monte San Juan", "Oratorio de Concepción", "San Bartolomé Perulapía", "San Cristóbal", "San José Guayabal", "San Pedro Perulapán", "San Rafael Cedros", "San Ramón", "Santa Cruz Analquito", "Santa Cruz Michapa", "Suchitoto", "Tenancingo"],
  "La Libertad": ["Antiguo Cuscatlán", "Chiltiupán", "Ciudad Arce", "Colón", "Comasagua", "Huizúcar", "Jayaque", "Jicalapa", "La Libertad", "Nuevo Cuscatlán", "Quezaltepeque", "Sacacoyo", "San José Villanueva", "San Juan Opico", "San Matías", "San Pablo Tacachico", "Santa Tecla", "Talnique", "Tamanique", "Teotepeque", "Tepecoyo", "Zaragoza"],
  "La Paz": ["Cuyultitán", "El Rosario", "Jerusalén", "Mercedes La Ceiba", "Olocuilta", "Paraíso de Osorio", "San Antonio Masahuat", "San Emigdio", "San Francisco Chinameca", "San Juan Nonualco", "San Juan Talpa", "San Juan Tepezontes", "San Luis La Herradura", "San Luis Talpa", "San Miguel Tepezontes", "San Pedro Masahuat", "San Pedro Nonualco", "San Rafael Obrajuelo", "Santa María Ostuma", "Santiago Nonualco", "Tapalhuaca", "Zacatecoluca"],
  "La Unión": ["Anamorós", "Bolívar", "Concepción de Oriente", "Conchagua", "El Carmen", "El Sauce", "Intipucá", "La Unión", "Lilisque", "Meanguera del Golfo", "Nueva Esparta", "Pasaquina", "Polorós", "San Alejo", "San José", "Santa Rosa de Lima", "Yayantique", "Yucuaiquín"],
  "Morazán": ["Arambala", "Cacaopera", "Chilanga", "Corinto", "Delicias de Concepción", "El Divisadero", "El Rosario", "Gualococti", "Guatajiagua", "Joateca", "Jocoaitique", "Jocoro", "Lolotiquillo", "Meanguera", "Osicala", "Perquín", "San Carlos", "San Fernando", "San Francisco Gotera", "San Isidro", "San Simón", "Sensembra", "Sociedad", "Torola", "Yamabal", "Yoloaiquín"],
  "San Miguel": ["Carolina", "Chapeltique", "Chinameca", "Chirilagua", "Ciudad Barrios", "Comacarán", "El Tránsito", "Lolotique", "Moncagua", "Nueva Guadalupe", "Nuevo Edén de San Juan", "Quelepa", "San Antonio del Mosco", "San Gerardo", "San Jorge", "San Luis de la Reina", "San Miguel", "San Rafael Oriente", "Sesori", "Uluazapa"],
  "San Salvador": ["Aguilares", "Apopa", "Ayutuxtepeque", "Ciudad Delgado", "Cuscatancingo", "El Paisnal", "Guazapa", "Ilopango", "Mejicanos", "Nejapa", "Panchimalco", "Rosario de Mora", "San Marcos", "San Martín", "San Salvador", "Santiago Texacuangos", "Santo Tomás", "Soyapango", "Tonacatepeque"],
  "San Vicente": ["Apastepeque", "Guadalupe", "San Cayetano Istepeque", "San Esteban Catarina", "San Ildefonso", "San Lorenzo", "San Sebastián", "San Vicente", "Santa Clara", "Santo Domingo", "Tecoluca", "Tepetitán", "Verapaz"],
  "Santa Ana": ["Candelaria de la Frontera", "Chalchuapa", "Coatepeque", "El Congo", "El Porvenir", "Masahuat", "Metapán", "San Antonio Pajonal", "San Sebastián Salitrillo", "Santa Ana", "Santa Rosa Guachipilín", "Santiago de la Frontera", "Texistepeque"],
  "Sonsonate": ["Acajutla", "Armenia", "Caluco", "Cuisnahuat", "Izalco", "Juayúa", "Nahuizalco", "Nahulingo", "Salcoatitán", "San Antonio del Monte", "San Julián", "Santa Catarina Masahuat", "Santa Isabel Ishuatán", "Santo Domingo de Guzmán", "Sonsonate", "Sonzacate"],
  "Usulután": ["Alegría", "Berlín", "California", "Concepción Batres", "El Triunfo", "Ereguayquín", "Estanzuelas", "Jiquilisco", "Jucuapa", "Jucuarán", "Mercedes Umaña", "Nueva Granada", "Ozatlán", "Puerto El Triunfo", "San Agustín", "San Buenaventura", "San Dionisio", "San Francisco Javier", "Santa Elena", "Santa María", "Santiago de María", "Tecapán", "Usulután"],
};

const NICARAGUA: Record<string, string[]> = {
  "Boaco": ["Boaco", "Camoapa", "San José de los Remates", "San Lorenzo", "Santa Lucía", "Teustepe"],
  "Carazo": ["Diriamba", "Dolores", "El Rosario", "Jinotepe", "La Conquista", "La Paz de Carazo", "San Marcos", "Santa Teresa"],
  "Chinandega": ["Chichigalpa", "Chinandega", "Cinco Pinos", "Corinto", "El Realejo", "El Viejo", "Posoltega", "Puerto Morazán", "San Francisco del Norte", "San Pedro del Norte", "Santo Tomás del Norte", "Somotillo", "Villanueva"],
  "Chontales": ["Acoyapa", "Comalapa", "El Coral", "Juigalpa", "La Libertad", "San Francisco de Cuapa", "San Pedro de Lóvago", "Santo Domingo", "Santo Tomás", "Villa Sandino"],
  "Estelí": ["Condega", "Estelí", "La Trinidad", "Pueblo Nuevo", "San Juan de Limay", "San Nicolás"],
  "Granada": ["Diriomo", "Diriá", "Granada", "Nandaime"],
  "Jinotega": ["El Cuá", "Jinotega", "La Concordia", "San José de Bocay", "San Rafael del Norte", "San Sebastián de Yalí", "Santa María de Pantasma", "Wiwilí de Jinotega"],
  "León": ["Achuapa", "El Jicaral", "El Sauce", "La Paz Centro", "Larreynaga", "León", "Nagarote", "Quezalguaque", "Santa Rosa del Peñón", "Telica"],
  "Madriz": ["Las Sabanas", "Palacagüina", "San José de Cusmapa", "San Juan de Río Coco", "San Lucas", "Somoto", "Telpaneca", "Totogalpa", "Yalagüina"],
  "Managua": ["Ciudad Sandino", "El Crucero", "Managua", "Mateare", "San Francisco Libre", "San Rafael del Sur", "Ticuantepe", "Tipitapa", "Villa El Carmen"],
  "Masaya": ["Catarina", "La Concepción", "Masatepe", "Masaya", "Nandasmo", "Nindirí", "Niquinohomo", "San Juan de Oriente", "Tisma"],
  "Matagalpa": ["Ciudad Darío", "El Tuma - La Dalia", "Esquipulas", "Matagalpa", "Matiguás", "Muy Muy", "Rancho Grande", "Río Blanco", "San Dionisio", "San Isidro", "San Ramón", "Sébaco", "Terrabona"],
  "Nueva Segovia": ["Ciudad Antigua", "Dipilto", "El Jícaro", "Jalapa", "Macuelizo", "Mozonte", "Murra", "Ocotal", "Quilalí", "San Fernando", "Santa María", "Wiwilí de Nueva Segovia"],
  "Región Autónoma Costa Caribe Norte": ["Bonanza", "Mulukukú", "Prinzapolka", "Puerto Cabezas (Bilwi)", "Rosita", "Siuna", "Waslala", "Waspam"],
  "Región Autónoma Costa Caribe Sur": ["Bluefields", "Corn Island", "Desembocadura de Río Grande", "El Ayote", "El Rama", "El Tortuguero", "Kukra Hill", "La Cruz de Río Grande", "Laguna de Perlas", "Muelle de los Bueyes", "Nueva Guinea", "Paiwas"],
  "Rivas": ["Altagracia", "Belén", "Buenos Aires", "Cárdenas", "Moyogalpa", "Potosí", "Rivas", "San Jorge", "San Juan del Sur", "Tola"],
  "Río San Juan": ["El Almendro", "El Castillo", "Morrito", "San Carlos", "San Juan de Nicaragua", "San Miguelito"],
};

// Departamentos y municipios de residencia según el país
const GEOGRAFIA: Record<PaisCode, Record<string, string[]>> = { HN: HONDURAS, LV: HONDURAS, SV: EL_SALVADOR, NI: NICARAGUA };

// Une la lista fija con lo que ya existe en la base, sin repetir
function unir(...listas: (string[] | undefined)[]) {
  const vistos = new Map<string, string>();
  for (const l of listas) for (const v of l ?? []) {
    const k = v.trim().toLowerCase();
    if (k && !vistos.has(k)) vistos.set(k, v.trim());
  }
  return [...vistos.values()];
}

/* ================= Tipos de la API ================= */
type Area = { id_area: number; name: string };
type Departamento = { id_department: number; id_area: number; name: string };
type Posicion = { position_id: number; id_department: number | null; name_position: string; status_position: number | boolean | null };
type Jefe = { id_usuario: number; pais: string; nombre: string; correo: string | null; puesto: string | null; departamento: string | null; a_cargo: number; valor: string };
type DatosIngreso = {
  ultimo: { codigo: string; nombre: string | null; maximo: string } | null;
  sugerido: string | null;
  jefes: Jefe[];
  valores: Partial<Record<"head_office" | "bank" | "category" | "workday", string[]>>;
};

async function pedir<T>(url: string): Promise<T> {
  const r = await fetch(url);
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(d?.mensaje ?? d?.error ?? `Error ${r.status}`);
  return d as T;
}

// Nombres = columnas de [user].usuarios_regional
const VACIO = {
  cod_user: "", name: "", email: "", identification: "", tax_number: "", social_security_number: "",
  date_of_birth: "", marital_status: "", genero: "",
  admission_date: "", contract_date: "", contract_type: "", organization: "", head_office: "",
  id_area: "", area: "", id_department: "", department: "", id_position: "", position: "",
  immediate_boss: "", area_correo: "", category: "", workday: "",
  bank: "", bankaccount: "", department_geographic: "", municipality: "", city: "", neighborhood: "", address: "",
  type_of_vehicle: "", license_number: "", fuel_type: "", insure_date: "",
  overtime_work: false, homeoffice: false, sure: false,
};
type Formulario = typeof VACIO;
type CampoTexto = { [K in keyof Formulario]: Formulario[K] extends string ? K : never }[keyof Formulario];
type CampoSiNo = "overtime_work" | "homeoffice" | "sure";

interface Paso {
  titulo: string;
  icon: LucideIcon;
  obligatorios: CampoTexto[];
}

const PASOS: Paso[] = [
  { titulo: "Colaborador", icon: User, obligatorios: ["cod_user", "name", "email", "identification"] },
  { titulo: "Puesto", icon: Briefcase, obligatorios: ["admission_date", "area", "department", "position", "immediate_boss"] },
  { titulo: "Pago y residencia", icon: Wallet, obligatorios: [] },
  { titulo: "Beneficios", icon: Gift, obligatorios: [] },
  { titulo: "Confirmar", icon: ClipboardCheck, obligatorios: [] },
];

const claseInput =
  "w-full rounded-xl border border-transparent bg-slate-100/80 py-3 pr-4 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 hover:bg-slate-100 focus:border-loto-azul focus:bg-white focus:ring-4 focus:ring-loto-azul/10 disabled:cursor-not-allowed disabled:opacity-60";

function Campo({ id, label, obligatorio, error, icon: Icon, ancho, ayuda, children }: {
  id: string; label: string; obligatorio?: boolean; error?: string; icon?: LucideIcon; ancho?: boolean; ayuda?: ReactNode; children: ReactNode;
}) {
  return (
    <div className={ancho ? "sm:col-span-2" : ""}>
      <label htmlFor={id} className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
        {label} {obligatorio && <span className="text-loto-naranja-oscuro">*</span>}
      </label>
      <div className="relative">
        {Icon && <Icon size={17} className="pointer-events-none absolute left-3.5 top-1/2 z-10 -translate-y-1/2 text-slate-400" />}
        {children}
      </div>
      {error ? (
        <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-red-600">
          <AlertTriangle size={12} /> {error}
        </p>
      ) : ayuda}
    </div>
  );
}

/* ================= Selector de jefe con buscador ================= */
function SelectorJefe({ jefes, valorId, cargando, error, onElegir, onLimpiar }: {
  jefes: Jefe[]; valorId: number | null; cargando: boolean; error?: boolean;
  onElegir: (j: Jefe) => void; onLimpiar: () => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [busca, setBusca] = useState("");
  const [activo, setActivo] = useState(0);
  const caja = useRef<HTMLDivElement>(null);
  const elegido = jefes.find((j) => j.id_usuario === valorId) ?? null;

  const filtrados = useMemo(() => {
    const t = busca.trim().toLowerCase();
    if (!t) return jefes;
    return jefes.filter((j) => [j.nombre, j.correo, j.puesto, j.departamento].some((v) => (v ?? "").toLowerCase().includes(t)));
  }, [jefes, busca]);

  useEffect(() => {
    const fuera = (e: MouseEvent) => { if (caja.current && !caja.current.contains(e.target as Node)) setAbierto(false); };
    document.addEventListener("mousedown", fuera);
    return () => document.removeEventListener("mousedown", fuera);
  }, []);

  function elegir(j: Jefe) { onElegir(j); setAbierto(false); setBusca(""); }

  function teclas(e: KeyboardEvent) {
    if (e.key === "ArrowDown") { e.preventDefault(); setAbierto(true); setActivo((a) => Math.min(a + 1, filtrados.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActivo((a) => Math.max(a - 1, 0)); }
    else if (e.key === "Enter" && abierto && filtrados[activo]) { e.preventDefault(); elegir(filtrados[activo]); }
    else if (e.key === "Escape") setAbierto(false);
  }

  const iniciales = (n: string) => n.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();

  return (
    <div ref={caja} className="relative">
      <Users size={17} className="pointer-events-none absolute left-3.5 top-1/2 z-10 -translate-y-1/2 text-slate-400" />
      <input
        id="immediate_boss"
        role="combobox"
        aria-expanded={abierto}
        aria-controls="lista-jefes"
        aria-autocomplete="list"
        autoComplete="off"
        disabled={cargando}
        value={abierto ? busca : elegido?.nombre ?? ""}
        placeholder={cargando ? "Cargando jefes…" : elegido ? elegido.nombre : "Buscar jefe por nombre, puesto o correo…"}
        onFocus={() => { setAbierto(true); setActivo(0); }}
        onChange={(e) => { setBusca(e.target.value); setAbierto(true); setActivo(0); }}
        onKeyDown={teclas}
        className={`${claseInput} pl-10 pr-16 ${error ? "border-red-400 bg-red-50/50" : ""}`}
      />
      <div className="absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-1">
        {elegido && !abierto && (
          <button type="button" onClick={onLimpiar} aria-label="Quitar jefe" className="rounded-md p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-600">
            <X size={14} />
          </button>
        )}
        {cargando ? <Loader2 size={16} className="animate-spin text-slate-400" /> : <ChevronDown size={16} className="text-slate-400" />}
      </div>

      {abierto && !cargando && (
        <ul id="lista-jefes" role="listbox" className="absolute z-30 mt-2 max-h-72 w-full overflow-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xl shadow-slate-900/10 animate-aparecer">
          {filtrados.length === 0 ? (
            <li className="px-3 py-6 text-center text-sm text-slate-400">
              {jefes.length ? "Nadie coincide con la búsqueda" : "No se encontraron colaboradores con personal a cargo en este país"}
            </li>
          ) : filtrados.map((j, i) => {
            const sel = j.id_usuario === valorId;
            return (
              <li
                key={j.id_usuario} role="option" aria-selected={sel}
                onMouseDown={(e) => { e.preventDefault(); elegir(j); }}
                onMouseEnter={() => setActivo(i)}
                className={`flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 transition ${i === activo ? "bg-loto-azul-claro" : ""}`}
              >
                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl text-xs font-bold ${sel ? "bg-loto-azul text-white" : "bg-gradient-to-br from-loto-naranja to-loto-naranja-oscuro text-white"}`}>
                  {iniciales(j.nombre)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-slate-800">{j.nombre}</span>
                  <span className="block truncate text-xs text-slate-500">{[j.puesto, j.departamento].filter(Boolean).join(" · ") || j.correo || "—"}</span>
                </span>
                <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500" title="Personas a cargo">
                  {j.a_cargo} a cargo
                </span>
                {sel && <Check size={16} className="shrink-0 text-loto-azul" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/* ================= Pantalla ================= */
export default function NuevoIngreso() {
  const { pais } = usePais();
  const [f, setF] = useState<Formulario>(VACIO);
  const [paso, setPaso] = useState(0);
  const [maxPaso, setMaxPaso] = useState(0);
  const [errores, setErrores] = useState<Partial<Record<CampoTexto, string>>>({});
  const [guardando, setGuardando] = useState(false);
  const [errorGuardar, setErrorGuardar] = useState("");
  const [registrado, setRegistrado] = useState<{ id: number; nombre: string } | null>(null);
  const [jefeId, setJefeId] = useState<number | null>(null);
  const doc = DOCUMENTOS[pais];
  const codigoEstructura = CODIGO_PAIS[pais];

  // Catálogos del país seleccionado
  const [areas, setAreas] = useState<Area[]>([]);
  const [departamentos, setDepartamentos] = useState<Departamento[]>([]);
  const [posiciones, setPosiciones] = useState<Posicion[]>([]);
  const [datos, setDatos] = useState<DatosIngreso | null>(null);
  const [cargando, setCargando] = useState(true);
  const [errorCatalogos, setErrorCatalogos] = useState("");

  useEffect(() => {
    let vigente = true;
    setCargando(true);
    setErrorCatalogos("");
    setF(VACIO);
    setJefeId(null);
    setErrores({});
    Promise.all([
      pedir<Area[]>(`${API}/areas?pais=${codigoEstructura}`),
      pedir<Departamento[]>(`${API}/departamentos?pais=${codigoEstructura}`),
      pedir<Posicion[]>(`${API}/posiciones?pais=${codigoEstructura}`).catch(() => [] as Posicion[]),
      pedir<DatosIngreso>(`${API_URL}/datos?pais=${codigoEstructura}`).catch(() => null),
    ])
      .then(([a, d, p, x]) => {
        if (!vigente) return;
        setAreas(a); setDepartamentos(d); setPosiciones(p); setDatos(x);
        if (!x) setErrorCatalogos("No se pudo cargar el último código ni los jefes. Revisa que el servidor esté actualizado.");
      })
      .catch((e) => vigente && setErrorCatalogos(e instanceof Error ? e.message : "No se pudieron cargar las listas."))
      .finally(() => vigente && setCargando(false));
    return () => { vigente = false; };
  }, [codigoEstructura]);

  const idArea = f.id_area ? Number(f.id_area) : null;
  const idDepto = f.id_department ? Number(f.id_department) : null;
  const deptosDelArea = useMemo(() => departamentos.filter((d) => d.id_area === idArea), [departamentos, idArea]);
  const posDelDepto = useMemo(
    () => posiciones.filter((p) => p.id_department === idDepto && (p.status_position === null || Number(p.status_position) === 1)),
    [posiciones, idDepto]
  );
  // SV y NI: solo las listas oficiales. HN y LV: lista oficial + lo que ya existe en la base.
  const soloOficial = pais === "SV" || pais === "NI";
  const oficinas = useMemo(
    () => (soloOficial ? OFICINAS[pais] : unir(OFICINAS[pais], datos?.valores.head_office).sort((a, b) => a.localeCompare(b, "es"))),
    [pais, datos, soloOficial]);
  const bancos = useMemo(() => (soloOficial ? BANCOS[pais] : unir(BANCOS[pais], datos?.valores.bank)), [pais, datos, soloOficial]);
  const jornadas = useMemo(() => (pais === "NI" ? JORNADAS.NI : unir(JORNADAS[pais], datos?.valores.workday)), [pais, datos]);
  const geografia = GEOGRAFIA[pais];
  const municipios = geografia[f.department_geographic] ?? [];

  const set = <K extends keyof Formulario>(k: K, v: Formulario[K]) => {
    setF((p) => ({ ...p, [k]: v }));
    setErrores((e) => ({ ...e, [k]: undefined }));
  };
  const limpiarError = (...ks: CampoTexto[]) => setErrores((e) => { const n = { ...e }; ks.forEach((k) => delete n[k]); return n; });

  function elegirArea(id: string) {
    const a = areas.find((x) => String(x.id_area) === id);
    setF((p) => ({ ...p, id_area: id, area: a?.name ?? "", id_department: "", department: "", id_position: "", position: "" }));
    limpiarError("area");
  }
  function elegirDepto(id: string) {
    const d = departamentos.find((x) => String(x.id_department) === id);
    setF((p) => ({ ...p, id_department: id, department: d?.name ?? "", id_position: "", position: "" }));
    limpiarError("department");
  }
  function elegirPosicion(id: string) {
    const p = posiciones.find((x) => String(x.position_id) === id);
    setF((v) => ({ ...v, id_position: id, position: p?.name_position ?? "" }));
    limpiarError("position");
  }
  function elegirJefe(j: Jefe) {
    setJefeId(j.id_usuario);
    setF((p) => ({ ...p, immediate_boss: j.valor, area_correo: j.correo ?? "" }));
    limpiarError("immediate_boss");
  }
  function quitarJefe() {
    setJefeId(null);
    setF((p) => ({ ...p, immediate_boss: "", area_correo: "" }));
  }

  const pad = (icon?: LucideIcon) => (icon ? "pl-10" : "pl-4");

  const texto = (k: CampoTexto, label: string, o: { tipo?: string; icon?: LucideIcon; obligatorio?: boolean; ancho?: boolean; placeholder?: string; ayuda?: ReactNode } = {}) => (
    <Campo id={k} label={label} obligatorio={o.obligatorio} error={errores[k]} icon={o.icon} ancho={o.ancho} ayuda={o.ayuda}>
      <input
        id={k} type={o.tipo ?? "text"} value={f[k]} placeholder={o.placeholder}
        onChange={(e) => set(k, e.target.value)}
        className={`${claseInput} ${pad(o.icon)} ${errores[k] ? "border-red-400 bg-red-50/50" : ""}`}
      />
    </Campo>
  );

  // Lista desplegable. "valor" y "alCambiar" permiten guardar ids en lugar del texto.
  const lista = (
    k: CampoTexto, label: string, opciones: { valor: string; texto: string }[] | string[],
    o: { icon?: LucideIcon; obligatorio?: boolean; valor?: string; alCambiar?: (v: string) => void; deshabilitado?: boolean; vacio?: string; ayuda?: ReactNode } = {}
  ) => {
    const ops = (opciones as (string | { valor: string; texto: string })[]).map((x) => (typeof x === "string" ? { valor: x, texto: x } : x));
    const valor = o.valor ?? f[k];
    // Si el valor guardado no está en la lista, se agrega para no perderlo
    if (valor && !ops.some((x) => x.valor === valor)) ops.unshift({ valor, texto: String(valor) });
    return (
      <Campo id={k} label={label} obligatorio={o.obligatorio} error={errores[k]} icon={o.icon} ayuda={o.ayuda}>
        <select
          id={k} value={valor} disabled={o.deshabilitado}
          onChange={(e) => (o.alCambiar ? o.alCambiar(e.target.value) : set(k, e.target.value))}
          className={`${claseInput} ${pad(o.icon)} appearance-none pr-10 ${errores[k] ? "border-red-400 bg-red-50/50" : ""}`}
        >
          <option value="">{o.vacio ?? "Seleccionar…"}</option>
          {ops.map((op) => <option key={op.valor} value={op.valor}>{op.texto}</option>)}
        </select>
        <ChevronDown size={16} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
      </Campo>
    );
  };

  const beneficio = (k: CampoSiNo, label: string, Icon: LucideIcon) => (
    <button
      type="button" onClick={() => set(k, !f[k])} aria-pressed={f[k]}
      className={`group flex items-center gap-3 rounded-2xl border-2 p-4 text-left transition-all ${
        f[k] ? "border-loto-azul bg-loto-azul-claro shadow-md shadow-loto-azul/10" : "border-slate-200 bg-white hover:border-slate-300"
      }`}
    >
      <span className={`grid h-11 w-11 place-items-center rounded-xl transition ${f[k] ? "bg-loto-azul text-white" : "bg-slate-100 text-slate-500"}`}>
        <Icon size={20} />
      </span>
      <span className="flex-1 text-sm font-semibold text-slate-700">{label}</span>
      <span className={`grid h-6 w-6 place-items-center rounded-full border-2 transition ${f[k] ? "border-loto-azul bg-loto-azul text-white" : "border-slate-300"}`}>
        {f[k] && <Check size={14} strokeWidth={3} />}
      </span>
    </button>
  );

  function validar(indice: number) {
    const nuevos: Partial<Record<CampoTexto, string>> = {};
    for (const k of PASOS[indice].obligatorios) if (!f[k].trim()) nuevos[k] = "Este campo es obligatorio";
    if (indice === 0) {
      if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) nuevos.email = "Correo no válido";
      if (f.cod_user && !/^\d+$/.test(f.cod_user)) nuevos.cod_user = "Solo números";
    }
    return nuevos;
  }

  function siguiente() {
    const nuevos = validar(paso);
    setErrores(nuevos);
    if (Object.keys(nuevos).length) {
      document.getElementById(Object.keys(nuevos)[0])?.focus();
      return;
    }
    const sig = Math.min(paso + 1, PASOS.length - 1);
    setPaso(sig);
    setMaxPaso((m) => Math.max(m, sig));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (paso < PASOS.length - 1) { siguiente(); return; }

    for (let i = 0; i < PASOS.length; i++) {
      const err = validar(i);
      if (Object.keys(err).length) { setErrores(err); setPaso(i); return; }
    }

    setGuardando(true);
    setErrorGuardar("");
    try {
      const resp = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...f, pais: CODIGO_PAIS[pais], creado_por: CREADO_POR }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data.error ?? data.mensaje ?? `Error ${resp.status}`);
      setRegistrado({ id: data.id_usuario, nombre: f.name });
    } catch (err) {
      setErrorGuardar(err instanceof Error ? err.message : "Error desconocido");
    } finally {
      setGuardando(false);
    }
  }

  function nuevoRegistro() {
    setF(VACIO); setJefeId(null); setPaso(0); setMaxPaso(0); setErrores({}); setErrorGuardar(""); setRegistrado(null);
    // Se vuelve a pedir el último código para que la sugerencia esté al día
    pedir<DatosIngreso>(`${API_URL}/datos?pais=${codigoEstructura}`).then(setDatos).catch(() => {});
  }

  // ===== Pantalla de éxito =====
  if (registrado) {
    return (
      <div className="animate-aparecer mx-auto max-w-lg rounded-3xl border border-slate-200 bg-white p-10 text-center shadow-xl">
        <div className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-emerald-100">
          <CheckCircle2 size={44} className="text-emerald-600" />
        </div>
        <h1 className="mt-6 text-2xl font-bold text-slate-800">¡Colaborador registrado!</h1>
        <p className="mt-2 text-slate-500">
          <span className="font-semibold text-slate-700">{registrado.nombre}</span> quedó guardado en {PAISES[pais].nombre}.
        </p>
        <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-loto-azul-claro px-4 py-1.5 text-sm font-semibold text-loto-azul">
          <Hash size={14} /> ID {registrado.id}
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <Link to="/" className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50">Ir al inicio</Link>
          <button onClick={nuevoRegistro} className="flex items-center gap-2 rounded-xl bg-loto-naranja px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-loto-naranja/30 hover:bg-loto-naranja-oscuro">
            <UserPlus size={16} /> Registrar otro
          </button>
        </div>
      </div>
    );
  }

  const iniciales = f.name.trim() ? f.name.trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase() : "?";
  const progreso = Math.round((paso / (PASOS.length - 1)) * 100);
  const jefe = datos?.jefes.find((j) => j.id_usuario === jefeId) ?? null;

  // Sugerencia de código (debajo del campo)
  const ayudaCodigo = cargando ? (
    <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-400"><Loader2 size={12} className="animate-spin" /> Buscando el último código…</p>
  ) : datos?.ultimo ? (
    <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-gradient-to-r from-loto-azul-claro to-white px-3 py-2 text-xs ring-1 ring-loto-azul/10">
      <Sparkles size={14} className="text-loto-naranja" />
      <span className="text-slate-600">
        Último en {PAISES[pais].nombre}: <strong className="text-slate-800">{datos.ultimo.codigo}</strong>
        {datos.ultimo.nombre && <span className="text-slate-400"> · {datos.ultimo.nombre}</span>}
        {datos.ultimo.maximo !== datos.ultimo.codigo && <> · Mayor: <strong className="text-slate-800">{datos.ultimo.maximo}</strong></>}
      </span>
      {datos.sugerido && f.cod_user !== datos.sugerido && (
        <button type="button" onClick={() => set("cod_user", datos.sugerido!)}
          className="ml-auto rounded-lg bg-loto-azul px-2.5 py-1 font-semibold text-white shadow-sm transition hover:bg-loto-azul-oscuro">
          Usar {datos.sugerido}
        </button>
      )}
    </div>
  ) : (
    <p className="mt-2 text-xs text-slate-400">Aún no hay códigos registrados en {PAISES[pais].nombre}.</p>
  );

  const resumen: [string, [string, string][]][] = [
    ["Colaborador", [["Código", f.cod_user], ["Nombre", f.name], ["Correo", f.email], [doc.id, f.identification], [doc.fiscal, f.tax_number], [doc.social, f.social_security_number], ["Nacimiento", f.date_of_birth], ["Estado civil", f.marital_status], ["Género", f.genero]]],
    ["Puesto", [["Ingreso", f.admission_date], ["Contratación", f.contract_date], ["Contrato", f.contract_type], ["Organización", f.organization], ["Oficina", f.head_office], ["Área", f.area], ["Departamento", f.department], ["Puesto", f.position], ["Jefe", jefe?.nombre ?? f.immediate_boss], ["Correo del jefe", f.area_correo], ["Categoría", f.category], ["Jornada", f.workday]]],
    ["Pago y residencia", [["Banco", f.bank], ["Cuenta", f.bankaccount], ["Depto.", f.department_geographic], ["Municipio", f.municipality], ["Ciudad", f.city], ["Colonia", f.neighborhood], ["Dirección", f.address]]],
    ["Beneficios", [["Horas extra", f.overtime_work ? "Sí" : "No"], ["Home office", f.homeoffice ? "Sí" : "No"], ["Seguro vehículo", f.sure ? "Sí" : "No"], ["Vehículo", f.type_of_vehicle], ["Licencia", f.license_number], ["Combustible", f.fuel_type], ["Venc. seguro", f.insure_date]]],
  ];

  return (
    <form onSubmit={guardar} noValidate className="grid flex-1 gap-6 lg:grid-cols-[320px_1fr]">
      {/* ===== Columna izquierda: tarjeta en vivo + pasos ===== */}
      <aside className="flex flex-col gap-5">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-loto-azul to-loto-azul-oscuro p-6 text-white shadow-xl shadow-loto-azul/25">
          <div className="absolute -right-10 -top-10 h-36 w-36 rounded-full bg-loto-naranja/40 blur-2xl" />
          <div className="relative flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-widest text-blue-200">Nuevo ingreso</span>
            <span className="flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-xs font-semibold">
              <Bandera pais={pais} className="h-3 w-4.5" /> {CODIGO_PAIS[pais]}
            </span>
          </div>
          <div className="relative mt-5 flex items-center gap-4">
            <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-loto-naranja to-loto-naranja-oscuro text-xl font-bold shadow-lg">
              {iniciales}
            </div>
            <div className="min-w-0">
              <p className="truncate text-lg font-bold">{f.name || "Nombre del colaborador"}</p>
              <p className="truncate text-sm text-blue-100">{f.position || "Puesto"}</p>
            </div>
          </div>
          <div className="relative mt-5 grid grid-cols-2 gap-3 border-t border-white/15 pt-4 text-xs">
            <div><p className="text-blue-200">Código</p><p className="mt-0.5 font-semibold">{f.cod_user || "—"}</p></div>
            <div><p className="text-blue-200">Área</p><p className="mt-0.5 truncate font-semibold">{f.area || "—"}</p></div>
            <div><p className="text-blue-200">Departamento</p><p className="mt-0.5 truncate font-semibold">{f.department || "—"}</p></div>
            <div><p className="text-blue-200">Jefe</p><p className="mt-0.5 truncate font-semibold">{jefe?.nombre || "—"}</p></div>
          </div>
        </div>

        <div className="flex-1 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-4 px-2">
            <div className="flex justify-between text-xs font-semibold text-slate-500">
              <span>Progreso</span><span className="text-loto-azul">{progreso}%</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-gradient-to-r from-loto-azul to-loto-naranja transition-all duration-500" style={{ width: `${progreso}%` }} />
            </div>
          </div>
          <ol className="space-y-1">
            {PASOS.map(({ titulo, icon: Icon }, i) => {
              const hecho = i < paso;
              const actual = i === paso;
              const disponible = i <= maxPaso;
              return (
                <li key={titulo}>
                  <button
                    type="button" disabled={!disponible} onClick={() => setPaso(i)} aria-current={actual ? "step" : undefined}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition ${
                      actual ? "bg-loto-azul-claro text-loto-azul" : disponible ? "text-slate-600 hover:bg-slate-50" : "cursor-not-allowed text-slate-400"
                    }`}
                  >
                    <span className={`grid h-8 w-8 place-items-center rounded-lg transition ${
                      hecho ? "bg-emerald-500 text-white" : actual ? "bg-loto-azul text-white shadow-md shadow-loto-azul/30" : "bg-slate-100"
                    }`}>
                      {hecho ? <Check size={16} strokeWidth={3} /> : <Icon size={16} />}
                    </span>
                    {titulo}
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </aside>

      {/* ===== Columna derecha: paso actual ===== */}
      <section key={paso} className="animate-aparecer flex flex-col rounded-3xl border border-slate-200 bg-white shadow-sm">
        <header className="flex items-center gap-4 border-b border-slate-100 px-8 py-6">
          {(() => {
            const Icon = PASOS[paso].icon;
            return (
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-loto-naranja to-loto-naranja-oscuro text-white shadow-lg shadow-loto-naranja/30">
                <Icon size={22} />
              </span>
            );
          })()}
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-loto-naranja-oscuro">Paso {paso + 1} de {PASOS.length}</p>
            <h1 className="text-2xl font-bold text-slate-800">{PASOS[paso].titulo}</h1>
          </div>
        </header>

        {errorCatalogos && (
          <div role="alert" className="mx-8 mt-6 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800">
            <AlertTriangle size={18} className="shrink-0" /> {errorCatalogos}
          </div>
        )}

        <div className="flex-1 px-8 py-7">
          {paso === 0 && (
            <div className="grid gap-5 sm:grid-cols-2">
              {texto("cod_user", "Código de empleado", { icon: Hash, obligatorio: true, placeholder: datos?.sugerido ? `Sugerido: ${datos.sugerido}` : undefined, ayuda: ayudaCodigo })}
              {texto("name", "Nombre completo", { icon: User, obligatorio: true })}
              {texto("email", "Correo electrónico", { tipo: "email", icon: Mail, obligatorio: true, placeholder: "nombre@loto.hn" })}
              {texto("identification", doc.id, { icon: Fingerprint, obligatorio: true })}
              {texto("tax_number", doc.fiscal, { icon: Fingerprint })}
              {texto("social_security_number", doc.social, { icon: Fingerprint })}
              {texto("date_of_birth", "Fecha de nacimiento", { tipo: "date", icon: Calendar })}
              {lista("marital_status", "Estado civil", ESTADOS_CIVILES)}
              {lista("genero", "Género", GENEROS)}
            </div>
          )}

          {paso === 1 && (
            <div className="space-y-7">
              {/* Ubicación en la estructura */}
              <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-50 to-white p-5">
                <p className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-700">
                  <Layers size={16} className="text-loto-naranja" /> Ubicación en la estructura
                  {cargando && <Loader2 size={14} className="animate-spin text-slate-400" />}
                </p>
                <div className="grid gap-5 sm:grid-cols-3">
                  {lista("area", "Área", areas.map((a) => ({ valor: String(a.id_area), texto: a.name })), {
                    icon: Layers, obligatorio: true, valor: f.id_area, alCambiar: elegirArea, deshabilitado: cargando,
                    vacio: cargando ? "Cargando…" : areas.length ? "Seleccionar área…" : "No hay áreas en este país",
                  })}
                  {lista("department", "Departamento", deptosDelArea.map((d) => ({ valor: String(d.id_department), texto: d.name })), {
                    icon: Building2, obligatorio: true, valor: f.id_department, alCambiar: elegirDepto, deshabilitado: !f.id_area,
                    vacio: !f.id_area ? "Primero elige el área" : deptosDelArea.length ? "Seleccionar departamento…" : "Esta área no tiene departamentos",
                  })}
                  {lista("position", "Puesto", posDelDepto.map((p) => ({ valor: String(p.position_id), texto: p.name_position })), {
                    icon: Briefcase, obligatorio: true, valor: f.id_position, alCambiar: elegirPosicion, deshabilitado: !f.id_department,
                    vacio: !f.id_department ? "Primero elige el departamento" : posDelDepto.length ? "Seleccionar puesto…" : "Sin posiciones: agrégalas en Estructura",
                  })}
                </div>
              </div>

              {/* Jefe */}
              <div className="grid gap-5 sm:grid-cols-2">
                <Campo id="immediate_boss" label="Jefe inmediato" obligatorio error={errores.immediate_boss}
                  ayuda={<p className="mt-1.5 text-xs text-slate-400">Solo aparecen colaboradores con personal a cargo.</p>}>
                  <SelectorJefe jefes={datos?.jefes ?? []} valorId={jefeId} cargando={cargando} error={!!errores.immediate_boss} onElegir={elegirJefe} onLimpiar={quitarJefe} />
                </Campo>
                <Campo id="area_correo" label="Correo del jefe" icon={Mail}
                  ayuda={jefe ? <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-emerald-600"><CheckCircle2 size={12} /> Tomado del jefe seleccionado</p> : undefined}>
                  <input id="area_correo" type="email" value={f.area_correo} readOnly={!!jefe}
                    placeholder="Se llena al elegir el jefe"
                    onChange={(e) => set("area_correo", e.target.value)}
                    className={`${claseInput} pl-10 ${jefe ? "bg-emerald-50/60 text-emerald-900" : ""}`} />
                </Campo>
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                {texto("admission_date", "Fecha de ingreso", { tipo: "date", icon: Calendar, obligatorio: true })}
                {texto("contract_date", "Fecha de contratación", { tipo: "date", icon: Calendar })}
                {lista("contract_type", "Tipo de contrato", TIPOS_CONTRATO)}
                {lista("organization", pais === "NI" ? "Grupo" : "Organización", ORGANIZACIONES[pais], { icon: Building2 })}
                {lista("head_office", "Oficina", oficinas, { icon: MapPin })}
                {lista("workday", "Jornada", jornadas, { icon: Clock })}
              </div>

              {/* Categoría */}
              <div>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Categoría</p>
                <div role="radiogroup" aria-label="Categoría" className="grid grid-cols-4 gap-3">
                  {CATEGORIAS.map((c) => {
                    const sel = f.category === c;
                    return (
                      <button key={c} type="button" role="radio" aria-checked={sel} onClick={() => set("category", sel ? "" : c)}
                        className={`flex items-center justify-center gap-2 rounded-2xl border-2 py-3 text-lg font-extrabold transition ${
                          sel ? "border-loto-naranja bg-gradient-to-br from-loto-naranja to-loto-naranja-oscuro text-white shadow-lg shadow-loto-naranja/30" : "border-slate-200 bg-white text-slate-500 hover:border-loto-naranja/50 hover:text-loto-naranja-oscuro"
                        }`}>
                        <Award size={18} /> {c}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {paso === 2 && (
            <div className="grid gap-5 sm:grid-cols-2">
              {lista("bank", "Banco", bancos, { icon: Landmark })}
              {texto("bankaccount", "Cuenta bancaria", { icon: Hash })}
              {lista("department_geographic", "Departamento de residencia", Object.keys(geografia).sort((a, b) => a.localeCompare(b, "es")), {
                icon: MapPin,
                alCambiar: (v) => setF((p) => ({ ...p, department_geographic: v, municipality: "" })),
              })}
              {lista("municipality", "Municipio", municipios, {
                icon: MapPin, deshabilitado: !f.department_geographic,
                vacio: f.department_geographic ? `Seleccionar municipio (${municipios.length})…` : "Primero elige el departamento",
              })}
              {texto("city", "Ciudad")}
              {texto("neighborhood", "Colonia / Barrio")}
              <Campo id="address" label="Dirección" ancho>
                <textarea id="address" rows={3} value={f.address} onChange={(e) => set("address", e.target.value)} className={`${claseInput} pl-4`} />
              </Campo>
            </div>
          )}

          {paso === 3 && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-3">
                {beneficio("overtime_work", "Horas extra", Clock)}
                {beneficio("homeoffice", "Home office", Home)}
                {beneficio("sure", "Seguro de vehículo", ShieldCheck)}
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                {lista("type_of_vehicle", "Tipo de vehículo", VEHICULOS, { icon: Car })}
                {texto("license_number", "N.º de licencia", { icon: Hash })}
                {lista("fuel_type", "Tipo de combustible", COMBUSTIBLES)}
                {f.sure && texto("insure_date", "Vencimiento del seguro", { tipo: "date", icon: Calendar })}
              </div>
            </div>
          )}

          {paso === 4 && (
            <div className="space-y-5">
              {resumen.map(([seccion, filas], i) => (
                <div key={seccion} className="rounded-2xl border border-slate-200 p-5">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="font-bold text-slate-800">{seccion}</h2>
                    <button type="button" onClick={() => setPaso(i)} className="text-sm font-semibold text-loto-azul hover:underline">Editar</button>
                  </div>
                  <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-3">
                    {filas.map(([etiqueta, valor]) => (
                      <div key={etiqueta}>
                        <dt className="text-xs text-slate-500">{etiqueta}</dt>
                        <dd className="truncate text-sm font-semibold text-slate-800">{valor || "—"}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
              {errorGuardar && (
                <div role="alert" className="flex items-start gap-3 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
                  <AlertTriangle size={18} className="shrink-0" /> No se pudo guardar: {errorGuardar}
                </div>
              )}
            </div>
          )}
        </div>

        <footer className="flex items-center justify-between border-t border-slate-100 px-8 py-5">
          <button
            type="button" onClick={() => setPaso((p) => Math.max(0, p - 1))} disabled={paso === 0}
            className="flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:invisible"
          >
            <ChevronLeft size={18} /> Anterior
          </button>
          {paso < PASOS.length - 1 ? (
            <button type="button" onClick={siguiente}
              className="flex items-center gap-2 rounded-xl bg-loto-azul px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-loto-azul/30 transition hover:-translate-y-0.5 hover:bg-loto-azul-oscuro">
              Siguiente <ChevronRight size={18} />
            </button>
          ) : (
            <button type="submit" disabled={guardando}
              className="flex items-center gap-2 rounded-xl bg-loto-naranja px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-loto-naranja/30 transition hover:-translate-y-0.5 hover:bg-loto-naranja-oscuro disabled:opacity-60">
              {guardando ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />} {guardando ? "Guardando…" : "Guardar colaborador"}
            </button>
          )}
        </footer>
      </section>
    </form>
  );
}
