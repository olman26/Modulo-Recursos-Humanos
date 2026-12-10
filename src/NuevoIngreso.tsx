import { useState } from "react";
import type { ReactNode, FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  User, Briefcase, Wallet, Gift, ClipboardCheck, Check, ChevronLeft, ChevronRight, ChevronDown,
  Save, Hash, Mail, Fingerprint, Calendar, Building2, MapPin, Clock, Home, ShieldCheck, Car,
  CheckCircle2, AlertTriangle, UserPlus, Landmark,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { PAISES, usePais } from "./PaisContext";
import type { PaisCode } from "./PaisContext";
import Bandera from "./Bandera";

// En tu PC usa el puerto 3002; en Azure usa el mismo sitio
const API_URL = import.meta.env.DEV ? "http://localhost:3002/api/usuarios" : "/api/usuarios";
const CREADO_POR = "omartinez@loto.hn";

// Lo que se guarda en la columna "pais"
const CODIGO_PAIS: Record<PaisCode, string> = { HN: "HN", SV: "SV", NI: "NIC", LV: "LV" };

const DOCUMENTOS: Record<PaisCode, { id: string; fiscal: string; social: string }> = {
  HN: { id: "DNI", fiscal: "RTN", social: "IHSS" },
  SV: { id: "DUI", fiscal: "NIT", social: "ISSS" },
  NI: { id: "Cédula", fiscal: "RUC", social: "INSS" },
  LV: { id: "DNI", fiscal: "RTN", social: "IHSS" },
};

const OFICINAS: Record<PaisCode, string[]> = {
  HN: ["Oficina TGU", "Oficina SPS", "Lotocentro La Ceiba", "Kiosco Mega Plaza SPS"],
  SV: ["Oficina San Salvador", "Oficina Santa Ana"],
  NI: ["Oficina Managua", "Oficina León"],
  LV: ["Oficina TGU", "Oficina SPS"],
};

const BANCOS: Record<PaisCode, string[]> = {
  HN: ["FICOHSA", "BAC Credomatic", "Banco Atlántida", "Banpaís", "Banco Occidente"],
  SV: ["Banco Agrícola", "Banco Cuscatlán", "BAC Credomatic", "Davivienda"],
  NI: ["BANPRO", "LAFISE Bancentro", "BAC Credomatic", "Ficohsa Nicaragua"],
  LV: ["FICOHSA", "BAC Credomatic", "Banco Atlántida", "Banpaís", "Banco Occidente"],
};

const TIPOS_CONTRATO = ["Contrato indefinido", "Contrato temporal", "Externo", "Pasantía/Práctica profesional"];
const ESTADOS_CIVILES = ["Soltero/a", "Casado/a", "Unión Libre", "Divorciado/a", "Viudo/a"];
const GENEROS = ["Femenino", "Masculino"];
const ORGANIZACIONES = ["LOTO", "LOVEO", "Intercompany-CBN"];
const VEHICULOS = ["Automóvil", "Motocicleta", "Pick-up"];
const COMBUSTIBLES = ["Gasolina regular", "Gasolina súper", "Diésel"];

// Nombres = columnas de [user].usuarios_regional
const VACIO = {
  cod_user: "", name: "", email: "", identification: "", tax_number: "", social_security_number: "",
  date_of_birth: "", marital_status: "", genero: "",
  admission_date: "", contract_date: "", contract_type: "", organization: "", head_office: "",
  area: "", department: "", position: "", immediate_boss: "", area_correo: "", category: "", workday: "",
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
  "w-full rounded-xl border border-transparent bg-slate-100/80 py-3 pr-4 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 hover:bg-slate-100 focus:border-loto-azul focus:bg-white focus:ring-4 focus:ring-loto-azul/10";

function Campo({ id, label, obligatorio, error, icon: Icon, ancho, children }: {
  id: string; label: string; obligatorio?: boolean; error?: string; icon?: LucideIcon; ancho?: boolean; children: ReactNode;
}) {
  return (
    <div className={ancho ? "sm:col-span-2" : ""}>
      <label htmlFor={id} className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
        {label} {obligatorio && <span className="text-loto-naranja-oscuro">*</span>}
      </label>
      <div className="relative">
        {Icon && <Icon size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />}
        {children}
      </div>
      {error && (
        <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-red-600">
          <AlertTriangle size={12} /> {error}
        </p>
      )}
    </div>
  );
}

export default function NuevoIngreso() {
  const { pais } = usePais();
  const [f, setF] = useState<Formulario>(VACIO);
  const [paso, setPaso] = useState(0);
  const [maxPaso, setMaxPaso] = useState(0);
  const [errores, setErrores] = useState<Partial<Record<CampoTexto, string>>>({});
  const [guardando, setGuardando] = useState(false);
  const [errorGuardar, setErrorGuardar] = useState("");
  const [registrado, setRegistrado] = useState<{ id: number; nombre: string } | null>(null);
  const doc = DOCUMENTOS[pais];

  const set = <K extends keyof Formulario>(k: K, v: Formulario[K]) => {
    setF((p) => ({ ...p, [k]: v }));
    setErrores((e) => ({ ...e, [k]: undefined }));
  };

  const pad = (icon?: LucideIcon) => (icon ? "pl-10" : "pl-4");

  const texto = (k: CampoTexto, label: string, o: { tipo?: string; icon?: LucideIcon; obligatorio?: boolean; ancho?: boolean; placeholder?: string } = {}) => (
    <Campo id={k} label={label} obligatorio={o.obligatorio} error={errores[k]} icon={o.icon} ancho={o.ancho}>
      <input
        id={k} type={o.tipo ?? "text"} value={f[k]} placeholder={o.placeholder}
        onChange={(e) => set(k, e.target.value)}
        className={`${claseInput} ${pad(o.icon)} ${errores[k] ? "border-red-400 bg-red-50/50" : ""}`}
      />
    </Campo>
  );

  const lista = (k: CampoTexto, label: string, opciones: string[], o: { icon?: LucideIcon; obligatorio?: boolean } = {}) => (
    <Campo id={k} label={label} obligatorio={o.obligatorio} error={errores[k]} icon={o.icon}>
      <select id={k} value={f[k]} onChange={(e) => set(k, e.target.value)} className={`${claseInput} ${pad(o.icon)} appearance-none pr-10`}>
        <option value="">Seleccionar…</option>
        {opciones.map((op) => <option key={op} value={op}>{op}</option>)}
      </select>
      <ChevronDown size={16} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
    </Campo>
  );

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
      if (!resp.ok) throw new Error(data.error ?? `Error ${resp.status}`);
      setRegistrado({ id: data.id_usuario, nombre: f.name });
    } catch (err) {
      setErrorGuardar(err instanceof Error ? err.message : "Error desconocido");
    } finally {
      setGuardando(false);
    }
  }

  function nuevoRegistro() {
    setF(VACIO); setPaso(0); setMaxPaso(0); setErrores({}); setErrorGuardar(""); setRegistrado(null);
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

  const resumen: [string, [string, string][]][] = [
    ["Colaborador", [["Código", f.cod_user], ["Nombre", f.name], ["Correo", f.email], [doc.id, f.identification], [doc.fiscal, f.tax_number], [doc.social, f.social_security_number], ["Nacimiento", f.date_of_birth], ["Estado civil", f.marital_status], ["Género", f.genero]]],
    ["Puesto", [["Ingreso", f.admission_date], ["Contratación", f.contract_date], ["Contrato", f.contract_type], ["Organización", f.organization], ["Oficina", f.head_office], ["Área", f.area], ["Departamento", f.department], ["Puesto", f.position], ["Jefe", f.immediate_boss], ["Correo jefe/área", f.area_correo], ["Categoría", f.category], ["Jornada", f.workday]]],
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

        <div className="flex-1 px-8 py-7">
          {paso === 0 && (
            <div className="grid gap-5 sm:grid-cols-2">
              {texto("cod_user", "Código de empleado", { icon: Hash, obligatorio: true })}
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
            <div className="grid gap-5 sm:grid-cols-2">
              {texto("admission_date", "Fecha de ingreso", { tipo: "date", icon: Calendar, obligatorio: true })}
              {texto("contract_date", "Fecha de contratación", { tipo: "date", icon: Calendar })}
              {lista("contract_type", "Tipo de contrato", TIPOS_CONTRATO)}
              {lista("organization", "Organización", ORGANIZACIONES, { icon: Building2 })}
              {texto("area", "Área", { obligatorio: true })}
              {texto("department", "Departamento", { obligatorio: true })}
              {texto("position", "Puesto", { icon: Briefcase, obligatorio: true })}
              {texto("immediate_boss", "Jefe inmediato", { icon: User, obligatorio: true })}
              {texto("area_correo", "Correo del jefe / área", { tipo: "email", icon: Mail })}
              {lista("head_office", "Oficina", OFICINAS[pais], { icon: MapPin })}
              {texto("category", "Categoría")}
              {texto("workday", "Jornada", { icon: Clock })}
            </div>
          )}

          {paso === 2 && (
            <div className="grid gap-5 sm:grid-cols-2">
              {lista("bank", "Banco", BANCOS[pais], { icon: Landmark })}
              {texto("bankaccount", "Cuenta bancaria", { icon: Hash })}
              {texto("department_geographic", "Departamento de residencia", { icon: MapPin })}
              {texto("municipality", "Municipio", { icon: MapPin })}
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
              <Save size={18} /> {guardando ? "Guardando…" : "Guardar colaborador"}
            </button>
          )}
        </footer>
      </section>
    </form>
  );
}