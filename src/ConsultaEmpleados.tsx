import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import {
  ArrowLeft,
  Award,
  BadgeCheck,
  Car,
  Briefcase,
  Building2,
  Calculator,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Clock,
  Download,
  FileSpreadsheet,
  History,
  HeartPulse,
  Hourglass,
  IdCard,
  Loader2,
  Mail,
  MapPin,
  Pencil,
  Plus,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  TreePalm,
  TrendingUp,
  UserCheck,
  UserRound,
  Users,
  UserX,
  Wallet,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { usePais } from "./PaisContext";

/* ================= Configuración ================= */
// En tu PC usa el puerto 3002; en Azure usa el mismo sitio
const API_URL = import.meta.env.DEV ? "http://localhost:3002/api" : "/api";
const USUARIO = "omartinez@loto.hn";

const CODIGO_PAIS = { HN: "HN", SV: "SV", NI: "NIC", LV: "LV" } as const;
const NOMBRE_PAIS = { HN: "Honduras", SV: "El Salvador", NI: "Nicaragua", LV: "Loveo" } as const;
const DOC_FISCAL = { HN: "RTN", SV: "NIT", NI: "RUC", LV: "RTN" } as const;
const DOC_ID = { HN: "Identidad (DNI)", SV: "DUI", NI: "Cédula", LV: "Identidad (DNI)" } as const;
const SEGURO_SOCIAL = { HN: "IHSS", SV: "ISSS", NI: "INSS", LV: "IHSS" } as const;

// Apps con aprobación (se cargan de [user].apps_aprobacion; esta lista es solo respaldo)
const APP_CATALOGO: Record<number, string> = {
  6: "Evaluación", 1: "Vacaciones", 4: "Liquidaciones", 2: "Horas Extra", 9: "Reembolso Efectivo",
  5: "Reembolso KM/GPS", 7: "Requisiciones", 8: "Solicitud Embajadoras", 10: "Tarjeta de Flota",
};
const APPS_POR_PAIS: Record<"HN" | "SV" | "NI" | "LV", number[]> = {
  HN: [6, 1, 4, 2, 5, 7, 8],
  LV: [6, 1, 4, 2, 5, 7, 8],
  NI: [6, 1, 4, 2, 9, 5, 7, 8, 10],
  SV: [6, 1, 4, 2, 5, 7],
};
const appsDefecto = (p: "HN" | "SV" | "NI" | "LV"): AppAprob[] =>
  APPS_POR_PAIS[p].map((id) => ({ id_app: id, nombre: APP_CATALOGO[id], nombre_es: APP_CATALOGO[id] }));
const POR_PAGINA = 100000;

/* ================= Tipos ================= */
type Columna = { name: string; type: string; maxLength: number | null; nullable: boolean; editable: boolean };
type Clave =
  | "codigo" | "nombre" | "correo" | "area" | "departamento" | "puesto"
  | "jefe" | "ingreso" | "oficina" | "activo" | "egreso";
type Meta = { columnas: Columna[]; mapa: Partial<Record<Clave, string>> };
type Empleado = Record<string, unknown> & { id_usuario: number };
type Area = { id_area: number; name: string };
type Departamento = { id_department: number; id_area: number; name: string };
type Posicion = { position_id: number; id_department: number | null; name_position: string; status_position: number | boolean | null };
type PaisCode = CodigoPais;
type Resumen = {
  fuente: string; actualizado: string | null;
  fecha_ingreso: string | null; fecha_contrato: string | null; fecha_base: string | null; base_tipo: "contrato" | "ingreso" | null;
  fecha_calculo: string | null; acumulado: number;
  dias_tomados: number; dias_tomados_sistema: number; dias_tomados_historial: number; horas_tomadas: number; dias_ausencia: number;
  dias_en_proceso: number; saldo: number; saldo_despues_pendientes: number;
  dias_ganados_periodo: number; saldo_futuro: number; anios_servicio: number | null;
  dias_por_anio: number | null; proximo_aniversario: string | null; ultima_vacacion: string | null;
  total_solicitudes: number; por_anio: { anio: number; dias: number; horas: number }[];
  regla: string; horas_por_dia: number; sin_correo: boolean;
};
type DiaSolicitud = { id_detail: number; id_request: number; fecha: string | null; day_type: string | null; quantity: number | null; hours: number | null; minutes: number | null; type: string | null };
type Aprobador = { id_registro: number; pais: string; id_app: number; app: string; orden: number; id_aprobador: number | null; aprobador: string | null; correo: string | null; CreatedBy: string };
type AppAprob = { id_app: number; nombre: string; nombre_es: string };
type Solicitud = {
  id_solicitud: number; sp_id: number | null; tipo: string | null; motivo: string | null; unidad: string | null; cantidad: number | null;
  estado: string | null; resolucion: string | null; fecha_solicitud: string | null; desde: string | null; hasta: string | null;
  dias_detalle: number | null; aprobador: string | null; correo_aprobador: string | null; comentario: string | null;
};
type Cambio = { id_historial: number; campo: string; valor_anterior: string | null; valor_nuevo: string | null; Created: string; CreatedBy: string };
type Pestana = "info" | "vacaciones" | "aprobadores" | "historial";
type Estado = "todos" | "activos" | "inactivos";
type CodigoPais = keyof typeof CODIGO_PAIS;

/* ================= Utilidades ================= */
async function pedir<T = unknown>(url: string, opciones: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...opciones, headers: { "Content-Type": "application/json" } });
  } catch {
    throw new Error("No hay conexión con el servidor. Revisa que esté corriendo «npm.cmd run server».");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.mensaje ?? data?.error ?? `Error del servidor (${res.status}).`);
  return data as T;
}

const mensajeDe = (e: unknown) => (e instanceof Error ? e.message : "Ocurrió un error inesperado.");

// Descarga un Excel generado por el servidor
async function descargarExcel(url: string, nombreDefecto: string) {
  let res: Response;
  try {
    res = await fetch(url);
  } catch {
    throw new Error("No hay conexión con el servidor. Revisa que esté corriendo «npm.cmd run server».");
  }
  if (!res.ok) {
    const cuerpo = await res.json().catch(() => null);
    throw new Error(cuerpo?.mensaje ?? `No se pudo descargar el archivo (${res.status}).`);
  }
  const blob = await res.blob();
  const nombre = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? nombreDefecto;
  const enlace = document.createElement("a");
  enlace.href = URL.createObjectURL(blob);
  enlace.download = nombre;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(enlace.href), 2000);
}

const ESTADOS_SOLICITUD = ["En Proceso", "Completada", "Denegada", "Cancelado"] as const;
const COLOR_ESTADO: Record<string, string> = {
  "En Proceso": "bg-amber-50 text-amber-700 ring-amber-200",
  Completada: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  Denegada: "bg-red-50 text-red-600 ring-red-200",
  Cancelado: "bg-slate-100 text-slate-500 ring-slate-200",
};
const txt = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const valor = (e: Empleado | null, col?: string) => (e && col ? txt(e[col]) : "");

const TIPOS_FECHA = ["date", "datetime", "datetime2", "smalldatetime", "datetimeoffset"];
const TIPOS_NUMERO = ["int", "bigint", "smallint", "tinyint", "decimal", "numeric", "float", "real", "money", "smallmoney"];

