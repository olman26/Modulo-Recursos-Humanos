import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import {
  ArrowLeft,
  Award,
  BadgeCheck,
  Briefcase,
  Building2,
  Calculator,
  CalendarDays,
  ChevronRight,
  CircleAlert,
  Clock,
  Download,
  FileSpreadsheet,
  History,
  Hourglass,
  IdCard,
  Loader2,
  Mail,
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
type Resumen = {
  fuente: "balance" | "calculado"; actualizado: string | null;
  fecha_ingreso: string | null; fecha_calculo: string | null; acumulado: number;
  dias_tomados: number; dias_tomados_historial: number; horas_tomadas: number; saldo: number;
  dias_ganados_periodo: number; saldo_futuro: number; anios_servicio: number | null;
  dias_por_anio: number | null; proximo_aniversario: string | null;
  regla: string; horas_por_dia: number;
};
type RegistroVacacion = {
  id_vacacion: number; fecha_inicio: string; fecha_fin: string | null; dias: number; horas: number;
  comentario: string | null; Created: string; CreatedBy: string;
};
type Aprobador = { id_registro: number; pais: string; id_app: number; app: string; orden: number; id_aprobador: number | null; aprobador: string | null; correo: string | null; CreatedBy: string };
type AppAprob = { id_app: number; nombre: string; nombre_es: string };
type Solicitud = {
  id_solicitud: number; tipo: string | null; motivo: string | null; unidad: string | null; cantidad: number | null;
  estado: string | null; resolucion: string | null; fecha_solicitud: string | null; desde: string | null; hasta: string | null;
  dias_detalle: number | null; aprobador: string | null; comentario: string | null;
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
    area_correo: "Correo del jefe / área", identification: "Identificación", tax_number: DOC_FISCAL[pais],
    social_security_number: SEGURO_SOCIAL[pais], genero: "Género", gender: "Género", date_of_birth: "Fecha de nacimiento",
    marital_status: "Estado civil", active: "Estado", organization: "Grupo / Organización", head_office: "Oficina",
    id_posicion: "ID de posición", position: "Puesto", puesto: "Puesto", area: "Área", department: "Departamento",
    hire_date: "Fecha de ingreso", contract_date: "Fecha de contratación", contract_type: "Tipo de contrato",
    category: "Categoría", categoria: "Categoría", jornada: "Jornada", bank: "Banco", bank_account: "Cuenta bancaria",
    address: "Dirección", phone: "Teléfono", termination_date: "Fecha de egreso", nationality: "Nacionalidad",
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

const OPCIONES: Record<string, string[]> = {
  genero: ["Masculino", "Femenino"],
  gender: ["Masculino", "Femenino"],
  marital_status: ["Soltero/a", "Casado/a", "Unión Libre", "Divorciado/a", "Viudo/a"],
  organization: ["LOTO", "LOVEO", "Intercompany-CBN"],
};

const OCULTOS = ["id_usuario", "pais", "created", "createdby", "modified", "modifiedby"];

const GRUPOS: { titulo: string; icono: LucideIcon; prueba: RegExp }[] = [
  { titulo: "Datos laborales", icono: Briefcase, prueba: /cod_user|^name$|email|correo|organiz|area|depart|posit|puesto|posicion|boss|jefe|manager|supervis|office|oficina|active|hire|ingreso|admission|entry|contrat|contract|categor|jornada|overtime|extra|egreso|termination/ },
  { titulo: "Identificación y datos personales", icono: IdCard, prueba: /identif|tax|social|genero|gender|birth|nacim|marital|civil|nacional|dni|rtn|nit|ruc|ihss|isss|inss/ },
  { titulo: "Contacto y residencia", icono: Building2, prueba: /phone|tel|cel|address|direcc|resid|municip|city|ciudad|depto|contact|emerg/ },
];

function grupoDe(col: string) {
  const k = col.toLowerCase();
  const i = GRUPOS.findIndex((g) => g.prueba.test(k));
  return i === -1 ? GRUPOS.length : i;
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
        {pestana === "info" && <InfoEmpleado key={JSON.stringify(empleado)} meta={meta} empleado={empleado} pais={pais} onGuardado={onGuardado} />}
        {pestana === "vacaciones" && <Vacaciones id={empleado.id_usuario} pais={pais} />}
        {pestana === "aprobadores" && <Aprobadores id={empleado.id_usuario} pais={pais} meta={meta} empleados={empleados} onAviso={onAviso} />}
        {pestana === "historial" && <Historial id={empleado.id_usuario} pais={pais} />}
      </div>
    </div>
  );
}

/* ================= Pestaña: Información ================= */
function InfoEmpleado({ meta, empleado, pais, onGuardado }: { meta: Meta; empleado: Empleado; pais: CodigoPais; onGuardado: (e: Empleado) => void }) {
  const codigo = CODIGO_PAIS[pais];
  const m = meta.mapa;
  const visibles = useMemo(() => meta.columnas.filter((c) => !OCULTOS.includes(c.name.toLowerCase())), [meta]);

  const inicial = useMemo(() => {
    const o: Record<string, string> = {};
    for (const c of visibles) o[c.name] = aTextoCampo(c, empleado[c.name]);
    return o;
  }, [visibles, empleado]);

  const [valores, setValores] = useState(inicial);
  const [editando, setEditando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [areas, setAreas] = useState<Area[]>([]);
  const [departamentos, setDepartamentos] = useState<Departamento[]>([]);

  useEffect(() => {
    if (!m.area && !m.departamento) return;
    Promise.all([
      pedir<Area[]>(`${API_URL}/areas?pais=${codigo}`),
      pedir<Departamento[]>(`${API_URL}/departamentos?pais=${codigo}`),
    ]).then(([a, d]) => { setAreas(a); setDepartamentos(d); }).catch(() => undefined);
  }, [codigo, m.area, m.departamento]);

  const cambios = Object.keys(valores).filter((k) => valores[k] !== inicial[k]);

  function cancelar() {
    setValores(inicial);
    setEditando(false);
    setError("");
  }

  async function guardar(ev: FormEvent) {
    ev.preventDefault();
    if (m.nombre && !valores[m.nombre]?.trim()) return setError("El nombre completo es obligatorio.");
    if (cambios.length === 0) return setEditando(false);
    setGuardando(true);
    setError("");
    try {
      const cuerpo: Record<string, string> = {};
      for (const k of cambios) cuerpo[k] = valores[k];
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

  const poner = (col: string, v: string) => setValores((s) => ({ ...s, [col]: v }));

  // Área / departamento: listas desde Estructura Organizacional
  const colArea = visibles.find((c) => c.name === m.area);
  const colDepto = visibles.find((c) => c.name === m.departamento);
  const areaPorId = colArea && TIPOS_NUMERO.includes(colArea.type);
  const deptoPorId = colDepto && TIPOS_NUMERO.includes(colDepto.type);
  const areaElegida = areas.find((a) => (areaPorId ? String(a.id_area) : a.name) === valores[m.area ?? ""]);
  const deptosDeArea = departamentos.filter((d) => !areaElegida || d.id_area === areaElegida.id_area);

  function control(c: Columna) {
    const v = valores[c.name] ?? "";
    const k = c.name.toLowerCase();
    const bloqueado = !editando || !c.editable;
    const id = `campo-${c.name}`;

    if (c.name === m.activo) {
      const on = esActivo(v);
      const encendido = "1";
      const apagado = c.type === "bit" ? "0" : "2";
      return (
        <button
          id={id}
          type="button"
          role="switch"
          aria-checked={on}
          disabled={bloqueado}
          onClick={() => poner(c.name, on ? apagado : encendido)}
          className={`flex h-12 w-full items-center gap-3 rounded-2xl px-4 font-bold transition ${on ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-600"} disabled:cursor-default`}
        >
          <span className={`relative h-6 w-11 rounded-full transition ${on ? "bg-emerald-500" : "bg-slate-300"}`}>
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${on ? "left-[22px]" : "left-0.5"}`} />
          </span>
          {on ? "Activo" : "Inactivo"}
        </button>
      );
    }

    if (c.name === m.area && areas.length > 0) {
      const opciones = areas.map((a) => ({ v: areaPorId ? String(a.id_area) : a.name, t: a.name }));
      return (
        <select id={id} disabled={bloqueado} value={v} onChange={(e) => { poner(c.name, e.target.value); if (m.departamento) poner(m.departamento, ""); }} className={CAMPO}>
          <option value="">Seleccionar...</option>
          {v && !opciones.some((o) => o.v === v) && <option value={v}>{v}</option>}
          {opciones.map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}
        </select>
      );
    }

    if (c.name === m.departamento && departamentos.length > 0) {
      const opciones = deptosDeArea.map((d) => ({ v: deptoPorId ? String(d.id_department) : d.name, t: d.name }));
      return (
        <select id={id} disabled={bloqueado} value={v} onChange={(e) => poner(c.name, e.target.value)} className={CAMPO}>
          <option value="">Seleccionar...</option>
          {v && !opciones.some((o) => o.v === v) && <option value={v}>{v}</option>}
          {opciones.map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}
        </select>
      );
    }

    if (OPCIONES[k]) {
      return (
        <select id={id} disabled={bloqueado} value={v} onChange={(e) => poner(c.name, e.target.value)} className={CAMPO}>
          <option value="">Seleccionar...</option>
          {v && !OPCIONES[k].includes(v) && <option value={v}>{v}</option>}
          {OPCIONES[k].map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      );
    }

    if (c.type === "bit") {
      const on = v === "1";
      return (
        <button
          id={id}
          type="button"
          role="switch"
          aria-checked={on}
          disabled={bloqueado}
          onClick={() => poner(c.name, on ? "0" : "1")}
          className="flex h-12 w-full items-center gap-3 rounded-2xl bg-slate-100 px-4 font-bold text-slate-700 disabled:cursor-default disabled:bg-slate-50"
        >
          <span className={`relative h-6 w-11 rounded-full transition ${on ? "bg-loto-azul" : "bg-slate-300"}`}>
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${on ? "left-[22px]" : "left-0.5"}`} />
          </span>
          {on ? "Sí" : "No"}
        </button>
      );
    }

    if (TIPOS_FECHA.includes(c.type))
      return <input id={id} type="date" disabled={bloqueado} value={v} onChange={(e) => poner(c.name, e.target.value)} className={CAMPO} />;

    if (TIPOS_NUMERO.includes(c.type))
      return <input id={id} type="number" step="any" disabled={bloqueado} value={v} onChange={(e) => poner(c.name, e.target.value)} className={CAMPO} />;

    if (c.maxLength === -1 || (c.maxLength ?? 0) > 300)
      return (
        <textarea
          id={id}
          disabled={bloqueado}
          value={v}
          onChange={(e) => poner(c.name, e.target.value)}
          rows={3}
          className={`${CAMPO} h-auto min-h-[96px] py-3`}
        />
      );

    return (
      <input
        id={id}
        type={k.includes("email") || k.includes("correo") ? "email" : "text"}
        disabled={bloqueado}
        value={v}
        maxLength={c.maxLength && c.maxLength > 0 ? c.maxLength : undefined}
        onChange={(e) => poner(c.name, e.target.value)}
        className={CAMPO}
      />
    );
  }

  const grupos = GRUPOS.map((g, i) => ({ ...g, columnas: visibles.filter((c) => grupoDe(c.name) === i) }));
  grupos.push({ titulo: "Otros datos", icono: Sparkles, prueba: /$^/, columnas: visibles.filter((c) => grupoDe(c.name) === GRUPOS.length) });

  return (
    <form onSubmit={guardar} className="space-y-6">
      <div className="flex flex-col gap-3 rounded-3xl border border-slate-100 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-500">
          {editando
            ? cambios.length === 0 ? "Modo edición: cambia lo que necesites." : `${cambios.length} ${cambios.length === 1 ? "campo modificado" : "campos modificados"}`
            : "Pulsa «Modificar» para editar la información del colaborador."}
        </p>
        <div className="flex gap-2">
          {editando ? (
            <>
              <button type="button" onClick={cancelar} className="flex h-12 items-center gap-2 rounded-2xl bg-slate-100 px-5 font-bold text-slate-600 hover:bg-slate-200">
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

      {grupos.filter((g) => g.columnas.length > 0).map(({ titulo, icono: Icono, columnas }) => (
        <section key={titulo} className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm lg:p-6">
          <h2 className="mb-5 flex items-center gap-3 text-lg font-extrabold text-slate-800">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-loto-naranja/10 text-loto-naranja"><Icono className="h-5 w-5" /></span>
            {titulo}
          </h2>
          <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {columnas.map((c) => (
              <div key={c.name} className={c.maxLength === -1 || (c.maxLength ?? 0) > 300 ? "md:col-span-2 2xl:col-span-3" : ""}>
                <label htmlFor={`campo-${c.name}`} className="mb-1.5 flex items-center gap-2 text-sm font-semibold text-slate-600">
                  {etiqueta(c.name, pais)}
                  {valores[c.name] !== inicial[c.name] && <span className="h-2 w-2 rounded-full bg-loto-naranja" title="Modificado" />}
                </label>
                {control(c)}
              </div>
            ))}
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
  const [exportando, setExportando] = useState(false);

  const cargar = useCallback(async () => {
    setError("");
    try {
      const r = await pedir<{ resumen: Resumen; registros: RegistroVacacion[] }>(`${API_URL}/empleados/${id}/vacaciones?pais=${codigo}`);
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
    pedir<Solicitud[]>(`${API_URL}/empleados/${id}/solicitudes`)
      .then(setSolicitudes)
      .catch((e) => { setErrorSol(mensajeDe(e)); setSolicitudes([]); });
  }, [id]);

  async function exportarSolicitudes() {
    setExportando(true);
    setErrorSol("");
    try {
      await descargarExcel(`${API_URL}/empleados/${id}/solicitudes/exportar`, "Solicitudes.xlsx");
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

  return (
    <div className="space-y-6">
      {error && <ErrorCaja texto={error} />}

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
              <span className={`rounded-full px-3 py-1 text-xs font-bold ${resumen.fuente === "balance" ? "bg-emerald-400/20 text-emerald-200" : "bg-amber-400/20 text-amber-200"}`}>
                {resumen.fuente === "balance" ? `Balance oficial · ${fechaHora(resumen.actualizado)}` : "Calculado con la ley del país"}
              </span>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[
                { t: "Días tomados", v: resumen.dias_tomados, i: CalendarDays, d: resumen.dias_tomados_historial ? `${numero(resumen.dias_tomados_historial)} en historial` : "desde el ingreso" },
                { t: "Saldo días", v: resumen.saldo, i: TreePalm, d: porAnio ? `le tocan ${porAnio} días este año` : "disponibles hoy", resaltar: true },
                { t: "Horas tomadas", v: resumen.horas_tomadas, i: Clock, d: `≈ ${numero(resumen.horas_tomadas / resumen.horas_por_dia)} días de ${resumen.horas_por_dia} h` },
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

            <div className="mt-5">
              <div className="mb-1.5 flex justify-between text-xs font-semibold text-white/75">
                <span>Ha usado {usado.toFixed(0)} % de los {numero(resumen.acumulado)} días ganados</span>
                <span>Ingreso: {fechaCorta(resumen.fecha_ingreso)}</span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-white/15">
                <div className="h-full rounded-full bg-gradient-to-r from-amber-300 to-loto-naranja transition-all duration-1000" style={{ width: `${usado}%` }} />
              </div>
            </div>
          </div>
        </div>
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
              <button
                key={a.texto}
                type="button"
                onClick={() => elegirAtajo(a.fecha)}
                className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${fechaFutura === a.fecha ? "bg-loto-azul text-white shadow-md" : "bg-slate-100 text-slate-600 hover:bg-loto-azul/10 hover:text-loto-azul"}`}
              >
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
              <div className="animate-aparecer grid gap-4 rounded-3xl bg-gradient-to-br from-emerald-500 to-teal-600 p-5 text-white shadow-xl shadow-emerald-500/25 sm:grid-cols-[1fr_auto] sm:items-center">
                <div>
                  <p className="text-sm font-semibold text-white/80">Días calculados a futuro · al {fechaCorta(futuro.fecha_calculo)}</p>
                  <p className="mt-1 text-5xl font-black tabular-nums"><Contador valor={futuro.saldo_futuro} /> <span className="text-xl font-bold">días</span></p>
                </div>
                <div className="flex gap-3 sm:flex-col">
                  <span className="rounded-2xl bg-white/15 px-4 py-2 text-sm font-bold">+{numero(futuro.dias_ganados_periodo)} días ganados</span>
                  <span className="rounded-2xl bg-white/15 px-4 py-2 text-sm font-bold">≈ {numero(futuro.saldo_futuro * futuro.horas_por_dia)} horas</span>
                </div>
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
              { t: "Años de servicio", v: resumen.anios_servicio === null ? "—" : `${numero(resumen.anios_servicio)} años`, i: Hourglass },
              { t: "Días por año (ley)", v: porAnio ? `${porAnio} días` : "—", i: TrendingUp },
              { t: "Próximo aniversario", v: fechaCorta(resumen.proximo_aniversario), i: CalendarDays },
              { t: "Días ganados acumulados", v: `${numero(resumen.acumulado)} días`, i: Sparkles },
            ].map(({ t, v, i: Icono }) => (
              <div key={t} className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-loto-azul shadow-sm"><Icono className="h-4 w-4" /></span>
                <span className="flex-1 text-sm text-slate-500">{t}</span>
                <span className="font-extrabold text-slate-800">{v}</span>
              </div>
            ))}
          </div>
          <p className="mt-4 rounded-2xl bg-loto-azul/5 p-3 text-xs leading-relaxed text-slate-500">{resumen.regla}</p>
        </section>
      </div>

      {/* ===== Solicitudes del colaborador ===== */}
      <section className="overflow-hidden rounded-3xl border border-slate-100 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 lg:flex-row lg:items-center">
          <div className="flex items-center gap-2">
            <span className="h-5 w-1.5 rounded-full bg-gradient-to-b from-loto-azul to-loto-naranja" />
            <h2 className="font-extrabold text-slate-800">Solicitudes del colaborador</h2>
            {solicitudes && <span className="rounded-full bg-loto-azul/10 px-2.5 py-0.5 text-xs font-bold text-loto-azul">{solicitudes.length}</span>}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 lg:ml-auto">
            {["", ...ESTADOS_SOLICITUD].map((e) => (
              <button
                key={e || "todas"}
                type="button"
                aria-pressed={filtroSol === e}
                onClick={() => setFiltroSol(e)}
                className={`rounded-full px-3 py-1 text-xs font-bold transition ${filtroSol === e ? "bg-loto-azul text-white shadow" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
              >
                {e || "Todas"}{solicitudes ? ` (${solicitudes.filter((x) => !e || x.estado === e).length})` : ""}
              </button>
            ))}
            <button type="button" onClick={exportarSolicitudes} disabled={exportando || !solicitudes?.length} className="ml-1 inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-md shadow-emerald-600/25 transition hover:bg-emerald-700 disabled:opacity-50">
              {exportando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileSpreadsheet className="h-3.5 w-3.5" />} Exportar Excel
            </button>
          </div>
        </div>
        {errorSol && <div className="p-4"><ErrorCaja texto={errorSol} /></div>}
        {solicitudes === null ? (
          <Cargando texto="Cargando solicitudes..." />
        ) : solicitudes.length === 0 ? (
          !errorSol && <p className="py-10 text-center text-sm text-slate-500">Este colaborador no tiene solicitudes.</p>
        ) : (
          <div className="max-h-[480px] overflow-auto">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 bg-slate-50/95 text-[11px] uppercase tracking-wider text-slate-500 backdrop-blur">
                <tr>
                  <th scope="col" className="px-5 py-2.5">Fechas</th>
                  <th scope="col" className="px-3 py-2.5">Tipo · Motivo</th>
                  <th scope="col" className="px-3 py-2.5 text-right">Cantidad</th>
                  <th scope="col" className="px-3 py-2.5">Estado</th>
                  <th scope="col" className="hidden px-3 py-2.5 lg:table-cell">Aprobador</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {solicitudes.filter((x) => !filtroSol || x.estado === filtroSol).map((x) => (
                  <tr key={x.id_solicitud} className="transition hover:bg-slate-50">
                    <td className="px-5 py-2.5">
                      <p className="font-bold text-slate-800">
                        {x.desde ? fechaCorta(x.desde) : fechaCorta(x.fecha_solicitud)}
                        {x.hasta && x.hasta !== x.desde ? ` → ${fechaCorta(x.hasta)}` : ""}
                      </p>
                      <p className="text-xs text-slate-400">Solicitada el {fechaCorta(x.fecha_solicitud)}</p>
                    </td>
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-slate-700">{x.tipo ?? "—"}</p>
                      <p className="max-w-[260px] truncate text-xs text-slate-500" title={x.comentario ?? ""}>{x.motivo ?? ""}{x.comentario ? ` · ${x.comentario}` : ""}</p>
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
                ))}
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
