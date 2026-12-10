import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import {
  AlertTriangle,
  Briefcase,
  Building2,
  CheckCircle2,
  Clock,
  Layers,
  Loader2,
  Network,
  Pencil,
  Plus,
  Search,
  Trash2,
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

/* ================= Tipos ================= */
type Auditoria = { Created: string; CreatedBy: string; Modified: string | null; ModifiedBy: string | null };
type Area = Auditoria & { id_area: number; pais: string; name: string; total_departamentos: number };
type Departamento = Auditoria & {
  id_department: number;
  pais: string;
  id_area: number;
  area_name: string | null;
  name: string;
  total_posiciones: number;
};
type Posicion = {
  position_id: number;
  country: string;
  id_area: number | null;
  id_department: number | null;
  area: string | null;
  department: string | null;
  name_position: string;
  status_position: number | boolean | null;
  created_at: string | null;
  created_by: string | null;
  modified_at: string | null;
  modified_by: string | null;
};
type Vista = "areas" | "departamentos" | "posiciones";
type Modal =
  | { tipo: "areas"; item?: Area }
  | { tipo: "departamentos"; item?: Departamento }
  | { tipo: "posiciones"; item?: Posicion };
type Eliminar = { tipo: Vista; id: number; nombre: string };
type DatosFormulario = { name: string; id_area: number | ""; id_department: number | ""; activo: boolean };

const TEXTOS = {
  areas: {
    singular: "Área", el: "el área", nuevo: "Nueva área", creado: "Área creada",
    actualizado: "Área actualizada", eliminado: "Área eliminada", ejemplo: "Ej. Tecnología",
    buscar: "Buscar área...",
  },
  departamentos: {
    singular: "Departamento", el: "el departamento", nuevo: "Nuevo departamento", creado: "Departamento creado",
    actualizado: "Departamento actualizado", eliminado: "Departamento eliminado", ejemplo: "Ej. Desarrollo",
    buscar: "Buscar departamento o área...",
  },
  posiciones: {
    singular: "Posición", el: "la posición", nuevo: "Nueva posición", creado: "Posición creada",
    actualizado: "Posición actualizada", eliminado: "Posición eliminada", ejemplo: "Ej. Analista Programador",
    buscar: "Buscar posición, departamento o área...",
  },
} as const;

const ICONOS: Record<Vista, LucideIcon> = { areas: Layers, departamentos: Building2, posiciones: Briefcase };
const estaActiva = (p: Posicion) => p.status_position === null || Number(p.status_position) === 1;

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

function formatoFecha(valor: string | null) {
  if (!valor) return "—";
  return new Date(valor).toLocaleString("es-HN", {
    day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

const usuarioCorto = (u: string | null) => (u ? u.split("@")[0] : "—");
const idDe = (m: Modal) =>
  m.tipo === "areas" ? m.item?.id_area : m.tipo === "departamentos" ? m.item?.id_department : m.item?.position_id;

const CAMPO =
  "h-12 w-full rounded-2xl border-2 border-transparent bg-slate-100 px-4 text-slate-800 outline-none transition focus:border-loto-azul focus:bg-white";

/* ================= Pantalla ================= */
export default function EstructuraOrganizacional() {
  const { pais } = usePais();
  const codigo = CODIGO_PAIS[pais];

  const [vista, setVista] = useState<Vista>("areas");
  const [areas, setAreas] = useState<Area[]>([]);
  const [departamentos, setDepartamentos] = useState<Departamento[]>([]);
  const [posiciones, setPosiciones] = useState<Posicion[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [filtroArea, setFiltroArea] = useState<number | "">("");
  const [filtroDepto, setFiltroDepto] = useState<number | "">("");
  const [modal, setModal] = useState<Modal | null>(null);
  const [aEliminar, setAEliminar] = useState<Eliminar | null>(null);
  const [aviso, setAviso] = useState("");

  const cargar = useCallback(
    async (silencioso = false) => {
      if (!silencioso) setCargando(true);
      setError("");
      try {
        const [a, d, p] = await Promise.all([
          pedir<Area[]>(`${API_URL}/areas?pais=${codigo}`),
          pedir<Departamento[]>(`${API_URL}/departamentos?pais=${codigo}`),
          pedir<Posicion[]>(`${API_URL}/posiciones?pais=${codigo}`),
        ]);
        setAreas(a);
        setDepartamentos(d);
        setPosiciones(p);
      } catch (e) {
        setError(e instanceof Error ? e.message : "No se pudo cargar la información.");
      } finally {
        setCargando(false);
      }
    },
    [codigo]
  );

  useEffect(() => {
    setBusqueda("");
    setFiltroArea("");
    setFiltroDepto("");
    cargar();
  }, [cargar]);

  useEffect(() => {
    if (!aviso) return;
    const t = window.setTimeout(() => setAviso(""), 3500);
    return () => window.clearTimeout(t);
  }, [aviso]);

  const texto = busqueda.trim().toLowerCase();
  const areasFiltradas = useMemo(() => areas.filter((a) => a.name.toLowerCase().includes(texto)), [areas, texto]);
  const departamentosFiltrados = useMemo(
    () =>
      departamentos.filter((d) => {
        const coincide =
          !texto || d.name.toLowerCase().includes(texto) || (d.area_name ?? "").toLowerCase().includes(texto);
        return coincide && (filtroArea === "" || d.id_area === filtroArea);
      }),
    [departamentos, texto, filtroArea]
  );
  const posicionesFiltradas = useMemo(
    () =>
      posiciones.filter((p) => {
        const coincide =
          !texto ||
          p.name_position.toLowerCase().includes(texto) ||
          (p.department ?? "").toLowerCase().includes(texto) ||
          (p.area ?? "").toLowerCase().includes(texto);
        return (
          coincide &&
          (filtroArea === "" || p.id_area === filtroArea) &&
          (filtroDepto === "" || p.id_department === filtroDepto)
        );
      }),
    [posiciones, texto, filtroArea, filtroDepto]
  );
  const deptosDelFiltro = useMemo(
    () => departamentos.filter((d) => filtroArea === "" || d.id_area === filtroArea),
    [departamentos, filtroArea]
  );

  function cambiarVista(v: Vista) {
    setVista(v);
    setBusqueda("");
    setFiltroArea("");
    setFiltroDepto("");
  }

  function verPosiciones(d: Departamento) {
    setVista("posiciones");
    setBusqueda("");
    setFiltroArea(d.id_area);
    setFiltroDepto(d.id_department);
  }

  async function guardar(datos: DatosFormulario) {
    if (!modal) return;
    const id = idDe(modal);
    const cuerpo =
      modal.tipo === "posiciones"
        ? { pais: codigo, name: datos.name, id_department: datos.id_department, activo: datos.activo, usuario: USUARIO }
        : modal.tipo === "departamentos"
          ? { pais: codigo, name: datos.name, id_area: datos.id_area, usuario: USUARIO }
          : { pais: codigo, name: datos.name, usuario: USUARIO };

    await pedir(`${API_URL}/${modal.tipo}${id ? `/${id}` : ""}`, {
      method: id ? "PUT" : "POST",
      body: JSON.stringify(cuerpo),
    });

    setAviso(`${id ? TEXTOS[modal.tipo].actualizado : TEXTOS[modal.tipo].creado} correctamente`);
    setModal(null);
    await cargar(true);
  }

  async function eliminar() {
    if (!aEliminar) return;
    await pedir(`${API_URL}/${aEliminar.tipo}/${aEliminar.id}?pais=${codigo}`, { method: "DELETE" });
    setAviso(TEXTOS[aEliminar.tipo].eliminado);
    setAEliminar(null);
    await cargar(true);
  }

  const sinAreas = areas.length === 0;
  const sinDeptos = departamentos.length === 0;
  const bloquearNuevo = (vista === "departamentos" && sinAreas) || (vista === "posiciones" && sinDeptos);

  const PESTANAS: { valor: Vista; etiqueta: string; total: number }[] = [
    { valor: "areas", etiqueta: "Áreas", total: areas.length },
    { valor: "departamentos", etiqueta: "Departamentos", total: departamentos.length },
    { valor: "posiciones", etiqueta: "Posiciones", total: posiciones.length },
  ];

  return (
    <div className="space-y-6 p-4 sm:p-6 lg:p-8">
      {/* ---------- Encabezado ---------- */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-loto-azul to-loto-azul-oscuro p-6 text-white shadow-xl shadow-loto-azul/20 lg:p-8">
        <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute -bottom-24 right-48 h-56 w-56 rounded-full bg-loto-naranja/25 blur-3xl" />

        <div className="relative flex flex-col gap-6 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-bold uppercase tracking-[0.2em]">
              <Network className="h-4 w-4" /> Estructura organizacional
            </span>
            <h1 className="mt-4 text-3xl font-extrabold lg:text-4xl">Áreas, departamentos y posiciones</h1>
            <p className="mt-2 max-w-xl text-white/75">
              Así está organizada la empresa en <strong className="text-white">{NOMBRE_PAIS[pais]}</strong>. Lo que
              agregues aquí se guarda solo para este país.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 sm:gap-4">
            <Indicador icono={Layers} valor={areas.length} etiqueta="Áreas" />
            <Indicador icono={Building2} valor={departamentos.length} etiqueta="Departamentos" />
            <Indicador icono={Briefcase} valor={posiciones.length} etiqueta="Posiciones" />
          </div>
        </div>
      </section>

      {/* ---------- Barra de herramientas ---------- */}
      <section className="flex flex-col gap-3 rounded-3xl border border-slate-100 bg-white p-3 shadow-sm lg:flex-row lg:items-center">
        <div role="tablist" aria-label="Tipo de registro" className="flex shrink-0 rounded-2xl bg-slate-100 p-1">
          {PESTANAS.map(({ valor, etiqueta, total }) => {
            const activo = vista === valor;
            return (
              <button
                key={valor}
                role="tab"
                aria-selected={activo}
                onClick={() => cambiarVista(valor)}
                className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold transition ${
                  activo ? "bg-white text-loto-azul shadow" : "text-slate-500 hover:text-slate-700"
                }`}
              >
                {etiqueta}
                <span
                  className={`rounded-full px-2 py-0.5 text-xs ${
                    activo ? "bg-loto-naranja text-white" : "bg-slate-200 text-slate-500"
                  }`}
                >
                  {total}
                </span>
              </button>
            );
          })}
        </div>

        <label className="relative flex-1">
          <span className="sr-only">Buscar</span>
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
          <input
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder={TEXTOS[vista].buscar}
            className={`${CAMPO} pl-12`}
          />
        </label>

        {vista !== "areas" && (
          <label className="lg:w-56">
            <span className="sr-only">Filtrar por área</span>
            <select
              value={filtroArea}
              onChange={(e) => {
                setFiltroArea(e.target.value ? Number(e.target.value) : "");
                setFiltroDepto("");
              }}
              className={CAMPO}
            >
              <option value="">Todas las áreas</option>
              {areas.map((a) => (
                <option key={a.id_area} value={a.id_area}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
        )}

        {vista === "posiciones" && (
          <label className="lg:w-56">
            <span className="sr-only">Filtrar por departamento</span>
            <select
              value={filtroDepto}
              onChange={(e) => setFiltroDepto(e.target.value ? Number(e.target.value) : "")}
              className={CAMPO}
            >
              <option value="">Todos los departamentos</option>
              {deptosDelFiltro.map((d) => (
                <option key={d.id_department} value={d.id_department}>
                  {d.name}
                  {filtroArea === "" && d.area_name ? ` · ${d.area_name}` : ""}
                </option>
              ))}
            </select>
          </label>
        )}

        <button
          onClick={() => setModal({ tipo: vista })}
          disabled={bloquearNuevo}
          title={bloquearNuevo ? (vista === "posiciones" ? "Primero crea un departamento" : "Primero crea un área") : undefined}
          className="flex h-12 shrink-0 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-loto-naranja to-loto-naranja-oscuro px-6 font-bold text-white shadow-lg shadow-loto-naranja/30 transition hover:-translate-y-0.5 hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0"
        >
          <Plus className="h-5 w-5" />
          {TEXTOS[vista].nuevo}
        </button>
      </section>

      {/* ---------- Error ---------- */}
      {error && (
        <div className="flex flex-col gap-3 rounded-3xl border border-red-100 bg-red-50 p-5 text-red-700 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <AlertTriangle className="h-6 w-6 shrink-0" />
            <p className="font-medium">{error}</p>
          </div>
          <button
            onClick={() => cargar()}
            className="rounded-xl bg-white px-4 py-2 text-sm font-bold text-red-700 shadow-sm hover:bg-red-100"
          >
            Reintentar
          </button>
        </div>
      )}

      {/* ---------- Contenido ---------- */}
      {cargando ? (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-48 animate-pulse rounded-3xl bg-white shadow-sm" />
          ))}
        </div>
      ) : vista === "areas" ? (
        areasFiltradas.length === 0 ? (
          <Vacio
            icono={Layers}
            titulo={busqueda ? "No hay áreas con ese nombre" : "Aún no hay áreas"}
            texto={busqueda ? "Prueba con otra palabra." : "Crea la primera con el botón «Nueva área»."}
          />
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {areasFiltradas.map((a) => (
              <article
                key={a.id_area}
                className="group flex flex-col rounded-3xl border border-slate-100 bg-white p-5 shadow-sm transition hover:-translate-y-1 hover:shadow-xl hover:shadow-loto-azul/10"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-loto-azul-claro text-loto-azul transition group-hover:bg-loto-azul group-hover:text-white">
                    <Layers className="h-6 w-6" />
                  </div>
                  <div className="flex gap-1">
                    <BotonIcono icono={Pencil} etiqueta={`Editar ${a.name}`} onClick={() => setModal({ tipo: "areas", item: a })} />
                    <BotonIcono
                      icono={Trash2}
                      etiqueta={`Eliminar ${a.name}`}
                      peligro
                      onClick={() => setAEliminar({ tipo: "areas", id: a.id_area, nombre: a.name })}
                    />
                  </div>
                </div>

                <h3 className="mt-4 text-lg font-bold text-slate-800">{a.name}</h3>
                <button
                  onClick={() => {
                    setVista("departamentos");
                    setBusqueda("");
                    setFiltroArea(a.id_area);
                  }}
                  className="mt-1 self-start text-sm font-semibold text-loto-naranja hover:underline"
                >
                  {a.total_departamentos} {a.total_departamentos === 1 ? "departamento" : "departamentos"} →
                </button>

                <div className="mt-auto space-y-1.5 border-t border-slate-100 pt-4 text-xs text-slate-500">
                  <FilaAuditoria etiqueta="Creado" fecha={a.Created} usuario={a.CreatedBy} />
                  <FilaAuditoria etiqueta="Modificado" fecha={a.Modified} usuario={a.ModifiedBy} />
                </div>
              </article>
            ))}
          </div>
        )
      ) : vista === "posiciones" ? (
        posicionesFiltradas.length === 0 ? (
          <Vacio
            icono={Briefcase}
            titulo={sinDeptos ? "Primero crea un departamento" : "No hay posiciones para mostrar"}
            texto={
              sinDeptos
                ? "Cada posición pertenece a un departamento. Ve a la pestaña Departamentos y crea el primero."
                : "Cambia los filtros o agrega una nueva con «Nueva posición»."
            }
          />
        ) : (
          <TablaPosiciones
            posiciones={posicionesFiltradas}
            onEditar={(p) => setModal({ tipo: "posiciones", item: p })}
            onEliminar={(p) => setAEliminar({ tipo: "posiciones", id: p.position_id, nombre: p.name_position })}
          />
        )
      ) : departamentosFiltrados.length === 0 ? (
        <Vacio
          icono={Building2}
          titulo={sinAreas ? "Primero crea un área" : "No hay departamentos para mostrar"}
          texto={
            sinAreas
              ? "Cada departamento pertenece a un área. Ve a la pestaña Áreas y crea la primera."
              : "Cambia los filtros o agrega uno nuevo con «Nuevo departamento»."
          }
        />
      ) : (
        <section className="overflow-hidden rounded-3xl border border-slate-100 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
                <tr>
                  <th scope="col" className="px-6 py-4 font-bold">Departamento</th>
                  <th scope="col" className="px-6 py-4 font-bold">Área</th>
                  <th scope="col" className="px-6 py-4 font-bold">Posiciones</th>
                  <th scope="col" className="px-6 py-4 font-bold">Creado</th>
                  <th scope="col" className="px-6 py-4 font-bold">Modificado</th>
                  <th scope="col" className="px-6 py-4 text-right font-bold">
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {departamentosFiltrados.map((d) => (
                  <tr key={d.id_department} className="transition hover:bg-loto-azul-claro/40">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-loto-naranja-claro text-loto-naranja">
                          <Building2 className="h-5 w-5" />
                        </div>
                        <span className="font-bold text-slate-800">{d.name}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className="rounded-full bg-loto-azul-claro px-3 py-1 text-xs font-bold text-loto-azul">
                        {d.area_name ?? "—"}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <button
                        onClick={() => verPosiciones(d)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-loto-naranja-claro px-3 py-1 text-xs font-bold text-loto-naranja-oscuro transition hover:bg-loto-naranja hover:text-white"
                      >
                        <Briefcase className="h-3.5 w-3.5" />
                        {d.total_posiciones ?? 0} {(d.total_posiciones ?? 0) === 1 ? "posición" : "posiciones"} →
                      </button>
                    </td>
                    <td className="px-6 py-4">
                      <CeldaAuditoria fecha={d.Created} usuario={d.CreatedBy} />
                    </td>
                    <td className="px-6 py-4">
                      <CeldaAuditoria fecha={d.Modified} usuario={d.ModifiedBy} />
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex justify-end gap-1">
                        <BotonIcono
                          icono={Pencil}
                          etiqueta={`Editar ${d.name}`}
                          onClick={() => setModal({ tipo: "departamentos", item: d })}
                        />
                        <BotonIcono
                          icono={Trash2}
                          etiqueta={`Eliminar ${d.name}`}
                          peligro
                          onClick={() => setAEliminar({ tipo: "departamentos", id: d.id_department, nombre: d.name })}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* ---------- Ventanas ---------- */}
      {modal && (
        <FormularioModal
          key={`${modal.tipo}-${idDe(modal) ?? "nuevo"}`}
          modal={modal}
          areas={areas}
          departamentos={departamentos}
          filtroArea={filtroArea}
          filtroDepto={filtroDepto}
          onCerrar={() => setModal(null)}
          onGuardar={guardar}
        />
      )}

      {aEliminar && (
        <ConfirmarModal elemento={aEliminar} onCerrar={() => setAEliminar(null)} onConfirmar={eliminar} />
      )}

      {aviso && (
        <div
          role="status"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-3 rounded-2xl bg-slate-900 px-5 py-4 font-semibold text-white shadow-2xl animate-aparecer"
        >
          <CheckCircle2 className="h-5 w-5 text-green-400" /> {aviso}
        </div>
      )}
    </div>
  );
}

/* ================= Componentes pequeños ================= */
function Indicador({ icono: Icono, valor, etiqueta }: { icono: LucideIcon; valor: number; etiqueta: string }) {
  return (
    <div className="min-w-[110px] rounded-2xl bg-white/10 p-4 ring-1 ring-white/15 backdrop-blur-sm">
      <Icono className="h-5 w-5 text-loto-naranja" />
      <p className="mt-2 text-3xl font-extrabold">{valor}</p>
      <p className="text-xs font-semibold uppercase tracking-wider text-white/70">{etiqueta}</p>
    </div>
  );
}

function BotonIcono({
  icono: Icono,
  etiqueta,
  peligro,
  onClick,
}: {
  icono: LucideIcon;
  etiqueta: string;
  peligro?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={etiqueta}
      title={etiqueta}
      className={`flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 transition ${
        peligro ? "hover:bg-red-50 hover:text-red-600" : "hover:bg-loto-azul-claro hover:text-loto-azul"
      }`}
    >
      <Icono className="h-4 w-4" />
    </button>
  );
}

function FilaAuditoria({ etiqueta, fecha, usuario }: { etiqueta: string; fecha: string | null; usuario: string | null }) {
  return (
    <p className="flex items-center gap-1.5">
      <Clock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
      <span className="font-semibold text-slate-600">{etiqueta}:</span>
      {fecha ? (
        <span className="truncate">
          {formatoFecha(fecha)} · {usuarioCorto(usuario)}
        </span>
      ) : (
        <span>—</span>
      )}
    </p>
  );
}

function CeldaAuditoria({ fecha, usuario }: { fecha: string | null; usuario: string | null }) {
  if (!fecha) return <span className="text-slate-400">—</span>;
  return (
    <div>
      <p className="font-medium text-slate-700">{formatoFecha(fecha)}</p>
      <p className="text-xs text-slate-400">{usuarioCorto(usuario)}</p>
    </div>
  );
}

function TablaPosiciones({
  posiciones,
  onEditar,
  onEliminar,
}: {
  posiciones: Posicion[];
  onEditar: (p: Posicion) => void;
  onEliminar: (p: Posicion) => void;
}) {
  return (
    <section className="overflow-hidden rounded-3xl border border-slate-100 bg-white shadow-sm">
      <div className="max-h-[65vh] overflow-auto">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="sticky top-0 z-10 bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
            <tr>
              <th scope="col" className="px-6 py-4 font-bold">Posición</th>
              <th scope="col" className="px-6 py-4 font-bold">Departamento</th>
              <th scope="col" className="px-6 py-4 font-bold">Área</th>
              <th scope="col" className="px-6 py-4 font-bold">Estado</th>
              <th scope="col" className="px-6 py-4 font-bold">Creado</th>
              <th scope="col" className="px-6 py-4 text-right font-bold">
                <span className="sr-only">Acciones</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {posiciones.map((p) => {
              const activa = estaActiva(p);
              return (
                <tr key={p.position_id} className="transition hover:bg-loto-azul-claro/40">
                  <td className="px-6 py-3.5">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-loto-azul to-loto-azul-oscuro text-white shadow-sm">
                        <Briefcase className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-bold text-slate-800">{p.name_position}</p>
                        <p className="text-xs text-slate-400">ID {p.position_id}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-3.5">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-loto-naranja-claro px-3 py-1 text-xs font-bold text-loto-naranja-oscuro">
                      <Building2 className="h-3.5 w-3.5" /> {p.department ?? "—"}
                    </span>
                  </td>
                  <td className="px-6 py-3.5">
                    <span className="rounded-full bg-loto-azul-claro px-3 py-1 text-xs font-bold text-loto-azul">
                      {p.area ?? "—"}
                    </span>
                  </td>
                  <td className="px-6 py-3.5">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                        activa ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      <span className={`h-2 w-2 rounded-full ${activa ? "bg-emerald-500" : "bg-slate-400"}`} />
                      {activa ? "Activa" : "Inactiva"}
                    </span>
                  </td>
                  <td className="px-6 py-3.5">
                    <CeldaAuditoria fecha={p.modified_at ?? p.created_at} usuario={p.modified_by ?? p.created_by} />
                  </td>
                  <td className="px-6 py-3.5">
                    <div className="flex justify-end gap-1">
                      <BotonIcono icono={Pencil} etiqueta={`Editar ${p.name_position}`} onClick={() => onEditar(p)} />
                      <BotonIcono icono={Trash2} etiqueta={`Eliminar ${p.name_position}`} peligro onClick={() => onEliminar(p)} />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Vacio({ icono: Icono, titulo, texto }: { icono: LucideIcon; titulo: string; texto: string }) {
  return (
    <div className="flex flex-col items-center rounded-3xl border-2 border-dashed border-slate-200 bg-white px-6 py-16 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-loto-azul-claro text-loto-azul">
        <Icono className="h-8 w-8" />
      </div>
      <h3 className="mt-4 text-lg font-bold text-slate-800">{titulo}</h3>
      <p className="mt-1 max-w-sm text-slate-500">{texto}</p>
    </div>
  );
}

/* ================= Ventana de agregar / editar ================= */
function FormularioModal({
  modal,
  areas,
  departamentos,
  filtroArea,
  filtroDepto,
  onCerrar,
  onGuardar,
}: {
  modal: Modal;
  areas: Area[];
  departamentos: Departamento[];
  filtroArea: number | "";
  filtroDepto: number | "";
  onCerrar: () => void;
  onGuardar: (datos: DatosFormulario) => Promise<void>;
}) {
  const t = TEXTOS[modal.tipo];
  const esDepartamento = modal.tipo === "departamentos";
  const esPosicion = modal.tipo === "posiciones";
  const editando = Boolean(modal.item);
  const Icono = ICONOS[modal.tipo];

  const [datos, setDatos] = useState<DatosFormulario>(() => {
    if (modal.tipo === "posiciones") {
      const p = modal.item;
      return {
        name: p?.name_position ?? "",
        id_area: p ? (p.id_area ?? "") : filtroArea,
        id_department: p ? (p.id_department ?? "") : filtroDepto,
        activo: p ? estaActiva(p) : true,
      };
    }
    return {
      name: modal.item?.name ?? "",
      id_area: modal.tipo === "departamentos" && modal.item ? modal.item.id_area : "",
      id_department: "",
      activo: true,
    };
  });
  const deptosDelArea = departamentos.filter((d) => datos.id_area !== "" && d.id_area === datos.id_area);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const alPresionar = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !guardando) onCerrar();
    };
    window.addEventListener("keydown", alPresionar);
    return () => window.removeEventListener("keydown", alPresionar);
  }, [guardando, onCerrar]);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const name = datos.name.trim();
    if (!name) return setError(`Escribe el nombre de ${t.el}.`);
    if ((esDepartamento || esPosicion) && datos.id_area === "") return setError("Selecciona el área a la que pertenece.");
    if (esPosicion && datos.id_department === "") return setError("Selecciona el departamento al que pertenece.");

    setGuardando(true);
    setError("");
    try {
      await onGuardar({ ...datos, name });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar.");
      setGuardando(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !guardando) onCerrar();
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-modal"
        onSubmit={enviar}
        className="w-full max-w-lg overflow-hidden rounded-3xl bg-white shadow-2xl animate-aparecer"
      >
        <div className="flex items-center justify-between bg-gradient-to-br from-loto-azul to-loto-azul-oscuro px-6 py-5 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-loto-naranja shadow-lg">
              <Icono className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-white/60">{t.singular}</p>
              <h2 id="titulo-modal" className="text-xl font-extrabold">
                {editando ? `Editar ${t.singular.toLowerCase()}` : t.nuevo}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            disabled={guardando}
            aria-label="Cerrar"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-white/70 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 p-6">
          <label className="block">
            <span className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-500">
              Nombre <span className="text-loto-naranja">*</span>
            </span>
            <input
              autoFocus
              maxLength={150}
              value={datos.name}
              onChange={(e) => setDatos({ ...datos, name: e.target.value })}
              placeholder={t.ejemplo}
              className={CAMPO}
            />
          </label>

          {(esDepartamento || esPosicion) && (
            <label className="block">
              <span className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-500">
                Área <span className="text-loto-naranja">*</span>
              </span>
              <select
                value={datos.id_area}
                onChange={(e) =>
                  setDatos({ ...datos, id_area: e.target.value ? Number(e.target.value) : "", id_department: "" })
                }
                className={CAMPO}
              >
                <option value="">Seleccionar...</option>
                {areas.map((a) => (
                  <option key={a.id_area} value={a.id_area}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {esPosicion && (
            <label className="block">
              <span className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-500">
                Departamento <span className="text-loto-naranja">*</span>
              </span>
              <select
                value={datos.id_department}
                disabled={datos.id_area === ""}
                onChange={(e) => setDatos({ ...datos, id_department: e.target.value ? Number(e.target.value) : "" })}
                className={`${CAMPO} disabled:cursor-not-allowed disabled:opacity-60`}
              >
                <option value="">
                  {datos.id_area === ""
                    ? "Primero selecciona un área"
                    : deptosDelArea.length
                      ? "Seleccionar..."
                      : "Esta área no tiene departamentos"}
                </option>
                {deptosDelArea.map((d) => (
                  <option key={d.id_department} value={d.id_department}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {esPosicion && editando && (
            <label className="flex cursor-pointer items-center justify-between rounded-2xl bg-slate-100 px-4 py-3">
              <span>
                <span className="block text-sm font-bold text-slate-700">Posición activa</span>
                <span className="block text-xs text-slate-500">Las inactivas no se ofrecen al registrar empleados.</span>
              </span>
              <input
                type="checkbox"
                checked={datos.activo}
                onChange={(e) => setDatos({ ...datos, activo: e.target.checked })}
                className="h-5 w-5 accent-loto-naranja"
              />
            </label>
          )}

          {error && (
            <p role="alert" className="flex items-start gap-2 rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-3 border-t border-slate-100 bg-slate-50 px-6 py-4">
          <button
            type="button"
            onClick={onCerrar}
            disabled={guardando}
            className="rounded-2xl px-5 py-3 font-bold text-slate-600 transition hover:bg-slate-200"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={guardando}
            className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-loto-azul to-loto-azul-oscuro px-6 py-3 font-bold text-white shadow-lg shadow-loto-azul/30 transition hover:-translate-y-0.5 disabled:opacity-60"
          >
            {guardando && <Loader2 className="h-4 w-4 animate-spin" />}
            {editando ? "Guardar cambios" : "Agregar"}
          </button>
        </div>
      </form>
    </div>
  );
}

/* ================= Ventana de confirmar eliminación ================= */
function ConfirmarModal({
  elemento,
  onCerrar,
  onConfirmar,
}: {
  elemento: Eliminar;
  onCerrar: () => void;
  onConfirmar: () => Promise<void>;
}) {
  const [eliminando, setEliminando] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const alPresionar = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !eliminando) onCerrar();
    };
    window.addEventListener("keydown", alPresionar);
    return () => window.removeEventListener("keydown", alPresionar);
  }, [eliminando, onCerrar]);

  async function confirmar() {
    setEliminando(true);
    setError("");
    try {
      await onConfirmar();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo eliminar.");
      setEliminando(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !eliminando) onCerrar();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="titulo-eliminar"
        className="w-full max-w-md rounded-3xl bg-white p-6 text-center shadow-2xl animate-aparecer"
      >
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-red-50 text-red-600">
          <Trash2 className="h-8 w-8" />
        </div>
        <h2 id="titulo-eliminar" className="mt-4 text-xl font-extrabold text-slate-800">
          ¿Eliminar {TEXTOS[elemento.tipo].el}?
        </h2>
        <p className="mt-2 text-slate-500">
          Vas a eliminar <strong className="text-slate-800">«{elemento.nombre}»</strong>. Esta acción no se puede
          deshacer.
        </p>

        {error && (
          <p role="alert" className="mt-4 rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
            {error}
          </p>
        )}

        <div className="mt-6 flex gap-3">
          <button
            onClick={onCerrar}
            disabled={eliminando}
            className="flex-1 rounded-2xl bg-slate-100 py-3 font-bold text-slate-600 transition hover:bg-slate-200"
          >
            Cancelar
          </button>
          <button
            onClick={confirmar}
            disabled={eliminando}
            className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-red-600 py-3 font-bold text-white shadow-lg shadow-red-600/30 transition hover:bg-red-700 disabled:opacity-60"
          >
            {eliminando && <Loader2 className="h-4 w-4 animate-spin" />}
            Sí, eliminar
          </button>
        </div>
      </div>
    </div>
  );
}