function fechaCorta(v: unknown) {
  const s = txt(v);
  if (!s) return "—";
  const d = new Date(s.length === 10 ? `${s}T00:00:00Z` : s);
  if (isNaN(d.getTime())) return s;
  return d.toLocaleDateString("es-HN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

function fechaDiaSemana(v: unknown) {
  const s = txt(v);
  if (!s) return "—";
  const d = new Date(`${s.slice(0, 10)}T00:00:00Z`);
  return isNaN(d.getTime()) ? s : d.toLocaleDateString("es-HN", { weekday: "short", day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

function fechaHora(v: unknown) {
  const s = txt(v);
  if (!s) return "—";
  const d = new Date(s);
  return isNaN(d.getTime())
    ? s
    : d.toLocaleString("es-HN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function aniosDesde(v: unknown): number | null {
  const s = txt(v);
  if (!s) return null;
  const d = new Date(s.slice(0, 10) + "T00:00:00Z");
  if (isNaN(d.getTime())) return null;
  return Math.max(0, (Date.now() - d.getTime()) / (365.25 * 24 * 3600 * 1000));
}

const formatoAnios = (n: number | null) => (n === null ? "—" : `${n.toFixed(1)} años`);
const numero = (n: number) => n.toLocaleString("es-HN", { maximumFractionDigits: 2 });

function esActivo(v: unknown) {
  const s = txt(v).toLowerCase();
  return s === "1" || s === "true" || s === "activo" || s === "a";
}

function iniciales(nombre: string) {
  const p = nombre.split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] ?? "") + (p.length > 2 ? p[2][0] : p[1]?.[0] ?? "")).toUpperCase() || "?";
}

const COLORES_AVATAR = [
  "from-loto-azul to-loto-azul-oscuro",
  "from-loto-naranja to-loto-naranja-oscuro",
  "from-sky-500 to-blue-700",
  "from-emerald-500 to-teal-700",
  "from-violet-500 to-indigo-700",
  "from-rose-500 to-pink-700",
];
const colorAvatar = (n: string) => COLORES_AVATAR[[...n].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORES_AVATAR.length];

function hoyISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/* ================= Etiquetas y campos ================= */
function etiqueta(col: string, pais: CodigoPais) {
  const k = col.toLowerCase();
  const fijas: Record<string, string> = {
    id_usuario: "ID", cod_user: "Código de empleado", name: "Nombre completo", email: "Correo electrónico",
    area_correo: "Correo del jefe de área", identification: DOC_ID[pais], tax_number: DOC_FISCAL[pais],
    social_security_number: SEGURO_SOCIAL[pais], genero: "Género", gender: "Género", date_of_birth: "Fecha de nacimiento",
    marital_status: "Estado civil", active: "Estado", organization: pais === "NI" ? "Grupo" : "Organización", head_office: "Oficina",
    id_posicion: "ID de posición", id_position: "ID de posición", position: "Puesto", puesto: "Puesto", area: "Área", department: "Departamento",
    id_area: "ID de área", id_department: "ID de departamento", department_zone: "Zona / Unidad",
    immediate_boss: "Jefe inmediato", admission_date: "Fecha de ingreso", hire_date: "Fecha de ingreso", contract_date: "Fecha de contrato",
    contract_type: "Tipo de contrato", contract_type_id: "ID tipo de contrato", egress_date: "Fecha de egreso", termination_date: "Fecha de egreso",
    labor_old: "Antigüedad", category: "Categoría", categoria: "Categoría", workday: "Jornada", jornada: "Jornada",
    homeoffice: "Home office", overtime_work: "Acceso a horas extra", interview_notification: "Notificación de entrevista",
    bank: "Banco", bankaccount: "Cuenta bancaria", bank_account: "Cuenta bancaria",
    sure: "Seguro de vehículo", insure_date: "Vencimiento del seguro",
    address: "Dirección exacta", neighborhood: "Colonia / Barrio", city: "Ciudad", municipality: "Municipio",
    department_geographic: "Departamento de residencia", address_coordinates: "Coordenadas",
    latitude_coordinate: "Latitud", longitude_coordinate: "Longitud", phone: "Teléfono",
    license_number: "N.° de licencia", type_of_vehicle: "Tipo de vehículo", fuel_type: "Combustible",
    type_risk: "Nivel de riesgo de la zona", description_risk: "Descripción del riesgo", atmospheric_event: "Evento atmosférico en la zona",
    area_covid19_hr_alert: "Correo de alerta del área", full_vaccination: "Vacunación completa", nationality: "Nacionalidad",
  };
  if (fijas[k]) return fijas[k];
  const reglas: [RegExp, string][] = [
    [/hire|ingreso|admission|entry/, "Fecha de ingreso"], [/contrat|contract/, "Contrato"],
    [/boss|jefe|manager|supervisor|immediate/, "Jefe inmediato"], [/birth|nacim/, "Fecha de nacimiento"],
    [/bank_account|cuenta/, "Cuenta bancaria"], [/bank|banco/, "Banco"], [/phone|tel|cel/, "Teléfono"],
    [/address|direcc/, "Dirección"], [/municip/, "Municipio de residencia"], [/licen/, "N.° de licencia"],
    [/vehic/, "Vehículo"], [/fuel|combust/, "Tipo de combustible"], [/overtime|extra/, "Acceso a horas extra"],
  ];
  const r = reglas.find(([re]) => re.test(k));
  const base = col.replace(/_/g, " ").replace(/\s+/g, " ").trim();
  return r ? (r[1] === "Contrato" ? base.charAt(0).toUpperCase() + base.slice(1) : r[1]) : base.charAt(0).toUpperCase() + base.slice(1);
}

const OCULTOS = ["id_usuario", "pais", "created", "createdby", "modified", "modifiedby"];

/* ================= Listas por país (iguales a Nuevo Ingreso) ================= */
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

const JORNADAS_BASE = ["Diurna", "Mixta", "Nocturna"];
const JORNADAS: Record<PaisCode, string[]> = {
  HN: JORNADAS_BASE,
  LV: JORNADAS_BASE,
  SV: JORNADAS_BASE,
  NI: ["Lunes-Viernes", "Lunes-Sábado"],
};
const ORGANIZACIONES_BASE = ["LOTO", "LOVEO", "Intercompany-CBN"];
const ORGANIZACIONES: Record<PaisCode, string[]> = {
  HN: ORGANIZACIONES_BASE,
  LV: ORGANIZACIONES_BASE,
  SV: ["LOTO"],
  NI: ["LOTO", "TENSA"],
};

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


const OPCIONES_FIJAS: Record<string, string[]> = {
  genero: ["Femenino", "Masculino"],
  gender: ["Femenino", "Masculino"],
  marital_status: ["Soltero/a", "Casado/a", "Unión Libre", "Separado/a", "Divorciado/a", "Viudo/a"],
  category: ["A", "B", "C", "D"],
  contract_type: ["Contrato indefinido", "Contrato temporal", "Externo", "Pasantía/Práctica Profesional"],
  type_of_vehicle: ["Turismo", "Camioneta", "Pick up"],
  fuel_type: ["KM-Gasolina", "KM-Diesel"],
  type_risk: ["Baja", "Media", "Alta"],
  atmospheric_event: ["Ninguno", "Inundaciones", "Lluvias", "Derrumbes", "Deslizamientos", "Huracanes"],
};
// Tipo de contrato → contract_type_id (igual que los registros existentes)
const ID_CONTRATO: Record<string, string> = {
  "contrato indefinido": "1", "contrato temporal": "0", "externo": "3", "pasantia/practica profesional": "4",
};
const SI_NO = ["homeoffice", "home_office", "overtime_work", "interview_notification", "sure", "full_vaccination"];

function catalogo(k: string, p: PaisCode): string[] | undefined {
  if (k === "organization") return ORGANIZACIONES[p];
  if (k === "head_office") return OFICINAS[p];
  if (k === "bank") return BANCOS[p];
  if (k === "workday") return JORNADAS[p];
  return OPCIONES_FIJAS[k];
}

// Ejemplos de formato que se muestran al editar
const PISTAS: Record<PaisCode, Record<string, string>> = {
  HN: { identification: "0801-1990-12345", tax_number: "08011990123456", bankaccount: "Número de cuenta" },
  LV: { identification: "0801-1990-12345", tax_number: "08011990123456", bankaccount: "Número de cuenta" },
  SV: { identification: "01234567-8", tax_number: "0614-010190-101-1", bankaccount: "Número de cuenta" },
  NI: { identification: "001-010190-0001A", tax_number: "J0310000000000", bankaccount: "Número de cuenta" },
};

// Orden de la ficha: cada sección con sus columnas
const SECCIONES: { titulo: string; icono: LucideIcon; campos: string[] }[] = [
  { titulo: "Datos generales", icono: UserRound, campos: ["cod_user", "name", "email", "active", "egress_date", "organization", "head_office"] },
  { titulo: "Puesto y jefatura", icono: Briefcase, campos: ["area", "department", "position", "id_area", "id_department", "id_posicion", "id_position", "position_id", "department_zone", "category", "immediate_boss", "area_correo"] },
  { titulo: "Contratación y jornada", icono: CalendarDays, campos: ["contract_type", "contract_date", "admission_date", "workday", "homeoffice", "home_office", "overtime_work", "interview_notification"] },
  { titulo: "Identificación y datos personales", icono: IdCard, campos: ["identification", "tax_number", "social_security_number", "genero", "gender", "date_of_birth", "marital_status", "nationality"] },
  { titulo: "Pago", icono: Wallet, campos: ["bank", "bankaccount", "bank_account"] },
  { titulo: "Residencia", icono: MapPin, campos: ["department_geographic", "municipality", "city", "neighborhood", "address", "latitude_coordinate", "longitude_coordinate", "phone"] },
  { titulo: "Vehículo y seguro", icono: Car, campos: ["sure", "insure_date", "type_of_vehicle", "fuel_type", "license_number"] },
  { titulo: "Seguridad y salud", icono: HeartPulse, campos: ["type_risk", "atmospheric_event", "description_risk", "full_vaccination"] },
];

// Compara sin tildes ni mayúsculas ("Francisco Morazan" = "Francisco Morazán")
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

// "7 Años y 4 Meses" entre dos fechas (formato que ya usa la base)
function tiempoTexto(desde: string, hasta: string, soloAnios = false) {
  if (!/^\d{4}-\d{2}-\d{2}/.test(desde) || !/^\d{4}-\d{2}-\d{2}/.test(hasta)) return "";
  const [a1, m1, d1] = desde.slice(0, 10).split("-").map(Number);
  const [a2, m2, d2] = hasta.slice(0, 10).split("-").map(Number);
  let meses = (a2 - a1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
  if (meses < 0) return "";
  const anios = Math.floor(meses / 12);
  meses %= 12;
  const tA = `${anios} ${anios === 1 ? "Año" : "Años"}`;
  return soloAnios ? tA : `${tA} y ${meses} ${meses === 1 ? "Mes" : "Meses"}`;
}

function aTextoCampo(c: Columna, v: unknown) {
  if (v === null || v === undefined) return "";
  if (TIPOS_FECHA.includes(c.type)) return String(v).slice(0, 10);
  if (c.type === "bit") return v === true || v === 1 || v === "1" || v === "true" ? "1" : "0";
  return String(v);
}

const CAMPO =
  "h-12 w-full rounded-2xl border-2 border-transparent bg-slate-100 px-4 text-slate-800 outline-none transition focus:border-loto-azul focus:bg-white disabled:cursor-default disabled:bg-slate-50 disabled:text-slate-600";
const BOTON_PRIMARIO =
  "flex h-12 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-loto-naranja to-loto-naranja-oscuro px-6 font-bold text-white shadow-lg shadow-loto-naranja/30 transition hover:-translate-y-0.5 hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0";
const BOTON_AZUL =
  "flex h-12 items-center justify-center gap-2 rounded-2xl bg-loto-azul px-6 font-bold text-white shadow-lg shadow-loto-azul/25 transition hover:bg-loto-azul-oscuro disabled:cursor-not-allowed disabled:opacity-50";

/* ================= Piezas pequeñas ================= */
function Avatar({ nombre, tam = "md" }: { nombre: string; tam?: "xs" | "sm" | "md" | "lg" }) {
  const t = tam === "lg" ? "h-16 w-16 text-xl" : tam === "sm" ? "h-10 w-10 text-sm" : tam === "xs" ? "h-9 w-9 text-xs rounded-xl" : "h-14 w-14 text-lg";
  return (
    <div className={`flex shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br font-extrabold text-white shadow-md ${t} ${colorAvatar(nombre)}`}>
      {iniciales(nombre)}
    </div>
  );
}

function EstadoBadge({ activo }: { activo: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${activo ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-600"}`}>
      <span className={`h-2 w-2 rounded-full ${activo ? "bg-emerald-500" : "bg-red-500"}`} />
      {activo ? "Activo" : "Inactivo"}
    </span>
  );
}

function Kpi({ icono: Icono, titulo, valor: v, detalle, tono = "blanco" }: { icono: LucideIcon; titulo: string; valor: ReactNode; detalle?: string; tono?: "blanco" | "azul" | "naranja" | "verde" }) {
  const estilos = {
    blanco: "bg-white/10 text-white ring-1 ring-white/15 backdrop-blur",
    azul: "bg-white text-slate-800 ring-1 ring-slate-100",
    naranja: "bg-gradient-to-br from-loto-naranja to-loto-naranja-oscuro text-white shadow-lg shadow-loto-naranja/30",
    verde: "bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-500/25",
  }[tono];
  const icono = tono === "azul" ? "bg-loto-azul/10 text-loto-azul" : "bg-white/20 text-white";
  return (
    <div className={`rounded-2xl p-4 ${estilos}`}>
      <div className="flex items-center gap-3">
        <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${icono}`}>
          <Icono className="h-5 w-5" />
        </span>
        <span className={`text-xs font-bold uppercase tracking-wider ${tono === "azul" ? "text-slate-500" : "text-white/80"}`}>{titulo}</span>
      </div>
      <p className="mt-3 text-3xl font-extrabold">{v}</p>
      {detalle && <p className={`mt-1 text-xs ${tono === "azul" ? "text-slate-500" : "text-white/75"}`}>{detalle}</p>}
    </div>
  );
}

function Dato({ icono: Icono, titulo, valor: v }: { icono: LucideIcon; titulo: string; valor: string }) {
  return (
    <div className="flex items-start gap-3 rounded-xl px-3 py-2 transition hover:bg-slate-50">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-loto-azul/10 text-loto-azul">
        <Icono className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{titulo}</p>
        <p className="break-words text-sm font-semibold text-slate-800">{v || "—"}</p>
      </div>
    </div>
  );
}

function Aviso({ texto, onCerrar }: { texto: string; onCerrar: () => void }) {
  useEffect(() => {
    const t = window.setTimeout(onCerrar, 3500);
    return () => window.clearTimeout(t);
  }, [texto, onCerrar]);
  return (
    <div role="status" className="animate-aparecer fixed bottom-6 right-6 z-50 flex items-center gap-3 rounded-2xl bg-slate-900 px-5 py-4 font-semibold text-white shadow-2xl">
      <BadgeCheck className="h-5 w-5 text-emerald-400" /> {texto}
    </div>
  );
}

function ErrorCaja({ texto, onReintentar }: { texto: string; onReintentar?: () => void }) {
  return (
    <div className="flex flex-col gap-3 rounded-3xl border border-red-100 bg-red-50 p-5 text-red-700 sm:flex-row sm:items-center sm:justify-between">
      <span className="flex items-center gap-3 font-semibold"><CircleAlert className="h-5 w-5 shrink-0" /> {texto}</span>
      {onReintentar && (
        <button type="button" onClick={onReintentar} className="rounded-xl bg-white px-4 py-2 font-bold text-red-700 shadow-sm hover:bg-red-100">
          Reintentar
        </button>
      )}
    </div>
  );
}

function Cargando({ texto = "Cargando..." }: { texto?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 font-semibold text-slate-500">
      <Loader2 className="h-6 w-6 animate-spin text-loto-azul" /> {texto}
    </div>
  );
}

/* ================= Pantalla principal ================= */
export default function ConsultaEmpleados() {
  const { pais } = usePais();
  const codigo = CODIGO_PAIS[pais];

  const [meta, setMeta] = useState<Meta | null>(null);
  const [empleados, setEmpleados] = useState<Empleado[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [filtroArea, setFiltroArea] = useState("");
  const [estado, setEstado] = useState<Estado>("todos");
  const [limite, setLimite] = useState(POR_PAGINA);
  const [seleccionado, setSeleccionado] = useState<number | null>(null);
  const [fichaId, setFichaId] = useState<number | null>(null);
  const [aviso, setAviso] = useState("");
  const [verExportar, setVerExportar] = useState(false);
  const cerrarAviso = useCallback(() => setAviso(""), []);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError("");
    try {
      const [m, e] = await Promise.all([
        pedir<Meta>(`${API_URL}/empleados/meta`),
        pedir<Empleado[]>(`${API_URL}/empleados?pais=${codigo}`),
      ]);
      setMeta(m);
      setEmpleados(e);
    } catch (err) {
      setError(mensajeDe(err));
    } finally {
      setCargando(false);
    }
  }, [codigo]);

  useEffect(() => {
    setBusqueda("");
    setFiltroArea("");
    setEstado("todos");
    setSeleccionado(null);
    setFichaId(null);
    cargar();
  }, [cargar]);

  const m = meta?.mapa ?? {};

  const areasLista = useMemo(
    () => [...new Set(empleados.map((e) => valor(e, m.area)).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [empleados, m.area]
  );

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const num = (e: Empleado) => { const n = Number(valor(e, m.codigo)); return valor(e, m.codigo) && !Number.isNaN(n) ? n : Number.MAX_SAFE_INTEGER; };
    return [...empleados].sort((a, b) => num(a) - num(b)).filter((e) => {
      const activo = esActivo(m.activo ? e[m.activo] : 1);
      if (estado === "activos" && !activo) return false;
      if (estado === "inactivos" && activo) return false;
      if (filtroArea && valor(e, m.area) !== filtroArea) return false;
      if (!q) return true;
      return [m.codigo, m.nombre, m.correo, m.puesto, m.departamento, m.area]
        .some((c) => valor(e, c).toLowerCase().includes(q));
    });
  }, [empleados, busqueda, estado, filtroArea, m]);

  const stats = useMemo(() => {
    const activos = empleados.filter((e) => esActivo(m.activo ? e[m.activo] : 1));
    const anios = activos.map((e) => aniosDesde(m.ingreso ? e[m.ingreso] : null)).filter((n): n is number => n !== null);
    return {
      total: empleados.length,
      activos: activos.length,
      inactivos: empleados.length - activos.length,
      promedio: anios.length ? anios.reduce((a, b) => a + b, 0) / anios.length : null,
    };
  }, [empleados, m]);

  const actual = empleados.find((e) => e.id_usuario === seleccionado) ?? filtrados[0] ?? null;
  const ficha = empleados.find((e) => e.id_usuario === fichaId) ?? null;

  if (ficha && meta) {
    return (
      <>
        <Ficha
          key={ficha.id_usuario}
          meta={meta}
          empleado={ficha}
          empleados={empleados}
          pais={pais}
          onVolver={() => setFichaId(null)}
          onGuardado={(nuevo) => {
            setEmpleados((lista) => lista.map((e) => (e.id_usuario === nuevo.id_usuario ? nuevo : e)));
            setAviso("Cambios guardados correctamente");
          }}
          onAviso={setAviso}
        />
        {aviso && <Aviso texto={aviso} onCerrar={cerrarAviso} />}
      </>
    );
  }

  const nombreDe = (e: Empleado | null) => valor(e, m.nombre) || `Empleado #${e?.id_usuario ?? ""}`;

  return (
    <div className="space-y-5">
      {/* Encabezado */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-loto-azul to-loto-azul-oscuro p-6 text-white shadow-xl shadow-loto-azul/20 lg:px-8 lg:py-6">
        <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute -bottom-24 right-48 h-56 w-56 rounded-full bg-loto-naranja/25 blur-3xl" />
        <div className="relative flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-bold uppercase tracking-[0.2em]">
              <Users className="h-4 w-4" /> Consulta de empleados
            </span>
            <h1 className="mt-3 text-2xl font-extrabold lg:text-3xl">Colaboradores de {NOMBRE_PAIS[pais]}</h1>
            <p className="mt-2 max-w-xl text-white/75">
              Busca a cualquier colaborador, revisa su ficha, sus vacaciones y quién le aprueba en cada app.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Kpi icono={Users} titulo="Total" valor={stats.total} />
            <Kpi icono={UserCheck} titulo="Activos" valor={stats.activos} />
            <Kpi icono={UserX} titulo="Inactivos" valor={stats.inactivos} />
            <Kpi icono={Award} titulo="Antigüedad" valor={stats.promedio === null ? "—" : stats.promedio.toFixed(1)} detalle="años promedio" />
          </div>
        </div>
      </section>

      {/* Filtros */}
      <section className="flex flex-col gap-3 rounded-3xl border border-slate-100 bg-white p-3 shadow-sm lg:flex-row lg:items-center">
        <label className="relative flex-1">
          <span className="sr-only">Buscar colaborador</span>
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
          <input
            value={busqueda}
            onChange={(e) => { setBusqueda(e.target.value); setLimite(POR_PAGINA); }}
            placeholder="Buscar por nombre, código, correo o puesto..."
            className={`${CAMPO} pl-12`}
          />
        </label>
        {m.area && (
          <label className="lg:w-64">
            <span className="sr-only">Filtrar por área</span>
            <select value={filtroArea} onChange={(e) => { setFiltroArea(e.target.value); setLimite(POR_PAGINA); }} className={CAMPO}>
              <option value="">Todas las áreas</option>
              {areasLista.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </label>
        )}
        <div role="group" aria-label="Estado" className="flex shrink-0 rounded-2xl bg-slate-100 p-1">
          {(["todos", "activos", "inactivos"] as Estado[]).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={estado === v}
              onClick={() => { setEstado(v); setLimite(POR_PAGINA); }}
              className={`flex-1 rounded-xl px-4 py-2.5 text-sm font-bold capitalize transition ${estado === v ? "bg-white text-loto-azul shadow" : "text-slate-500 hover:text-slate-700"}`}
            >
              {v}
            </button>
          ))}
        </div>
      </section>

      {error && <ErrorCaja texto={error} onReintentar={cargar} />}

      {cargando ? (
        <Cargando texto="Cargando colaboradores..." />
      ) : !error && (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_330px]">
          {/* Lista */}
          <section className="flex min-w-0 flex-col overflow-hidden rounded-3xl border border-slate-100 bg-white shadow-sm">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <span className="h-5 w-1.5 rounded-full bg-gradient-to-b from-loto-azul to-loto-naranja" />
                <h2 className="font-extrabold text-slate-800">Colaboradores</h2>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-loto-azul/10 px-3 py-1 text-xs font-bold text-loto-azul">
                  {filtrados.length} {filtrados.length === 1 ? "resultado" : "resultados"}
                </span>
                <button
                  type="button"
                  onClick={() => setVerExportar((v) => !v)}
                  aria-expanded={verExportar}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition ${verExportar ? "bg-emerald-600 text-white shadow-md shadow-emerald-600/30" : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"}`}
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" /> Exportar
                </button>
              </div>
            </div>
            {verExportar && (
              <CentroExportacion codigo={codigo} pais={pais} areas={areasLista} areaInicial={filtroArea} onAviso={setAviso} />
            )}
            {filtrados.length === 0 ? (
              <div className="flex flex-col items-center gap-3 py-16 text-center text-slate-500">
                <Search className="h-10 w-10 text-slate-300" />
                <p className="font-semibold">No hay colaboradores que coincidan con la búsqueda.</p>
              </div>
            ) : (
              <div className="max-h-[calc(100vh-15rem)] min-h-[420px] overflow-auto">
                <table className="w-full table-fixed text-left text-sm">
                  <thead className="sticky top-0 z-10 bg-slate-50/95 text-[11px] uppercase tracking-wider text-slate-500 backdrop-blur">
                    <tr>
                      <th scope="col" className="w-[76px] px-4 py-2.5">Código</th>
                      <th scope="col" className="px-3 py-2.5">Colaborador</th>
                      <th scope="col" className="hidden w-[26%] px-3 py-2.5 md:table-cell">Área · Depto.</th>
                      <th scope="col" className="hidden w-[24%] px-3 py-2.5 2xl:table-cell">Puesto</th>
                      <th scope="col" className="w-[56px] px-3 py-2.5"><span className="sr-only">Acciones</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filtrados.slice(0, limite).map((e) => {
                      const nombre = nombreDe(e);
                      const activo = esActivo(m.activo ? e[m.activo] : 1);
                      const elegido = actual?.id_usuario === e.id_usuario;
                      const codigo = valor(e, m.codigo);
                      const puesto = valor(e, m.puesto);
                      const area = valor(e, m.area);
                      const depto = valor(e, m.departamento);
                      return (
                        <tr
                          key={e.id_usuario}
                          onClick={() => setSeleccionado(e.id_usuario)}
                          onDoubleClick={() => setFichaId(e.id_usuario)}
                          className={`group cursor-pointer transition ${elegido ? "bg-gradient-to-r from-loto-naranja/10 via-loto-azul/5 to-transparent" : "hover:bg-slate-50"}`}
                        >
                          <td className={`border-l-4 px-4 py-2 ${elegido ? "border-l-loto-naranja" : "border-l-transparent"}`}>
                            <span className={`inline-flex min-w-[2.5rem] justify-center rounded-lg px-2 py-0.5 font-mono text-xs font-bold ${codigo ? "bg-slate-100 text-slate-600" : "bg-amber-50 text-amber-600"}`}>
                              {codigo || "S/C"}
                            </span>
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex min-w-0 items-center gap-3">
                              <div className="relative">
                                <Avatar nombre={nombre} tam="xs" />
                                <span
                                  className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-white ${activo ? "bg-emerald-500" : "bg-red-500"}`}
                                  title={activo ? "Activo" : "Inactivo"}
                                />
                              </div>
                              <div className="min-w-0">
                                <p className="truncate font-bold text-slate-800" title={nombre}>{nombre}</p>
                                <p className="truncate text-xs text-slate-500">
                                  <span className="2xl:hidden">{puesto || valor(e, m.correo)}</span>
                                  <span className="hidden 2xl:inline">{valor(e, m.correo)}</span>
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="hidden px-3 py-2 md:table-cell">
                            <p className="truncate font-semibold text-slate-700" title={area}>{area || "—"}</p>
                            <p className="truncate text-xs text-slate-400" title={depto}>{depto}</p>
                          </td>
                          <td className="hidden px-3 py-2 2xl:table-cell">
                            <p className="line-clamp-2 text-xs leading-snug text-slate-600" title={puesto}>{puesto || "—"}</p>
                          </td>
                          <td className="px-3 py-2 text-right">
                            <button
                              type="button"
                              onClick={(ev) => { ev.stopPropagation(); setFichaId(e.id_usuario); }}
                              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition hover:bg-loto-naranja hover:text-white ${elegido ? "bg-loto-naranja text-white shadow-md shadow-loto-naranja/30" : "bg-loto-naranja/10 text-loto-naranja opacity-70 group-hover:opacity-100"}`}
                              aria-label={`Abrir ficha de ${nombre}`}
                              title="Abrir ficha"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {filtrados.length > limite && (
                  <div className="border-t border-slate-100 p-4 text-center">
                    <button type="button" onClick={() => setLimite((l) => l + POR_PAGINA)} className="rounded-xl bg-slate-100 px-5 py-2.5 font-bold text-loto-azul hover:bg-slate-200">
                      Ver más ({filtrados.length - limite} restantes)
                    </button>
                  </div>
                )}
              </div>
            )}
            <div className="flex items-center gap-4 border-t border-slate-100 bg-slate-50/60 px-5 py-2 text-[11px] text-slate-500">
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-500" /> Activo</span>
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-red-500" /> Inactivo</span>
              <span className="ml-auto hidden sm:inline">Doble clic en una fila para abrir la ficha</span>
            </div>
          </section>

          {/* Vista rápida */}
          <aside className="xl:sticky xl:top-20 xl:self-start">
            {actual ? (
              <div className="overflow-hidden rounded-3xl border border-slate-100 bg-white shadow-sm">
                <div className="relative bg-gradient-to-br from-loto-naranja to-loto-naranja-oscuro p-5 text-white">
                  <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/15" />
                  <div className="relative flex items-center gap-4">
                    <Avatar nombre={nombreDe(actual)} tam="lg" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold uppercase tracking-wider text-white/80">Código {valor(actual, m.codigo) || "—"}</p>
                      <h3 className="text-lg font-extrabold leading-tight">{nombreDe(actual)}</h3>
                      <p className="mt-1 line-clamp-2 text-xs text-white/85">{valor(actual, m.puesto) || "Sin puesto asignado"}</p>
                    </div>
                  </div>
                </div>
                <div className="grid gap-0.5 p-2">
                  <Dato icono={Building2} titulo="Área" valor={valor(actual, m.area)} />
                  <Dato icono={Briefcase} titulo="Departamento" valor={valor(actual, m.departamento)} />
                  <Dato icono={UserRound} titulo="Jefe inmediato" valor={(() => { const j = valor(actual, m.jefe); return j && j === nombreDe(actual) ? "Sin jefe asignado" : j; })()} />
                  <Dato icono={Mail} titulo="Correo" valor={valor(actual, m.correo)} />
                  <Dato icono={CalendarDays} titulo="Fecha de ingreso" valor={m.ingreso ? fechaCorta(actual[m.ingreso]) : ""} />
                  <Dato icono={Hourglass} titulo="Antigüedad" valor={formatoAnios(aniosDesde(m.ingreso ? actual[m.ingreso] : null))} />
                  <div className="flex items-center justify-between px-3 py-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Estado</span>
                    <EstadoBadge activo={esActivo(m.activo ? actual[m.activo] : 1)} />
                  </div>
                </div>
                <div className="border-t border-slate-100 p-3">
                  <button type="button" onClick={() => setFichaId(actual.id_usuario)} className={`${BOTON_AZUL} w-full`}>
                    Abrir ficha completa <ChevronRight className="h-5 w-5" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-3xl border border-dashed border-slate-200 bg-white p-8 text-center text-slate-500">
                Selecciona un colaborador para ver su resumen.
              </div>
            )}
          </aside>
        </div>
      )}

      {aviso && <Aviso texto={aviso} onCerrar={cerrarAviso} />}
    </div>
  );
}

/* ================= Centro de exportación a Excel ================= */
function CentroExportacion({ codigo, pais, areas, areaInicial, onAviso }: { codigo: string; pais: CodigoPais; areas: string[]; areaInicial: string; onAviso: (t: string) => void }) {
  const [estado, setEstado] = useState("");
  const [area, setArea] = useState(areaInicial);
  const [ocupado, setOcupado] = useState<"" | "sol" | "bal">("");
  const [error, setError] = useState("");

  async function bajar(tipo: "sol" | "bal") {
    setOcupado(tipo);
    setError("");
    try {
      if (tipo === "sol") {
        await descargarExcel(`${API_URL}/empleados/exportar/solicitudes?pais=${codigo}${estado ? `&estado=${encodeURIComponent(estado)}` : ""}`, "Solicitudes.xlsx");
      } else {
        await descargarExcel(`${API_URL}/empleados/exportar/balance?pais=${codigo}${area ? `&area=${encodeURIComponent(area)}` : ""}`, "Balance.xlsx");
      }
      onAviso("Excel descargado");
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setOcupado("");
    }
  }

  return (
    <div className="animate-aparecer border-b border-slate-100 bg-gradient-to-br from-emerald-50/70 via-white to-loto-azul/5 p-4">
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100">
          <p className="flex items-center gap-2 text-sm font-extrabold text-slate-800">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-600 text-white"><FileSpreadsheet className="h-4 w-4" /></span>
            Solicitudes de vacaciones · {NOMBRE_PAIS[pais]}
          </p>
          <p className="mt-1 text-xs text-slate-500">Todas las solicitudes con un resumen del total por colaborador.</p>
          <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Estado de las solicitudes">
            {["", ...ESTADOS_SOLICITUD].map((e) => (
              <button
                key={e || "todas"}
                type="button"
                aria-pressed={estado === e}
                onClick={() => setEstado(e)}
                className={`rounded-full px-3 py-1 text-xs font-bold transition ${estado === e ? "bg-loto-azul text-white shadow" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
              >
                {e || "General"}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => bajar("sol")} disabled={!!ocupado} className="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 text-sm font-bold text-white shadow-md shadow-emerald-600/25 transition hover:bg-emerald-700 disabled:opacity-60">
            {ocupado === "sol" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Descargar {estado ? `"${estado}"` : "general"}
          </button>
        </div>

        <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100">
          <p className="flex items-center gap-2 text-sm font-extrabold text-slate-800">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-loto-azul text-white"><TreePalm className="h-4 w-4" /></span>
            Balance de vacaciones por área
          </p>
          <p className="mt-1 text-xs text-slate-500">Saldo de todos los colaboradores <b>activos</b> del área.</p>
          <label className="mt-3 block">
            <span className="sr-only">Área</span>
            <select value={area} onChange={(e) => setArea(e.target.value)} className="h-10 w-full rounded-xl border-2 border-transparent bg-slate-100 px-3 text-sm text-slate-800 outline-none focus:border-loto-azul focus:bg-white">
              <option value="">Todas las áreas</option>
              {areas.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </label>
          <button type="button" onClick={() => bajar("bal")} disabled={!!ocupado} className="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-loto-azul text-sm font-bold text-white shadow-md shadow-loto-azul/25 transition hover:bg-loto-azul-oscuro disabled:opacity-60">
            {ocupado === "bal" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Descargar balance {area ? `· ${area}` : ""}
          </button>
        </div>
      </div>
      {error && <div className="mt-3"><ErrorCaja texto={error} /></div>}
    </div>
  );
}

/* ================= Ficha del empleado ================= */
type PropsFicha = {
  meta: Meta;
  empleado: Empleado;
  empleados: Empleado[];
  pais: CodigoPais;
  onVolver: () => void;
  onGuardado: (e: Empleado) => void;
  onAviso: (t: string) => void;
};

function Ficha({ meta, empleado, empleados, pais, onVolver, onGuardado, onAviso }: PropsFicha) {
  const m = meta.mapa;
  const [pestana, setPestana] = useState<Pestana>("info");
  const nombre = valor(empleado, m.nombre) || `Empleado #${empleado.id_usuario}`;
  const activo = esActivo(m.activo ? empleado[m.activo] : 1);

  const PESTANAS: { valor: Pestana; etiqueta: string; icono: LucideIcon }[] = [
    { valor: "info", etiqueta: "Información", icono: IdCard },
    { valor: "vacaciones", etiqueta: "Vacaciones", icono: TreePalm },
    { valor: "aprobadores", etiqueta: "Aprobadores", icono: ShieldCheck },
    { valor: "historial", etiqueta: "Historial", icono: History },
  ];

  return (
    <div className="space-y-6 p-4 sm:p-6 lg:p-8">
      <button type="button" onClick={onVolver} className="inline-flex items-center gap-2 rounded-xl px-3 py-2 font-bold text-loto-azul transition hover:bg-loto-azul/10">
        <ArrowLeft className="h-5 w-5" /> Volver a la lista
      </button>

      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-loto-azul to-loto-azul-oscuro p-6 text-white shadow-xl shadow-loto-azul/20 lg:p-8">
        <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute -bottom-24 right-48 h-56 w-56 rounded-full bg-loto-naranja/25 blur-3xl" />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
          <Avatar nombre={nombre} tam="lg" />
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-extrabold lg:text-3xl">{nombre}</h1>
            <p className="mt-1 text-white/80">{valor(empleado, m.puesto) || "Sin puesto asignado"}</p>
            <div className="mt-3 flex flex-wrap gap-2 text-xs font-bold">
              <span className="rounded-full bg-white/15 px-3 py-1">Código {valor(empleado, m.codigo) || "—"}</span>
              {valor(empleado, m.area) && <span className="rounded-full bg-white/15 px-3 py-1">{valor(empleado, m.area)}</span>}
              <span className="rounded-full bg-white/15 px-3 py-1">{NOMBRE_PAIS[pais]}</span>
              <span className="rounded-full bg-white/15 px-3 py-1">{formatoAnios(aniosDesde(m.ingreso ? empleado[m.ingreso] : null))} en la empresa</span>
            </div>
          </div>
          <span className={`self-start rounded-full px-4 py-1.5 text-sm font-bold sm:self-center ${activo ? "bg-emerald-400/20 text-emerald-100" : "bg-red-400/25 text-red-100"}`}>
            {activo ? "● Activo" : "● Inactivo"}
          </span>
        </div>
      </section>

      <div role="tablist" aria-label="Secciones de la ficha" className="flex gap-1 overflow-x-auto rounded-2xl border border-slate-100 bg-white p-1 shadow-sm">
        {PESTANAS.map(({ valor: v, etiqueta: et, icono: Icono }) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={pestana === v}
            onClick={() => setPestana(v)}
            className={`flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 py-3 text-sm font-bold transition ${pestana === v ? "bg-loto-azul text-white shadow" : "text-slate-500 hover:bg-slate-50 hover:text-slate-700"}`}
          >
            <Icono className="h-4 w-4" /> {et}
          </button>
        ))}
      </div>

      <div className="animate-aparecer" key={pestana}>
        {pestana === "info" && <InfoEmpleado key={JSON.stringify(empleado)} meta={meta} empleado={empleado} empleados={empleados} pais={pais} onGuardado={onGuardado} />}
        {pestana === "vacaciones" && <Vacaciones id={empleado.id_usuario} pais={pais} />}
        {pestana === "aprobadores" && <Aprobadores id={empleado.id_usuario} pais={pais} meta={meta} empleados={empleados} onAviso={onAviso} />}
        {pestana === "historial" && <Historial id={empleado.id_usuario} pais={pais} />}
      </div>
    </div>
  );
}

/* ================= Pestaña: Información ================= */
function InfoEmpleado({ meta, empleado, empleados, pais, onGuardado }: { meta: Meta; empleado: Empleado; empleados: Empleado[]; pais: CodigoPais; onGuardado: (e: Empleado) => void }) {
  const codigo = CODIGO_PAIS[pais];
  const m = meta.mapa;
  const editables = useMemo(() => meta.columnas.filter((c) => !OCULTOS.includes(c.name.toLowerCase())), [meta]);
  const porNombre = useMemo(() => new Map(editables.map((c) => [c.name.toLowerCase(), c])), [editables]);
  const col = useCallback((n: string) => porNombre.get(n)?.name, [porNombre]);

  // Columnas que se llenan solas (no se muestran como campo)
  const C = {
    area: col("area") ?? m.area, idArea: col("id_area"),
    depto: col("department") ?? m.departamento, idDepto: col("id_department"),
    puesto: col("position") ?? m.puesto, idPuesto: col("id_posicion") ?? col("id_position") ?? col("position_id"),
    contrato: col("contract_type"), idContrato: col("contract_type_id"),
    correoArea: col("area_correo"), alertaArea: col("area_covid19_hr_alert"),
    jefe: m.jefe, antiguedad: col("labor_old"), ingreso: m.ingreso, egreso: col("egress_date") ?? m.egreso,
    geoDepto: col("department_geographic"), municipio: col("municipality"), ciudad: col("city"),
    lat: col("latitude_coordinate"), lon: col("longitude_coordinate"), coords: col("address_coordinates"),
    seguro: col("sure"), venceSeguro: col("insure_date"), nacimiento: col("date_of_birth"),
  };
  const derivadas = new Set([C.idArea, C.idDepto, C.idPuesto, C.idContrato, C.alertaArea, C.coords, C.antiguedad].filter(Boolean) as string[]);
  // Si no hay columna de texto para área/depto/puesto, el id se queda visible
  if (!col("area") && C.idArea) derivadas.delete(C.idArea);
  if (!col("department") && C.idDepto) derivadas.delete(C.idDepto);
  if (!col("position") && C.idPuesto) derivadas.delete(C.idPuesto);
  const visibles = editables.filter((c) => !derivadas.has(c.name));

  const inicial = useMemo(() => {
    const o: Record<string, string> = {};
    for (const c of editables) o[c.name] = aTextoCampo(c, empleado[c.name]);
    return o;
  }, [editables, empleado]);

  const [valores, setValores] = useState(inicial);
  const [editando, setEditando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [areas, setAreas] = useState<Area[]>([]);
  const [departamentos, setDepartamentos] = useState<Departamento[]>([]);
  const [posiciones, setPosiciones] = useState<Posicion[]>([]);

  useEffect(() => {
    Promise.all([
      pedir<Area[]>(`${API_URL}/areas?pais=${codigo}`).catch(() => [] as Area[]),
      pedir<Departamento[]>(`${API_URL}/departamentos?pais=${codigo}`).catch(() => [] as Departamento[]),
      pedir<Posicion[]>(`${API_URL}/posiciones?pais=${codigo}`).catch(() => [] as Posicion[]),
    ]).then(([a, d, p]) => { setAreas(a); setDepartamentos(d); setPosiciones(p); });
  }, [codigo]);

  const v = (c?: string) => (c ? valores[c] ?? "" : "");
  const poner = (c: string | undefined, x: string) => { if (c) setValores((s) => ({ ...s, [c]: x })); };
  const ponerVarios = (o: Record<string, string | undefined>) =>
    setValores((s) => { const n = { ...s }; for (const [k, x] of Object.entries(o)) if (k && k !== "undefined" && x !== undefined) n[k] = x; return n; });

  const cambios = Object.keys(valores).filter((k) => valores[k] !== inicial[k]);
  const cambiosVisibles = cambios.filter((k) => !derivadas.has(k));
  const activo = m.activo ? esActivo(v(m.activo)) : true;

  // ---------- Estructura: área → departamento → puesto ----------
  const areaSel = areas.find((a) => (C.idArea && v(C.idArea) ? String(a.id_area) === v(C.idArea) : norm(a.name) === norm(v(C.area))));
  const deptosArea = departamentos.filter((d) => !areaSel || d.id_area === areaSel.id_area);
  const deptoSel = deptosArea.find((d) => (C.idDepto && v(C.idDepto) ? String(d.id_department) === v(C.idDepto) : norm(d.name) === norm(v(C.depto))));
  const puestosDepto = posiciones.filter((p) => deptoSel && p.id_department === deptoSel.id_department);
  const puestoSel = puestosDepto.find((p) => (C.idPuesto && v(C.idPuesto) ? String(p.position_id) === v(C.idPuesto) : norm(p.name_position) === norm(v(C.puesto))));

  // Correo del jefe de área: el que más se repite entre los colaboradores de esa área
  const correoDeArea = useMemo(() => {
    const cuenta = new Map<string, Map<string, number>>();
    if (!C.correoArea || !C.area) return new Map<string, string>();
    for (const e of empleados) {
      const a = norm(txt(e[C.area])), c = txt(e[C.correoArea]).toLowerCase();
      if (!a || !c) continue;
      const mm = cuenta.get(a) ?? new Map<string, number>();
      mm.set(c, (mm.get(c) ?? 0) + 1);
      cuenta.set(a, mm);
    }
    return new Map([...cuenta].map(([a, mm]) => [a, [...mm].sort((x, y) => y[1] - x[1])[0][0]]));
  }, [empleados, C.area, C.correoArea]);

  function elegirArea(id: string) {
    const a = areas.find((x) => String(x.id_area) === id);
    const correo = a ? correoDeArea.get(norm(a.name)) : undefined;
    ponerVarios({
      [C.area ?? ""]: a?.name ?? "", [C.idArea ?? ""]: a ? String(a.id_area) : "",
      [C.depto ?? ""]: "", [C.idDepto ?? ""]: "", [C.puesto ?? ""]: "", [C.idPuesto ?? ""]: "",
      ...(correo ? { [C.correoArea ?? ""]: correo, [C.alertaArea ?? ""]: correo } : {}),
    });
  }
  function elegirDepto(id: string) {
    const d = departamentos.find((x) => String(x.id_department) === id);
    ponerVarios({ [C.depto ?? ""]: d?.name ?? "", [C.idDepto ?? ""]: d ? String(d.id_department) : "", [C.puesto ?? ""]: "", [C.idPuesto ?? ""]: "" });
  }
  function elegirPuesto(id: string) {
    const p = posiciones.find((x) => String(x.position_id) === id);
    ponerVarios({ [C.puesto ?? ""]: p?.name_position ?? "", [C.idPuesto ?? ""]: p ? String(p.position_id) : "" });
  }

  // ---------- Jefe inmediato ----------
  const candidatosJefe = useMemo(() => {
    const vistos = new Set<string>();
    return empleados
      .filter((e) => e.id_usuario !== empleado.id_usuario && (!m.activo || esActivo(e[m.activo])))
      .map((e) => ({ nombre: valor(e, m.nombre), correo: valor(e, m.correo), puesto: valor(e, m.puesto) }))
      .filter((j) => j.nombre && !vistos.has(norm(j.nombre)) && vistos.add(norm(j.nombre)))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  }, [empleados, empleado.id_usuario, m.activo, m.nombre, m.correo, m.puesto]);
  const jefeSel = candidatosJefe.find((j) => norm(j.nombre) === norm(v(C.jefe)) || (j.correo && norm(j.correo) === norm(v(C.jefe))));

  // ---------- Residencia ----------
  const geografia = GEOGRAFIA[pais];
  const deptosGeo = Object.keys(geografia).sort((a, b) => a.localeCompare(b, "es"));
  const claveGeo = deptosGeo.find((d) => norm(d) === norm(v(C.geoDepto)));
  const municipios = claveGeo ? [...geografia[claveGeo]].sort((a, b) => a.localeCompare(b, "es")) : [];
  const lat = Number(v(C.lat).replace(",", ".")), lon = Number(v(C.lon).replace(",", "."));
  const hayCoords = !!v(C.lat) && !!v(C.lon) && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

  // ---------- Antigüedad y edad ----------
  const antiguedad = tiempoTexto(v(C.ingreso), !activo && v(C.egreso) ? v(C.egreso) : hoyISO());
  const edad = v(C.nacimiento) ? tiempoTexto(v(C.nacimiento), hoyISO(), true) : "";

  function cancelar() {
    setValores(inicial);
    setEditando(false);
    setError("");
  }

  function validar(): string {
    if (m.nombre && !v(m.nombre).trim()) return "El nombre completo es obligatorio.";
    for (const c of [m.correo, C.correoArea]) if (c && v(c) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v(c))) return `El ${etiqueta(c, pais).toLowerCase()} no es válido.`;
    if (m.codigo && v(m.codigo) && v(m.codigo) !== inicial[m.codigo]) {
      const dueño = empleados.find((e) => e.id_usuario !== empleado.id_usuario && valor(e, m.codigo) === v(m.codigo).trim());
      if (dueño) return `El código ${v(m.codigo)} ya lo tiene ${valor(dueño, m.nombre)}.`;
    }
    if (!activo && m.activo && v(m.activo) !== inicial[m.activo] && C.egreso && !v(C.egreso)) return "Para dejar al colaborador como Inactivo indica la fecha de egreso.";
    if (C.egreso && v(C.egreso) && v(C.ingreso) && v(C.egreso) < v(C.ingreso)) return "La fecha de egreso no puede ser anterior a la fecha de ingreso.";
    if (C.nacimiento && v(C.nacimiento) > hoyISO()) return "La fecha de nacimiento no puede ser futura.";
    if ((v(C.lat) || v(C.lon)) && !hayCoords) return "Revisa la latitud y longitud (ejemplo: 14.0818 y -87.2068).";
    return "";
  }

  async function guardar(ev: FormEvent) {
    ev.preventDefault();
    const problema = validar();
    if (problema) return setError(problema);
    if (cambios.length === 0) return setEditando(false);
    setGuardando(true);
    setError("");
    try {
      const cuerpo: Record<string, string> = {};
      for (const k of cambios) cuerpo[k] = valores[k];
      // Datos que se calculan solos
      if (C.antiguedad && antiguedad && antiguedad !== inicial[C.antiguedad]) cuerpo[C.antiguedad] = antiguedad;
      if (C.coords && hayCoords && `${lat},${lon}` !== inicial[C.coords]) cuerpo[C.coords] = `${lat},${lon}`;
      if (C.idContrato && C.contrato && cuerpo[C.contrato] !== undefined) {
        const id = ID_CONTRATO[norm(cuerpo[C.contrato])];
        if (id !== undefined) cuerpo[C.idContrato] = id;
      }
      if (C.alertaArea && C.correoArea && cuerpo[C.correoArea] !== undefined) cuerpo[C.alertaArea] = cuerpo[C.correoArea];
      const r = await pedir<{ empleado: Empleado }>(`${API_URL}/empleados/${empleado.id_usuario}`, {
        method: "PUT",
        body: JSON.stringify({ pais: codigo, usuario: USUARIO, cambios: cuerpo }),
      });
      setEditando(false);
      onGuardado(r.empleado);
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setGuardando(false);
    }
  }

  // ---------- Controles ----------
  const vacio = editando ? undefined : "Sin dato";

  function selector(id: string, valorActual: string, opciones: { v: string; t: string }[], alCambiar: (x: string) => void, o: { bloqueado: boolean; textoVacio?: string; actualTexto?: string }) {
    const existe = opciones.some((x) => x.v === valorActual);
    return (
      <div className="relative">
        <select id={id} disabled={o.bloqueado} value={valorActual} onChange={(e) => alCambiar(e.target.value)} className={`${CAMPO} appearance-none pr-10`}>
          <option value="">{o.bloqueado && !valorActual ? "Sin dato" : o.textoVacio ?? "Seleccionar..."}</option>
          {valorActual && !existe && <option value={valorActual}>{o.actualTexto ?? valorActual}</option>}
          {opciones.map((x) => <option key={x.v} value={x.v}>{x.t}</option>)}
        </select>
        <ChevronDown className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
      </div>
    );
  }

  function interruptor(id: string, on: boolean, bloqueado: boolean, alCambiar: () => void, si = "Sí", no = "No") {
    return (
      <button id={id} type="button" role="switch" aria-checked={on} disabled={bloqueado} onClick={alCambiar}
        className="flex h-12 w-full items-center gap-3 rounded-2xl bg-slate-100 px-4 font-bold text-slate-700 disabled:cursor-default disabled:bg-slate-50">
        <span className={`relative h-6 w-11 rounded-full transition ${on ? "bg-loto-azul" : "bg-slate-300"}`}>
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${on ? "left-[22px]" : "left-0.5"}`} />
        </span>
        {on ? si : no}
      </button>
    );
  }

  function control(c: Columna) {
    const x = v(c.name);
    const k = c.name.toLowerCase();
    const bloqueado = !editando || !c.editable;
    const id = `campo-${c.name}`;

    if (c.name === m.activo) {
      const on = esActivo(x);
      const apagado = c.type === "bit" ? "0" : "2";
      return (
        <button id={id} type="button" role="switch" aria-checked={on} disabled={bloqueado}
          onClick={() => poner(c.name, on ? apagado : "1")}
          className={`flex h-12 w-full items-center gap-3 rounded-2xl px-4 font-bold transition ${on ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-600"} disabled:cursor-default`}>
          <span className={`relative h-6 w-11 rounded-full transition ${on ? "bg-emerald-500" : "bg-slate-300"}`}>
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${on ? "left-[22px]" : "left-0.5"}`} />
          </span>
          {on ? "Activo" : "Inactivo"}
        </button>
      );
    }

    if (c.name === C.area && areas.length)
      return selector(id, areaSel ? String(areaSel.id_area) : x, areas.map((a) => ({ v: String(a.id_area), t: a.name })), elegirArea, { bloqueado });
    if (c.name === C.depto && departamentos.length)
      return selector(id, deptoSel ? String(deptoSel.id_department) : x, deptosArea.map((d) => ({ v: String(d.id_department), t: d.name })), elegirDepto,
        { bloqueado: bloqueado || !areaSel, textoVacio: areaSel ? (deptosArea.length ? "Seleccionar departamento..." : "Esta área no tiene departamentos") : "Primero elige el área" });
    if (c.name === C.puesto && posiciones.length)
      return selector(id, puestoSel ? String(puestoSel.position_id) : x,
        puestosDepto.filter((p) => p.status_position === null || Number(p.status_position) === 1 || p === puestoSel).map((p) => ({ v: String(p.position_id), t: p.name_position })),
        elegirPuesto, { bloqueado: bloqueado || !deptoSel, textoVacio: deptoSel ? (puestosDepto.length ? "Seleccionar puesto..." : "Sin puestos: agrégalos en Estructura") : "Primero elige el departamento" });

    if (c.name === C.jefe)
      return (
        <div>
          <div className="relative">
            <UserRound className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input id={id} list="lista-jefes" disabled={bloqueado} value={x} placeholder={editando ? "Escribe para buscar..." : "Sin dato"} autoComplete="off"
              onChange={(e) => poner(c.name, e.target.value)} className={`${CAMPO} pl-10`} />
            <datalist id="lista-jefes">
              {candidatosJefe.map((j) => <option key={j.nombre} value={j.nombre}>{[j.puesto, j.correo].filter(Boolean).join(" · ")}</option>)}
            </datalist>
          </div>
          {x && (jefeSel
            ? <p className="mt-1.5 flex items-center gap-1.5 text-xs text-emerald-700"><BadgeCheck className="h-3.5 w-3.5" /> {[jefeSel.puesto, jefeSel.correo].filter(Boolean).join(" · ") || "Colaborador activo"}</p>
            : <p className="mt-1.5 flex items-center gap-1.5 text-xs text-amber-600"><CircleAlert className="h-3.5 w-3.5" /> No coincide con un colaborador activo de {NOMBRE_PAIS[pais]}</p>)}
        </div>
      );

    if (c.name === C.geoDepto)
      return selector(id, claveGeo ?? x, deptosGeo.map((d) => ({ v: d, t: d })), (d) => ponerVarios({ [c.name]: d, [C.municipio ?? ""]: "" }), { bloqueado });
    if (c.name === C.municipio) {
      const actual = municipios.find((mu) => norm(mu) === norm(x)) ?? x;
      return selector(id, actual, municipios.map((mu) => ({ v: mu, t: mu })), (mu) => poner(c.name, mu),
        { bloqueado: bloqueado || !claveGeo, textoVacio: claveGeo ? `Seleccionar municipio (${municipios.length})...` : "Primero elige el departamento" });
    }
    if (c.name === C.ciudad)
      return (
        <>
          <input id={id} list="lista-ciudades" disabled={bloqueado} value={x} placeholder={vacio} onChange={(e) => poner(c.name, e.target.value)} className={CAMPO} />
          <datalist id="lista-ciudades">{municipios.map((mu) => <option key={mu} value={mu} />)}</datalist>
        </>
      );

    const lista = catalogo(k, pais);
    if (lista) {
      const actual = lista.find((o) => norm(o) === norm(x)) ?? x;
      return selector(id, actual, lista.map((o) => ({ v: o, t: o })), (o) => poner(c.name, o), { bloqueado });
    }

    if (SI_NO.includes(k) || c.type === "bit") {
      const on = x === "1" || x.toLowerCase() === "true";
      return interruptor(id, on, bloqueado, () => poner(c.name, on ? "0" : "1"));
    }

    if (TIPOS_FECHA.includes(c.type) || /_date$|^date_/.test(k)) {
      const sinSeguro = c.name === C.venceSeguro && C.seguro && v(C.seguro) !== "1";
      const egresoActivo = c.name === C.egreso && activo && !x;
      return <input id={id} type="date" disabled={bloqueado || !!sinSeguro || egresoActivo} value={x.slice(0, 10)} onChange={(e) => poner(c.name, e.target.value)} className={CAMPO} />;
    }

    if (c.name === C.lat || c.name === C.lon)
      return <input id={id} inputMode="decimal" disabled={bloqueado} value={x} placeholder={editando ? (c.name === C.lat ? "14.0818" : "-87.2068") : "Sin dato"} onChange={(e) => poner(c.name, e.target.value)} className={CAMPO} />;

    if (TIPOS_NUMERO.includes(c.type))
      return <input id={id} type="number" step="any" disabled={bloqueado} value={x} placeholder={vacio} onChange={(e) => poner(c.name, e.target.value)} className={CAMPO} />;

    if (c.maxLength === -1 || (c.maxLength ?? 0) > 300)
      return <textarea id={id} disabled={bloqueado} value={x} placeholder={vacio} onChange={(e) => poner(c.name, e.target.value)} rows={3} className={`${CAMPO} h-auto min-h-[96px] py-3`} />;

    return (
      <input id={id} type={k.includes("email") || k.includes("correo") ? "email" : "text"} disabled={bloqueado} value={x}
        placeholder={editando ? PISTAS[pais][k] : "Sin dato"}
        maxLength={c.maxLength && c.maxLength > 0 ? c.maxLength : undefined}
        onChange={(e) => poner(c.name, e.target.value)} className={CAMPO} />
    );
  }

  // Ayuda debajo de algunos campos
  function ayuda(c: Columna): ReactNode {
    if (c.name === C.ingreso && antiguedad) return <>Antigüedad: <b>{antiguedad}</b></>;
    if (c.name === C.nacimiento && edad) return <>Edad: <b>{edad.replace(/ y \d+ Mes(es)?$/, "")}</b></>;
    if (c.name === C.correoArea && editando) return "Se llena solo al elegir el área; puedes cambiarlo.";
    if (c.name === C.egreso && activo && !v(c.name)) return "Se habilita al marcar al colaborador como Inactivo.";
    if (c.name === C.venceSeguro && C.seguro && v(C.seguro) !== "1") return "Activa «Seguro de vehículo» para registrarlo.";
    if (c.name === C.lon && hayCoords)
      return <a href={`https://www.google.com/maps?q=${lat},${lon}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-bold text-loto-azul hover:underline"><MapPin className="h-3.5 w-3.5" /> Ver ubicación en el mapa</a>;
    return null;
  }

  const usados = new Set<string>();
  const secciones = SECCIONES.map((s) => {
    const columnas = s.campos.map((n) => porNombre.get(n)).filter((c): c is Columna => !!c && !derivadas.has(c.name) && !usados.has(c.name));
    columnas.forEach((c) => usados.add(c.name));
    return { ...s, columnas };
  });
  // Lo que no está en ninguna sección, por si la tabla tiene columnas nuevas
  secciones.push({ titulo: "Otros datos", icono: Sparkles, campos: [], columnas: visibles.filter((c) => !usados.has(c.name)) });

  return (
    <form onSubmit={guardar} className="space-y-6">
      <div className={`sticky top-2 z-20 flex flex-col gap-3 rounded-3xl border p-4 shadow-sm transition sm:flex-row sm:items-center sm:justify-between ${editando ? "border-loto-naranja/30 bg-orange-50/95 backdrop-blur" : "border-slate-100 bg-white"}`}>
        <p className="text-sm text-slate-600">
          {editando
            ? cambiosVisibles.length === 0 ? "Modo edición: cambia lo que necesites y pulsa «Guardar cambios»." : <><b>{cambiosVisibles.length}</b> {cambiosVisibles.length === 1 ? "campo modificado" : "campos modificados"} (marcados con <span className="inline-block h-2 w-2 rounded-full bg-loto-naranja align-middle" />)</>
            : "Pulsa «Modificar» para editar la información del colaborador."}
        </p>
        <div className="flex gap-2">
          {editando ? (
            <>
              <button type="button" onClick={cancelar} className="flex h-12 items-center gap-2 rounded-2xl bg-white px-5 font-bold text-slate-600 shadow-sm hover:bg-slate-100">
                <X className="h-5 w-5" /> Cancelar
              </button>
              <button type="submit" disabled={guardando || cambios.length === 0} className={BOTON_PRIMARIO}>
                {guardando ? <Loader2 className="h-5 w-5 animate-spin" /> : <Save className="h-5 w-5" />} Guardar cambios
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setEditando(true)} className={BOTON_PRIMARIO}>
              <Pencil className="h-5 w-5" /> Modificar
            </button>
          )}
        </div>
      </div>

      {error && <ErrorCaja texto={error} />}

      {secciones.filter((s) => s.columnas.length > 0).map(({ titulo, icono: Icono, columnas }) => (
        <section key={titulo} className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm lg:p-6">
          <h2 className="mb-5 flex items-center gap-3 text-lg font-extrabold text-slate-800">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-loto-naranja/10 text-loto-naranja"><Icono className="h-5 w-5" /></span>
            {titulo}
          </h2>
          <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {columnas.map((c) => {
              const ancho = c.maxLength === -1 || (c.maxLength ?? 0) > 300;
              const nota = ayuda(c);
              return (
                <div key={c.name} className={ancho ? "md:col-span-2 2xl:col-span-3" : ""}>
                  <label htmlFor={`campo-${c.name}`} className="mb-1.5 flex items-center gap-2 text-sm font-semibold text-slate-600">
                    {etiqueta(c.name, pais)}
                    {valores[c.name] !== inicial[c.name] && <span className="h-2 w-2 rounded-full bg-loto-naranja" title="Modificado" />}
                  </label>
                  {control(c)}
                  {nota && <p className="mt-1.5 text-xs text-slate-500">{nota}</p>}
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </form>
  );
}

/* ================= Pestaña: Vacaciones ================= */
function Anillo({ valor: v, max, children }: { valor: number; max: number; children: ReactNode }) {
  const r = 70;
  const c = 2 * Math.PI * r;
  const pct = max > 0 ? Math.max(0, Math.min(1, v / max)) : 0;
  return (
    <div className="relative h-48 w-48 shrink-0">
      <svg viewBox="0 0 180 180" className="h-full w-full -rotate-90">
        <defs>
          <linearGradient id="anillo-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fbbf77" />
            <stop offset="100%" stopColor="#f28c38" />
          </linearGradient>
        </defs>
        <circle cx="90" cy="90" r={r} fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="14" />
        <circle
          cx="90" cy="90" r={r} fill="none" stroke="url(#anillo-grad)" strokeWidth="14" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - pct)}
          style={{ transition: "stroke-dashoffset 1.2s cubic-bezier(.2,.8,.2,1)" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}

function Contador({ valor: v, decimales = 2 }: { valor: number; decimales?: number }) {
  const [mostrado, setMostrado] = useState(0);
  useEffect(() => {
    let raf = 0;
    const inicio = performance.now();
    const paso = (t: number) => {
      const p = Math.min(1, (t - inicio) / 900);
      setMostrado(v * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(paso);
    };
    raf = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(raf);
  }, [v]);
  return <>{mostrado.toLocaleString("es-HN", { minimumFractionDigits: decimales, maximumFractionDigits: decimales })}</>;
}

function sumarMeses(iso: string, n: number) {
  const d = new Date(iso + "T00:00:00");
  d.setMonth(d.getMonth() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function finDeMes() {
  const d = new Date();
  const f = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}-${String(f.getDate()).padStart(2, "0")}`;
}

function Vacaciones({ id, pais }: { id: number; pais: CodigoPais }) {
  const codigo = CODIGO_PAIS[pais];
  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");

  const [fechaFutura, setFechaFutura] = useState(`${new Date().getFullYear()}-12-31`);
  const [futuro, setFuturo] = useState<Resumen | null>(null);
  const [calculando, setCalculando] = useState(false);

  const [solicitudes, setSolicitudes] = useState<Solicitud[] | null>(null);
  const [errorSol, setErrorSol] = useState("");
  const [filtroSol, setFiltroSol] = useState("");
  const [filtroTipo, setFiltroTipo] = useState("");
  const [buscarSol, setBuscarSol] = useState("");
  const [exportando, setExportando] = useState(false);
  const [abierta, setAbierta] = useState<number | null>(null);
  const [dias, setDias] = useState<Record<number, DiaSolicitud[] | "cargando" | "error">>({});

  const cargar = useCallback(async () => {
    setError("");
    try {
      const r = await pedir<{ resumen: Resumen }>(`${API_URL}/empleados/${id}/vacaciones?pais=${codigo}`);
      setResumen(r.resumen);
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setCargando(false);
    }
  }, [id, codigo]);

  useEffect(() => { cargar(); }, [cargar]);

  useEffect(() => {
    setSolicitudes(null);
    setErrorSol("");
    pedir<Solicitud[]>(`${API_URL}/empleados/${id}/solicitudes?pais=${codigo}`)
      .then(setSolicitudes)
      .catch((e) => { setErrorSol(mensajeDe(e)); setSolicitudes([]); });
  }, [id, codigo]);

  async function exportarSolicitudes() {
    setExportando(true);
    setErrorSol("");
    try {
      await descargarExcel(`${API_URL}/empleados/${id}/solicitudes/exportar?pais=${codigo}`, "Solicitudes.xlsx");
    } catch (e) {
      setErrorSol(mensajeDe(e));
    } finally {
      setExportando(false);
    }
  }

  async function calcular(fecha = fechaFutura) {
    if (!fecha) return;
    setCalculando(true);
    setError("");
    try {
      setFuturo(await pedir<Resumen>(`${API_URL}/empleados/${id}/saldo?pais=${codigo}&fecha=${fecha}`));
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setCalculando(false);
    }
  }

  function elegirAtajo(fecha: string) {
    setFechaFutura(fecha);
    calcular(fecha);
  }

  async function verDias(idSol: number) {
    if (abierta === idSol) return setAbierta(null);
    setAbierta(idSol);
    if (Array.isArray(dias[idSol])) return;
    setDias((d) => ({ ...d, [idSol]: "cargando" }));
    try {
      const r = await pedir<DiaSolicitud[]>(`${API_URL}/empleados/solicitudes/${idSol}/dias`);
      setDias((d) => ({ ...d, [idSol]: r }));
    } catch {
      setDias((d) => ({ ...d, [idSol]: "error" }));
    }
  }

  const tipos = useMemo(() => [...new Set((solicitudes ?? []).map((x) => x.tipo).filter((t): t is string => !!t))].sort(), [solicitudes]);
  const visibles = useMemo(() => {
    const q = buscarSol.trim().toLowerCase();
    return (solicitudes ?? []).filter((x) =>
      (!filtroSol || x.estado === filtroSol) && (!filtroTipo || x.tipo === filtroTipo) &&
      (!q || [x.motivo, x.comentario, x.aprobador, x.tipo, String(x.sp_id ?? ""), x.desde, x.fecha_solicitud].some((v) => String(v ?? "").toLowerCase().includes(q))));
  }, [solicitudes, filtroSol, filtroTipo, buscarSol]);
  const totalVisibles = useMemo(() => {
    let d = 0, h = 0;
    for (const x of visibles) { const c = Number(x.cantidad) || 0; if (String(x.unidad ?? "").toLowerCase().startsWith("hora")) h += c; else d += c; }
    return { d, h };
  }, [visibles]);

  if (cargando) return <Cargando texto="Calculando vacaciones..." />;
  if (error && !resumen) return <ErrorCaja texto={error} onReintentar={cargar} />;
  if (!resumen) return null;

  const porAnio = resumen.dias_por_anio ?? 0;
  const usado = resumen.acumulado > 0 ? Math.min(100, Math.max(0, (resumen.dias_tomados / resumen.acumulado) * 100)) : 0;
  const negativo = resumen.saldo < 0;
  const atajos = [
    { texto: "Fin de mes", fecha: finDeMes() },
    { texto: "Fin de año", fecha: `${new Date().getFullYear()}-12-31` },
    { texto: "En 6 meses", fecha: sumarMeses(hoyISO(), 6) },
    ...(resumen.proximo_aniversario ? [{ texto: "Aniversario", fecha: resumen.proximo_aniversario }] : []),
  ];
  const anios = (resumen.por_anio ?? []).slice(-8);
  const maxAnio = Math.max(1, ...anios.map((a) => a.dias));

  return (
    <div className="space-y-6">
      {error && <ErrorCaja texto={error} />}
      {resumen.sin_correo && (
        <div className="flex items-center gap-3 rounded-2xl bg-amber-50 p-4 text-sm font-semibold text-amber-800 ring-1 ring-amber-200">
          <CircleAlert className="h-5 w-5 shrink-0" /> Este colaborador no tiene correo registrado; sin correo no se pueden encontrar sus solicitudes. Agrégalo en la pestaña Información.
        </div>
      )}

      {/* ===== Héroe del saldo ===== */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-loto-azul via-loto-azul-oscuro to-[#13295a] p-6 text-white shadow-2xl shadow-loto-azul/30 lg:p-8">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-loto-naranja/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 left-1/3 h-72 w-72 rounded-full bg-sky-400/20 blur-3xl" />
        <TreePalm className="pointer-events-none absolute -bottom-6 right-6 h-40 w-40 text-white/5" />

        <div className="relative flex flex-col items-center gap-8 lg:flex-row lg:items-center">
          <Anillo valor={Math.max(0, resumen.saldo)} max={porAnio || Math.max(resumen.saldo, 1)}>
            <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/70">Saldo</span>
            <span className={`text-5xl font-black tabular-nums ${negativo ? "text-red-300" : ""}`}><Contador valor={resumen.saldo} /></span>
            <span className="text-sm font-semibold text-white/80">días disponibles</span>
          </Anillo>

          <div className="w-full flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-bold uppercase tracking-[0.18em]">
                <TreePalm className="h-4 w-4" /> Información saldo vacaciones
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/20 px-3 py-1 text-xs font-bold text-emerald-200">
                <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-300 opacity-75" /><span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-300" /></span>
                En vivo · {resumen.total_solicitudes} solicitudes · Ley de {NOMBRE_PAIS[pais]}
              </span>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[
                { t: "Días tomados", v: resumen.dias_tomados, i: CalendarDays, d: resumen.dias_tomados_historial ? `${numero(resumen.dias_tomados_sistema)} en solicitudes + ${numero(resumen.dias_tomados_historial)} de historial` : "vacaciones aprobadas" },
                { t: "Saldo días", v: resumen.saldo, i: TreePalm, d: porAnio ? `le tocan ${porAnio} días este año` : "disponibles hoy", resaltar: true },
                { t: "Horas de ausencia", v: resumen.horas_tomadas, i: Clock, d: `≈ ${numero(resumen.horas_tomadas / resumen.horas_por_dia)} días de ${resumen.horas_por_dia} h (no descuentan saldo)` },
              ].map(({ t, v, i: Icono, d, resaltar }) => (
                <div key={t} className={`rounded-2xl p-4 ring-1 backdrop-blur transition hover:-translate-y-0.5 ${resaltar ? "bg-white text-slate-800 ring-white shadow-xl" : "bg-white/10 ring-white/15"}`}>
                  <div className="flex items-center gap-2">
                    <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${resaltar ? "bg-loto-naranja text-white" : "bg-white/15"}`}><Icono className="h-4 w-4" /></span>
                    <span className={`text-[11px] font-bold uppercase tracking-wider ${resaltar ? "text-slate-500" : "text-white/70"}`}>{t}</span>
                  </div>
                  <p className={`mt-2 text-3xl font-black tabular-nums ${resaltar && negativo ? "text-red-600" : ""}`}><Contador valor={v} /></p>
                  <p className={`text-xs ${resaltar ? "text-slate-500" : "text-white/65"}`}>{d}</p>
                </div>
              ))}
            </div>

            {resumen.dias_en_proceso > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl bg-amber-400/15 px-4 py-2.5 text-sm ring-1 ring-amber-300/30">
                <Hourglass className="h-4 w-4 text-amber-200" />
                <span><b>{numero(resumen.dias_en_proceso)} días</b> en proceso de aprobación · si se aprueban, el saldo quedaría en <b>{numero(resumen.saldo_despues_pendientes)}</b></span>
              </div>
            )}

            <div className="mt-5">
              <div className="mb-1.5 flex flex-wrap justify-between gap-2 text-xs font-semibold text-white/75">
                <span>Ha usado {usado.toFixed(0)} % de los {numero(resumen.acumulado)} días ganados</span>
                <span>{resumen.base_tipo === "contrato" ? "Contrato" : "Ingreso"}: {fechaCorta(resumen.fecha_base)}</span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-white/15">
                <div className="h-full rounded-full bg-gradient-to-r from-amber-300 to-loto-naranja transition-all duration-1000" style={{ width: `${usado}%` }} />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ===== Cómo se calcula ===== */}
      <section className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm lg:p-6">
        <h2 className="flex items-center gap-3 text-lg font-extrabold text-slate-800">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-loto-azul/10 text-loto-azul"><Calculator className="h-5 w-5" /></span>
          Así se calcula el saldo
        </h2>
        <div className="mt-5 grid items-stretch gap-3 md:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr]">
          {[
            { t: "Días ganados", v: resumen.acumulado, d: `desde el ${fechaCorta(resumen.fecha_base)}`, c: "bg-sky-50 text-sky-800 ring-sky-100" },
            { op: "−" },
            { t: "Vacaciones aprobadas", v: resumen.dias_tomados_sistema, d: "solicitudes Completadas", c: "bg-orange-50 text-orange-800 ring-orange-100" },
            { op: "−" },
            { t: "Historial anterior", v: resumen.dias_tomados_historial, d: "antes del sistema", c: "bg-slate-50 text-slate-700 ring-slate-100" },
            { op: "=" },
            { t: "Saldo", v: resumen.saldo, d: "días disponibles", c: negativo ? "bg-red-50 text-red-700 ring-red-100" : "bg-emerald-50 text-emerald-800 ring-emerald-100" },
          ].map((x, i) => "op" in x
            ? <div key={i} className="flex items-center justify-center text-3xl font-black text-slate-300" aria-hidden>{x.op}</div>
            : (
              <div key={i} className={`rounded-2xl p-4 ring-1 ${x.c}`}>
                <p className="text-[11px] font-bold uppercase tracking-wider opacity-70">{x.t}</p>
                <p className="mt-1 text-2xl font-black tabular-nums">{numero(x.v ?? 0)}</p>
                <p className="text-xs opacity-70">{x.d}</p>
              </div>
            ))}
        </div>
        <p className="mt-4 rounded-2xl bg-loto-azul/5 p-3 text-xs leading-relaxed text-slate-500">
          <b className="text-slate-700">{NOMBRE_PAIS[pais]}:</b> {resumen.regla} Los días se ganan de forma proporcional por cada día trabajado.
          Las ausencias por horas se registran aparte y no descuentan días de vacaciones.
        </p>
      </section>

      <div className="grid gap-6 xl:grid-cols-5">
        {/* ===== Consulta saldo futuro ===== */}
        <section className="relative overflow-hidden rounded-3xl border border-slate-100 bg-white p-5 shadow-sm xl:col-span-3 lg:p-6">
          <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-loto-naranja/10 blur-2xl" />
          <h2 className="relative flex items-center gap-3 text-lg font-extrabold text-slate-800">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-loto-naranja to-loto-naranja-oscuro text-white shadow-lg shadow-loto-naranja/30"><Calculator className="h-5 w-5" /></span>
            Consulta saldo futuro
          </h2>
          <p className="relative mt-1 text-sm text-slate-500">Elige una fecha y te digo cuántos días tendrá disponibles.</p>

          <div className="relative mt-5 flex flex-wrap gap-2">
            {atajos.map((a) => (
              <button key={a.texto} type="button" onClick={() => elegirAtajo(a.fecha)}
                className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${fechaFutura === a.fecha ? "bg-loto-azul text-white shadow-md" : "bg-slate-100 text-slate-600 hover:bg-loto-azul/10 hover:text-loto-azul"}`}>
                {a.texto}
              </button>
            ))}
          </div>

          <div className="relative mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label htmlFor="fecha-futura" className="mb-1.5 block text-sm font-semibold text-slate-600">Fecha a calcular</label>
              <input id="fecha-futura" type="date" value={fechaFutura} min={hoyISO()} onChange={(e) => { setFechaFutura(e.target.value); setFuturo(null); }} className={CAMPO} />
            </div>
            <button type="button" onClick={() => calcular()} disabled={!fechaFutura || calculando} className={`${BOTON_AZUL} shrink-0 sm:w-44`}>
              {calculando ? <Loader2 className="h-5 w-5 animate-spin" /> : <Calculator className="h-5 w-5" />} Calcular
            </button>
          </div>

          <div className="relative mt-5 min-h-[140px]">
            {futuro ? (
              <div className="animate-aparecer space-y-3">
                <div className="grid gap-4 rounded-3xl bg-gradient-to-br from-emerald-500 to-teal-600 p-5 text-white shadow-xl shadow-emerald-500/25 sm:grid-cols-[1fr_auto] sm:items-center">
                  <div>
                    <p className="text-sm font-semibold text-white/80">Días disponibles al {fechaCorta(futuro.fecha_calculo)}</p>
                    <p className="mt-1 text-5xl font-black tabular-nums"><Contador valor={futuro.saldo_futuro} /> <span className="text-xl font-bold">días</span></p>
                  </div>
                  <div className="flex gap-3 sm:flex-col">
                    <span className="rounded-2xl bg-white/15 px-4 py-2 text-sm font-bold">+{numero(futuro.dias_ganados_periodo)} días ganados</span>
                    <span className="rounded-2xl bg-white/15 px-4 py-2 text-sm font-bold">≈ {numero(futuro.saldo_futuro * futuro.horas_por_dia)} horas</span>
                  </div>
                </div>
                {futuro.dias_en_proceso > 0 && (
                  <p className="rounded-2xl bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">
                    Si se aprueban los {numero(futuro.dias_en_proceso)} días en proceso: {numero(futuro.saldo_futuro - futuro.dias_en_proceso)} días.
                  </p>
                )}
              </div>
            ) : (
              <div className="flex h-full min-h-[140px] flex-col items-center justify-center rounded-3xl border-2 border-dashed border-slate-200 text-center text-slate-400">
                <Sparkles className="mb-2 h-7 w-7" />
                <p className="text-sm font-semibold">Elige un atajo o una fecha y presiona Calcular.</p>
              </div>
            )}
          </div>
        </section>

        {/* ===== Datos de la ley ===== */}
        <section className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm xl:col-span-2 lg:p-6">
          <h2 className="flex items-center gap-3 text-lg font-extrabold text-slate-800">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-loto-azul/10 text-loto-azul"><Award className="h-5 w-5" /></span>
            Antigüedad y derecho
          </h2>
          <div className="mt-5 space-y-3">
            {[
              { t: resumen.base_tipo === "contrato" ? "Fecha de contrato" : "Fecha de ingreso", v: fechaCorta(resumen.fecha_base), i: CalendarDays },
              { t: "Años de servicio", v: resumen.anios_servicio === null ? "—" : `${numero(resumen.anios_servicio)} años`, i: Hourglass },
              { t: "Días por año (ley)", v: porAnio ? `${porAnio} días` : "—", i: TrendingUp },
              { t: "Próximo aniversario", v: fechaCorta(resumen.proximo_aniversario), i: CalendarDays },
              { t: "Días ganados acumulados", v: `${numero(resumen.acumulado)} días`, i: Sparkles },
              { t: "Última vacación aprobada", v: fechaCorta(resumen.ultima_vacacion), i: TreePalm },
            ].map(({ t, v, i: Icono }) => (
              <div key={t} className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-loto-azul shadow-sm"><Icono className="h-4 w-4" /></span>
                <span className="flex-1 text-sm text-slate-500">{t}</span>
                <span className="font-extrabold text-slate-800">{v}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* ===== Vacaciones por año ===== */}
      {anios.length > 0 && (
        <section className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm lg:p-6">
          <h2 className="flex items-center gap-3 text-lg font-extrabold text-slate-800">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-loto-naranja/10 text-loto-naranja"><TrendingUp className="h-5 w-5" /></span>
            Vacaciones aprobadas por año
            <span className="ml-auto text-xs font-semibold text-slate-400">días de vacación · horas de ausencia</span>
          </h2>
          <div className="mt-6 flex h-48 items-end gap-3 sm:gap-5" role="list">
            {anios.map((a) => (
              <div key={a.anio} role="listitem" className="group flex h-full flex-1 flex-col items-center justify-end gap-1.5" title={`${a.anio}: ${numero(a.dias)} días · ${numero(a.horas)} h`}>
                <span className="text-xs font-extrabold text-slate-700 tabular-nums">{numero(a.dias)}</span>
                <div className="w-full max-w-[56px] rounded-t-xl bg-gradient-to-t from-loto-azul to-sky-400 transition-all duration-700 group-hover:from-loto-naranja group-hover:to-amber-300"
                  style={{ height: `${Math.max(4, (a.dias / maxAnio) * 100)}%` }} />
                <span className="text-xs font-bold text-slate-500">{a.anio}</span>
                <span className="text-[10px] text-slate-400">{a.horas ? `${numero(a.horas)} h` : "—"}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ===== Solicitudes del colaborador ===== */}
      <section className="overflow-hidden rounded-3xl border border-slate-100 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="flex items-center gap-2">
              <span className="h-5 w-1.5 rounded-full bg-gradient-to-b from-loto-azul to-loto-naranja" />
              <h2 className="font-extrabold text-slate-800">Solicitudes del colaborador</h2>
              {solicitudes && <span className="rounded-full bg-loto-azul/10 px-2.5 py-0.5 text-xs font-bold text-loto-azul">{solicitudes.length}</span>}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 lg:ml-auto">
              {["", ...ESTADOS_SOLICITUD].map((e) => (
                <button key={e || "todas"} type="button" aria-pressed={filtroSol === e} onClick={() => setFiltroSol(e)}
                  className={`rounded-full px-3 py-1 text-xs font-bold transition ${filtroSol === e ? "bg-loto-azul text-white shadow" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>
                  {e || "Todas"}{solicitudes ? ` (${solicitudes.filter((x) => !e || x.estado === e).length})` : ""}
                </button>
              ))}
              <button type="button" onClick={exportarSolicitudes} disabled={exportando || !solicitudes?.length} className="ml-1 inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-md shadow-emerald-600/25 transition hover:bg-emerald-700 disabled:opacity-50">
                {exportando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileSpreadsheet className="h-3.5 w-3.5" />} Exportar Excel
              </button>
            </div>
          </div>
          {!!solicitudes?.length && (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
                <input value={buscarSol} onChange={(e) => setBuscarSol(e.target.value)} placeholder="Buscar por motivo, comentario, aprobador, fecha o N.°..." aria-label="Buscar solicitudes"
                  className="h-10 w-full rounded-xl bg-slate-100 pl-9 pr-3 text-sm outline-none focus:bg-white focus:ring-2 focus:ring-loto-azul" />
              </div>
              <select value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)} aria-label="Tipo" className="h-10 rounded-xl bg-slate-100 px-3 text-sm font-semibold text-slate-600 outline-none focus:ring-2 focus:ring-loto-azul">
                <option value="">Todos los tipos</option>
                {tipos.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              <span className="whitespace-nowrap rounded-xl bg-slate-50 px-3 py-2 text-xs font-bold text-slate-500">
                {visibles.length} · {numero(totalVisibles.d)} d · {numero(totalVisibles.h)} h
              </span>
            </div>
          )}
        </div>
        {errorSol && <div className="p-4"><ErrorCaja texto={errorSol} /></div>}
        {solicitudes === null ? (
          <Cargando texto="Cargando solicitudes..." />
        ) : solicitudes.length === 0 ? (
          !errorSol && <p className="py-10 text-center text-sm text-slate-500">Este colaborador no tiene solicitudes.</p>
        ) : visibles.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">Ninguna solicitud coincide con el filtro.</p>
        ) : (
          <div className="max-h-[560px] overflow-auto">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 bg-slate-50/95 text-[11px] uppercase tracking-wider text-slate-500 backdrop-blur">
                <tr>
                  <th scope="col" className="w-10 px-3 py-2.5"><span className="sr-only">Ver días</span></th>
                  <th scope="col" className="px-2 py-2.5">Fechas</th>
                  <th scope="col" className="px-3 py-2.5">Tipo · Motivo</th>
                  <th scope="col" className="px-3 py-2.5 text-right">Cantidad</th>
                  <th scope="col" className="px-3 py-2.5">Estado</th>
                  <th scope="col" className="hidden px-3 py-2.5 lg:table-cell">Aprobador</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibles.map((x) => {
                  const abiertaEsta = abierta === x.id_solicitud;
                  const d = dias[x.id_solicitud];
                  return (
                    <Fragment key={x.id_solicitud}>
                      <tr className={`cursor-pointer transition hover:bg-slate-50 ${abiertaEsta ? "bg-loto-azul/5" : ""}`} onClick={() => verDias(x.id_solicitud)}>
                        <td className="px-3 py-2.5">
                          <button type="button" aria-expanded={abiertaEsta} aria-label={`Ver días de la solicitud ${x.sp_id ?? x.id_solicitud}`} onClick={(e) => { e.stopPropagation(); verDias(x.id_solicitud); }}
                            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-loto-azul/10 hover:text-loto-azul">
                            <ChevronRight className={`h-4 w-4 transition ${abiertaEsta ? "rotate-90 text-loto-azul" : ""}`} />
                          </button>
                        </td>
                        <td className="px-2 py-2.5">
                          <p className="font-bold text-slate-800">
                            {x.desde ? fechaCorta(x.desde) : fechaCorta(x.fecha_solicitud)}
                            {x.hasta && x.hasta !== x.desde ? ` → ${fechaCorta(x.hasta)}` : ""}
                          </p>
                          <p className="text-xs text-slate-400">N.° {x.sp_id ?? x.id_solicitud} · solicitada el {fechaCorta(x.fecha_solicitud)}</p>
                        </td>
                        <td className="px-3 py-2.5">
                          <p className="font-semibold text-slate-700">{x.tipo ?? "—"}</p>
                          <p className="max-w-[300px] truncate text-xs text-slate-500" title={x.comentario ?? ""}>{x.motivo ?? ""}{x.comentario ? ` · ${x.comentario}` : ""}</p>
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <span className="font-mono font-extrabold text-slate-800">{x.cantidad === null ? "—" : numero(Number(x.cantidad))}</span>
                          <span className="ml-1 text-xs text-slate-500">{String(x.unidad ?? "").toLowerCase().startsWith("hora") ? "h" : "d"}</span>
                        </td>
                        <td className="px-3 py-2.5">
                          <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ring-1 ${COLOR_ESTADO[x.estado ?? ""] ?? "bg-slate-100 text-slate-500 ring-slate-200"}`}>{x.estado ?? "—"}</span>
                        </td>
                        <td className="hidden px-3 py-2.5 text-xs text-slate-600 lg:table-cell">{x.aprobador ?? "—"}</td>
                      </tr>
                      {abiertaEsta && (
                        <tr className="bg-loto-azul/5">
                          <td colSpan={6} className="px-5 pb-4 pt-1">
                            {d === "cargando" || d === undefined ? (
                              <p className="flex items-center gap-2 py-2 text-xs text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Cargando días...</p>
                            ) : d === "error" ? (
                              <p className="py-2 text-xs font-semibold text-red-600">No se pudieron cargar los días.</p>
                            ) : d.length === 0 ? (
                              <p className="py-2 text-xs text-slate-500">Esta solicitud no tiene días en el detalle.</p>
                            ) : (
                              <div className="animate-aparecer">
                                <div className="flex flex-wrap gap-2">
                                  {d.map((dia) => (
                                    <span key={dia.id_detail} className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold ring-1 ${String(dia.day_type ?? "").startsWith("Medio") ? "bg-amber-50 text-amber-800 ring-amber-200" : "bg-white text-slate-700 ring-slate-200"}`}>
                                      <CalendarDays className="h-3.5 w-3.5 opacity-60" />
                                      {fechaDiaSemana(dia.fecha)}
                                      <span className="font-semibold opacity-70">
                                        {dia.hours || dia.minutes ? `${dia.hours ?? 0} h ${dia.minutes ? `${dia.minutes} min` : ""}` : String(dia.day_type ?? "").startsWith("Medio") ? "½ día" : `${numero(Number(dia.quantity ?? 1))} d`}
                                      </span>
                                    </span>
                                  ))}
                                </div>
                                {x.comentario && <p className="mt-3 rounded-xl bg-white p-3 text-xs text-slate-600 ring-1 ring-slate-100"><b>Comentario:</b> {x.comentario}</p>}
                                {x.resolucion && <p className="mt-2 text-xs text-slate-500">Resolución: <b>{x.resolucion}</b>{x.correo_aprobador ? ` · ${x.correo_aprobador}` : ""}</p>}
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

/* ================= Pestaña: Aprobadores ================= */
function Aprobadores({ id, pais, meta, empleados, onAviso }: { id: number; pais: CodigoPais; meta: Meta; empleados: Empleado[]; onAviso: (t: string) => void }) {
  const codigo = CODIGO_PAIS[pais];
  const m = meta.mapa;
  const [lista, setLista] = useState<Aprobador[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [app, setApp] = useState("");
  const [orden, setOrden] = useState("1");
  const [apps, setApps] = useState<AppAprob[]>(() => appsDefecto(pais));
  const [buscar, setBuscar] = useState("");
  const [aprobador, setAprobador] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [borrar, setBorrar] = useState<number | null>(null);

  const cargar = useCallback(async () => {
    setError("");
    try {
      setLista(await pedir<Aprobador[]>(`${API_URL}/empleados/${id}/aprobadores?pais=${codigo}`));
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setCargando(false);
    }
  }, [id, codigo]);

  useEffect(() => { cargar(); }, [cargar]);

  useEffect(() => {
    setApps(appsDefecto(pais));
    pedir<AppAprob[]>(`${API_URL}/empleados/apps-aprobacion?pais=${codigo}`)
      .then((r) => { if (r.length) setApps(r); })
      .catch(() => { /* se queda la lista de respaldo */ });
  }, [pais, codigo]);

  const candidatos = useMemo(() => {
    const q = buscar.trim().toLowerCase();
    return empleados
      .filter((e) => e.id_usuario !== id && esActivo(m.activo ? e[m.activo] : 1))
      .filter((e) => !q || valor(e, m.nombre).toLowerCase().includes(q) || valor(e, m.correo).toLowerCase().includes(q))
      .slice(0, 200);
  }, [empleados, buscar, id, m]);

  async function agregar(ev: FormEvent) {
    ev.preventDefault();
    if (!app || !aprobador) return setError("Selecciona la app y el aprobador.");
    setGuardando(true);
    setError("");
    try {
      await pedir(`${API_URL}/empleados/${id}/aprobadores`, {
        method: "POST",
        body: JSON.stringify({ pais: codigo, usuario: USUARIO, id_app: Number(app), orden: Number(orden), id_aprobador: Number(aprobador) }),
      });
      onAviso("Aprobador agregado");
      setAprobador("");
      setBuscar("");
      await cargar();
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setGuardando(false);
    }
  }

  async function quitar(ida: number) {
    try {
      await pedir(`${API_URL}/empleados/aprobadores/${ida}?pais=${codigo}`, { method: "DELETE" });
      onAviso("Aprobador quitado");
      setBorrar(null);
      await cargar();
    } catch (e) {
      setError(mensajeDe(e));
    }
  }

  const extras = [...new Map(lista.filter((a) => !apps.some((x) => x.id_app === a.id_app)).map((a) => [a.id_app, { id_app: a.id_app, nombre: a.app, nombre_es: a.app }])).values()];
  const porApp = [...apps, ...extras]
    .map((x) => ({ app: x.nombre_es, idApp: x.id_app, items: lista.filter((a) => a.id_app === x.id_app).sort((a, b) => a.orden - b.orden) }))
    .sort((a, b) => Number(b.items.length > 0) - Number(a.items.length > 0));
  const asignadas = porApp.filter((x) => x.items.length).length;

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm lg:p-6">
        <h2 className="mb-5 flex items-center gap-3 text-lg font-extrabold text-slate-800">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-loto-naranja/10 text-loto-naranja"><ShieldCheck className="h-5 w-5" /></span>
          Asignar aprobador
          <span className="ml-auto rounded-full bg-loto-azul/10 px-3 py-1 text-xs font-bold text-loto-azul">
            {asignadas} de {porApp.length} apps con aprobador
          </span>
        </h2>
        <form onSubmit={agregar} className="grid gap-4 lg:grid-cols-[1fr_110px_1fr_1.4fr_auto] lg:items-end">
          <div>
            <label htmlFor="a-app" className="mb-1.5 block text-sm font-semibold text-slate-600">App</label>
            <select id="a-app" value={app} onChange={(e) => setApp(e.target.value)} className={CAMPO}>
              <option value="">Seleccione la app...</option>
              {apps.map((a) => <option key={a.id_app} value={a.id_app}>{a.nombre_es}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="a-orden" className="mb-1.5 block text-sm font-semibold text-slate-600">Nivel</label>
            <select id="a-orden" value={orden} onChange={(e) => setOrden(e.target.value)} className={CAMPO}>
              {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}.º</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="a-buscar" className="mb-1.5 block text-sm font-semibold text-slate-600">Buscar aprobador</label>
            <input id="a-buscar" value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Nombre o correo..." className={CAMPO} />
          </div>
          <div>
            <label htmlFor="a-aprobador" className="mb-1.5 block text-sm font-semibold text-slate-600">Aprobador</label>
            <select id="a-aprobador" value={aprobador} onChange={(e) => setAprobador(e.target.value)} className={CAMPO}>
              <option value="">Seleccione al aprobador... ({candidatos.length})</option>
              {candidatos.map((e) => (
                <option key={e.id_usuario} value={e.id_usuario}>{valor(e, m.nombre)}{valor(e, m.puesto) ? ` — ${valor(e, m.puesto)}` : ""}</option>
              ))}
            </select>
          </div>
          <button type="submit" disabled={guardando} className={BOTON_PRIMARIO}>
            {guardando ? <Loader2 className="h-5 w-5 animate-spin" /> : <Plus className="h-5 w-5" />} Agregar
          </button>
        </form>
        {error && <div className="mt-4"><ErrorCaja texto={error} /></div>}
      </section>

      {cargando ? (
        <Cargando texto="Cargando aprobadores..." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {porApp.map(({ app: nombreApp, idApp, items }) => (
            <section key={idApp} className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="font-extrabold text-slate-800">{nombreApp}</h3>
                <span className={`rounded-full px-3 py-1 text-xs font-bold ${items.length ? "bg-loto-azul/10 text-loto-azul" : "bg-amber-50 text-amber-700"}`}>
                  {items.length ? `${items.length} aprobador${items.length > 1 ? "es" : ""}` : "Sin asignar"}
                </span>
              </div>
              {items.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-slate-200 p-4 text-center text-sm text-slate-400">Nadie aprueba esta app todavía.</p>
              ) : (
                <ul className="space-y-2">
                  {items.map((a) => (
                    <li key={a.id_registro} className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-loto-naranja text-xs font-extrabold text-white" title={`Nivel ${a.orden}`}>{a.orden}</span>
                      <Avatar nombre={a.aprobador ?? "?"} tam="xs" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-bold text-slate-800">{a.aprobador ?? a.correo ?? "Sin nombre"}</p>
                        <p className="truncate text-xs text-slate-500">{a.correo}</p>
                      </div>
                      {borrar === a.id_registro ? (
                        <div className="flex gap-1">
                          <button type="button" onClick={() => quitar(a.id_registro)} className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white">Quitar</button>
                          <button type="button" onClick={() => setBorrar(null)} className="rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-slate-600">No</button>
                        </div>
                      ) : (
                        <button type="button" onClick={() => setBorrar(a.id_registro)} aria-label="Quitar aprobador" className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-red-50 hover:text-red-600">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

/* ================= Pestaña: Historial ================= */
function Historial({ id, pais }: { id: number; pais: CodigoPais }) {
  const codigo = CODIGO_PAIS[pais];
  const [lista, setLista] = useState<Cambio[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");

  const cargar = useCallback(async () => {
    setError("");
    try {
      setLista(await pedir<Cambio[]>(`${API_URL}/empleados/${id}/historial?pais=${codigo}`));
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setCargando(false);
    }
  }, [id, codigo]);

  useEffect(() => { cargar(); }, [cargar]);

  if (cargando) return <Cargando texto="Cargando historial..." />;
  if (error) return <ErrorCaja texto={error} onReintentar={cargar} />;

  return (
    <section className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm lg:p-6">
      <h2 className="mb-6 flex items-center gap-3 text-lg font-extrabold text-slate-800">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-loto-naranja/10 text-loto-naranja"><History className="h-5 w-5" /></span>
        Historial de cambios
      </h2>
      {lista.length === 0 ? (
        <p className="py-8 text-center text-slate-500">Todavía no se ha modificado nada de este colaborador desde la nueva app.</p>
      ) : (
        <ol className="relative space-y-5 border-l-2 border-slate-100 pl-6">
          {lista.map((c) => (
            <li key={c.id_historial} className="relative">
              <span className="absolute -left-[33px] top-1 h-4 w-4 rounded-full border-4 border-white bg-loto-naranja shadow" />
              <p className="font-bold text-slate-800">{etiqueta(c.campo, pais)}</p>
              <p className="mt-1 text-sm">
                <span className="rounded-md bg-red-50 px-2 py-0.5 text-red-600 line-through">{c.valor_anterior || "vacío"}</span>
                <span className="mx-2 text-slate-400">→</span>
                <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">{c.valor_nuevo || "vacío"}</span>
              </p>
              <p className="mt-1 text-xs text-slate-400">{c.CreatedBy.split("@")[0]} · {fechaHora(c.Created)}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
