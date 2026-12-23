import { Router } from "express";
import * as XLSX from "xlsx";
import { getPool, sql } from "../db.js";

const router = Router();

/* ================= Configuración ================= */
const TABLA = "[user].usuarios_regional";
const PAISES_VALIDOS = ["HN", "SV", "NI", "LV"];
const NO_EDITABLES = ["id_usuario", "pais", "password_hash", "created", "createdby", "modified", "modifiedby"];
const HORAS_POR_DIA = 8;

// Días de vacaciones por año de servicio, según la ley laboral de cada país.
const REGLAS_VACACIONES = {
  HN: { texto: "Código de Trabajo de Honduras (art. 346): 10 días el 1.er año, 12 el 2.º, 15 el 3.º y 20 del 4.º año en adelante.", dias: (anio) => (anio === 1 ? 10 : anio === 2 ? 12 : anio === 3 ? 15 : 20) },
  SV: { texto: "Código de Trabajo de El Salvador (art. 177): 15 días por cada año de servicio.", dias: () => 15 },
  LV: { texto: "Loveo, con el Código de Trabajo de Honduras (art. 346): 10 días el 1.er año, 12 el 2.º, 15 el 3.º y 20 del 4.º año en adelante.", dias: (anio) => (anio === 1 ? 10 : anio === 2 ? 12 : anio === 3 ? 15 : 20) },
  NI: { texto: "Código del Trabajo de Nicaragua (art. 76): 15 días por cada 6 meses de trabajo, es decir 30 días al año.", dias: () => 30 },
};

// Nombres posibles de cada columna clave (se detectan solas en la tabla).
const CANDIDATOS = {
  codigo: [/^cod_user$/, /^codigo/, /^employee_code$/, /^cod_/],
  nombre: [/^name$/, /^nombre/, /^full_name$/],
  correo: [/^email$/, /^correo$/, /^mail$/],
  area: [/^area$/, /^area_name$/, /^nombre_area$/, /^id_area$/, /^area(?!_correo)/],
  departamento: [/^department$/, /^departamento$/, /^department_name$/, /^id_department$/, /^depart/],
  puesto: [/^position$/, /^puesto$/, /^job_title$/, /^cargo$/, /^posicion$/, /^position_name$/],
  jefe: [/^jefe/, /^boss/, /^manager/, /^immediate/, /^supervisor/],
  ingreso: [/^hire_date$/, /^fecha_ingreso$/, /^date_of_admission$/, /^admission_date$/, /^entry_date$/, /^start_date$/, /^date_of_entry$/, /hire/, /ingreso/, /admission/, /entry/],
  contrato: [/^contract_date$/, /^fecha_contrato$/, /^fecha_contratacion$/],
  oficina: [/^head_office$/, /^oficina$/, /^office$/],
  activo: [/^active$/, /^activo$/, /^estado$/, /^status$/],
  egreso: [/^termination_date$/, /^fecha_egreso$/, /egreso/, /termination/, /exit/],
};

/* ================= Utilidades ================= */
const texto = (v) => (typeof v === "string" ? v.trim() : "");
const idValido = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};
// La pantalla envía "NIC" para Nicaragua, pero en usuarios_regional se guarda "NI".
const leerPais = (v) => {
  const p = texto(v).toUpperCase();
  return p === "NIC" || p === "NI" ? "NI" : p;
};
const paisValido = (p) => PAISES_VALIDOS.includes(p);
const redondear = (n) => Math.round(n * 100) / 100;

function falla(res, err, accion) {
  console.error(`Error al ${accion}:`, err);
  if (err?.number === 208)
    return res.status(500).json({ mensaje: "Falta crear las tablas nuevas en SQL. Ejecute el script SQL que corresponde (vacaciones / historial o la migración de aprobadores)." });
  if (err?.number === 2627 || err?.number === 2601)
    return res.status(409).json({ mensaje: "Ese registro ya existe." });
  if (err?.number === 245 || err?.number === 241 || err?.number === 8114)
    return res.status(400).json({ mensaje: "Algún dato no tiene el formato correcto (revise fechas y números)." });
  return res.status(500).json({ mensaje: `No se pudo ${accion}: ${err.message}` });
}

/* ================= Columnas de la tabla (se leen una vez) ================= */
let metaCache = null;
async function leerMeta() {
  if (metaCache) return metaCache;
  const pool = await getPool();
  const r = await pool.request().query(`
    SELECT c.COLUMN_NAME AS name, c.DATA_TYPE AS type, c.CHARACTER_MAXIMUM_LENGTH AS maxLength,
           CASE WHEN c.IS_NULLABLE = 'YES' THEN 1 ELSE 0 END AS nullable,
           COLUMNPROPERTY(OBJECT_ID('[user].usuarios_regional'), c.COLUMN_NAME, 'IsIdentity') AS identidad,
           COLUMNPROPERTY(OBJECT_ID('[user].usuarios_regional'), c.COLUMN_NAME, 'IsComputed') AS calculada
    FROM INFORMATION_SCHEMA.COLUMNS c
    WHERE c.TABLE_SCHEMA = 'user' AND c.TABLE_NAME = 'usuarios_regional'
    ORDER BY c.ORDINAL_POSITION`);

  const columnas = r.recordset
    .filter((c) => c.name.toLowerCase() !== "password_hash")
    .map((c) => ({
      name: c.name,
      type: c.type,
      maxLength: c.maxLength,
      nullable: !!c.nullable,
      editable: !c.identidad && !c.calculada && !NO_EDITABLES.includes(c.name.toLowerCase()),
    }));

  const mapa = {};
  for (const [clave, patrones] of Object.entries(CANDIDATOS)) {
    for (const p of patrones) {
      const hallada = columnas.find((c) => p.test(c.name.toLowerCase()) && !Object.values(mapa).includes(c.name));
      if (hallada) { mapa[clave] = hallada.name; break; }
    }
  }
  metaCache = { columnas, mapa };
  return metaCache;
}

const listaColumnas = (meta) => meta.columnas.map((c) => `[${c.name.replace(/]/g, "]]")}]`).join(", ");

async function leerEmpleado(id, pais) {
  const meta = await leerMeta();
  const pool = await getPool();
  const r = await pool.request()
    .input("id", sql.Int, id)
    .input("pais", sql.NVarChar(5), pais)
    .query(`SELECT ${listaColumnas(meta)} FROM ${TABLA} WHERE id_usuario = @id AND pais = @pais`);
  return r.recordset[0] ?? null;
}

/* ================= Cálculo de vacaciones (desde leaverequest_master_reg / detail_reg) ================= */
const T_MASTER = "[user].leaverequest_master_reg";
const T_DETAIL = "[user].leaverequest_detail_reg";
const T_BALANCE = "[user].vacaciones_balance"; // solo para los días de historial anteriores al sistema
const TZ_HORAS = -6; // HN, SV y NI: UTC-6 todo el año
const LOCAL = (col) => `DATEADD(hour, ${TZ_HORAS}, ${col})`;
const FECHA_LOCAL = (col) => `CONVERT(char(10), ${LOCAL(col)}, 23)`;
// Loveo usa la lista de Honduras
const paisSolicitudes = (pais) => (pais === "LV" ? "HN" : pais);
const ID_VACACION = 1;

function aFecha(v) {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(String(v).slice(0, 10) + "T00:00:00Z");
  return isNaN(d.getTime()) ? null : new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}
const sumarAnios = (d, n) => new Date(Date.UTC(d.getUTCFullYear() + n, d.getUTCMonth(), d.getUTCDate()));
const isoFecha = (d) => (d ? d.toISOString().slice(0, 10) : null);
const DIA_MS = 86400000;

// Días ganados según la ley del país: proporcional por cada día trabajado, en bloques de 365 días
// (igual que el balance de SharePoint: año 1, año 2, ...).
function diasAcumulados(pais, base, hasta) {
  const regla = REGLAS_VACACIONES[pais];
  if (!regla || !base || !hasta || hasta <= base) return 0;
  let dias = Math.round((hasta - base) / DIA_MS);
  let total = 0;
  for (let anio = 1; dias > 0 && anio <= 80; anio++) {
    const tramo = Math.min(dias, 365);
    total += (regla.dias(anio) * tramo) / 365;
    dias -= tramo;
  }
  return redondear(total);
}

// Ejecuta una consulta; si la tabla todavía no existe (error 208) devuelve null
async function consultaOpcional(fn) {
  try { return await fn(); } catch (err) { if (err?.number === 208) return null; throw err; }
}

// Días tomados antes del sistema (historial migrado del balance viejo). Es un dato fijo.
async function historialAnterior(id, correo) {
  const pool = await getPool();
  const r = await consultaOpcional(() => pool.request()
    .input("id", sql.Int, id)
    .input("correo", sql.NVarChar(150), (correo || "").trim().toLowerCase())
    .query(`SELECT TOP 1 dias_tomados_historial AS h FROM ${T_BALANCE}
            WHERE id_usuario = @id OR (@correo <> '' AND correo = @correo)
            ORDER BY CASE WHEN id_usuario = @id THEN 0 ELSE 1 END, Modified DESC`));
  return Number(r?.recordset?.[0]?.h ?? 0) || 0;
}

// Totales de solicitudes del colaborador desde la fecha base
async function totalesSolicitudes(pais, correo, base) {
  const pool = await getPool();
  const r = await pool.request()
    .input("pais", sql.NVarChar(3), paisSolicitudes(pais))
    .input("correo", sql.NVarChar(150), correo)
    .input("base", sql.Date, base ? isoFecha(base) : "1900-01-01")
    .query(`
      SELECT
        ISNULL(SUM(CASE WHEN type_id = ${ID_VACACION} AND status = N'Completada' AND ISNULL(time_unit, N'') <> N'Horas' THEN quantity END), 0) AS vac_dias,
        ISNULL(SUM(CASE WHEN type_id = ${ID_VACACION} AND status = N'Completada' AND time_unit = N'Horas' THEN quantity END), 0) AS vac_horas,
        ISNULL(SUM(CASE WHEN type_id = ${ID_VACACION} AND status = N'En Proceso' AND ISNULL(time_unit, N'') <> N'Horas' THEN quantity END), 0) AS pend_dias,
        ISNULL(SUM(CASE WHEN type_id = ${ID_VACACION} AND status = N'En Proceso' AND time_unit = N'Horas' THEN quantity END), 0) AS pend_horas,
        ISNULL(SUM(CASE WHEN status = N'Completada' AND time_unit = N'Horas' THEN quantity END), 0) AS horas,
        ISNULL(SUM(CASE WHEN type_id <> ${ID_VACACION} AND status = N'Completada' AND ISNULL(time_unit, N'') <> N'Horas' THEN quantity END), 0) AS aus_dias,
        COUNT(*) AS solicitudes,
        MAX(CASE WHEN type_id = ${ID_VACACION} AND status = N'Completada' THEN ${LOCAL("request_created")} END) AS ultima_vacacion
      FROM ${T_MASTER}
      WHERE country = @pais AND creator = @correo
        AND CAST(${LOCAL("request_created")} AS date) >= @base;

      SELECT YEAR(${LOCAL("request_created")}) AS anio,
        ISNULL(SUM(CASE WHEN type_id = ${ID_VACACION} AND ISNULL(time_unit, N'') <> N'Horas' THEN quantity END), 0) AS dias,
        ISNULL(SUM(CASE WHEN time_unit = N'Horas' THEN quantity END), 0) AS horas
      FROM ${T_MASTER}
      WHERE country = @pais AND creator = @correo AND status = N'Completada'
        AND CAST(${LOCAL("request_created")} AS date) >= @base
      GROUP BY YEAR(${LOCAL("request_created")})
      ORDER BY anio;`);
  const t = r.recordsets[0][0] ?? {};
  return {
    vac_dias: Number(t.vac_dias) || 0, vac_horas: Number(t.vac_horas) || 0,
    pend_dias: Number(t.pend_dias) || 0, pend_horas: Number(t.pend_horas) || 0,
    horas: Number(t.horas) || 0, aus_dias: Number(t.aus_dias) || 0,
    solicitudes: Number(t.solicitudes) || 0, ultima_vacacion: t.ultima_vacacion ?? null,
    por_anio: r.recordsets[1].map((x) => ({ anio: x.anio, dias: redondear(Number(x.dias)), horas: redondear(Number(x.horas)) })),
  };
}

function proximoAniversario(base, hoy) {
  if (!base) return null;
  for (let n = 1; n <= 80; n++) {
    const d = sumarAnios(base, n);
    if (d > hoy) return { fecha: d, anio: n };
  }
  return null;
}

// Fecha base del cálculo: fecha de contrato; si no hay, fecha de ingreso
function fechasDe(meta, emp) {
  const contrato = meta.mapa.contrato ? aFecha(emp[meta.mapa.contrato]) : null;
  const ingreso = meta.mapa.ingreso ? aFecha(emp[meta.mapa.ingreso]) : null;
  return { contrato, ingreso, base: contrato ?? ingreso, base_tipo: contrato ? "contrato" : ingreso ? "ingreso" : null };
}

function hoyLocal() {
  const d = new Date(Date.now() + TZ_HORAS * 3600000);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

async function resumenVacaciones(id, pais, hastaTexto) {
  const meta = await leerMeta();
  const emp = await leerEmpleado(id, pais);
  if (!emp) return null;
  const correo = meta.mapa.correo ? String(emp[meta.mapa.correo] ?? "").trim().toLowerCase() : "";
  const { contrato, ingreso, base, base_tipo } = fechasDe(meta, emp);
  const regla = REGLAS_VACACIONES[pais];
  const hoy = hoyLocal();
  const hasta = hastaTexto ? aFecha(hastaTexto) : hoy;

  const t = correo ? await totalesSolicitudes(pais, correo, base) : await totalesSolicitudes(pais, "\u0000", base);
  const historial = await historialAnterior(id, correo);

  const acumulado = diasAcumulados(pais, base, hoy);
  const tomadosSistema = redondear(t.vac_dias + t.vac_horas / HORAS_POR_DIA);
  const diasTomados = redondear(tomadosSistema + historial);
  const saldo = redondear(acumulado - diasTomados);
  const pendientes = redondear(t.pend_dias + t.pend_horas / HORAS_POR_DIA);

  const ganados = hasta && hasta > hoy ? redondear(diasAcumulados(pais, base, hasta) - acumulado) : 0;
  const prox = proximoAniversario(base, hoy);
  const anios = base ? (hoy - base) / (365 * DIA_MS) : null;

  return {
    fuente: "solicitudes",
    actualizado: new Date().toISOString(),
    fecha_ingreso: isoFecha(ingreso ?? base),
    fecha_contrato: isoFecha(contrato),
    fecha_base: isoFecha(base),
    base_tipo,
    fecha_calculo: isoFecha(hasta),
    acumulado,
    dias_tomados: diasTomados,
    dias_tomados_sistema: tomadosSistema,
    dias_tomados_historial: redondear(historial),
    horas_tomadas: redondear(t.horas),
    dias_ausencia: redondear(t.aus_dias),
    dias_en_proceso: pendientes,
    saldo,
    saldo_despues_pendientes: redondear(saldo - pendientes),
    dias_ganados_periodo: ganados,
    saldo_futuro: redondear(saldo + ganados),
    anios_servicio: anios === null ? null : redondear(anios),
    dias_por_anio: regla && prox ? regla.dias(prox.anio) : null,
    proximo_aniversario: prox ? isoFecha(prox.fecha) : null,
    ultima_vacacion: t.ultima_vacacion ? isoFecha(aFecha(t.ultima_vacacion)) : null,
    total_solicitudes: t.solicitudes,
    por_anio: t.por_anio,
    regla: regla?.texto ?? "",
    horas_por_dia: HORAS_POR_DIA,
    sin_correo: !correo,
  };
}

/* ================= Rutas: empleados ================= */
// Columnas y columnas clave detectadas
const T_APROB = "[user].aprobadores_regional";
const T_APPS = "[user].apps_aprobacion";

// Catálogo de apps que llevan aprobación (va antes de "/:id")
router.get("/apps-aprobacion", async (req, res) => {
  const pais = leerPais(req.query.pais);
  try {
    const pool = await getPool();
    const r = paisValido(pais)
      ? await pool.request().input("pais", sql.NVarChar(5), pais).query(
          `SELECT a.id_app, a.nombre, a.nombre_es
           FROM ${T_APPS} a JOIN [user].apps_aprobacion_pais p ON p.id_app = a.id_app
           WHERE a.activo = 1 AND p.pais = @pais ORDER BY a.nombre_es`)
      : await pool.request().query(`SELECT id_app, nombre, nombre_es FROM ${T_APPS} WHERE activo = 1 ORDER BY nombre_es`);
    res.json(r.recordset);
  } catch (err) { falla(res, err, "cargar las apps"); }
});

// Balance de vacaciones de todo un país (calculado desde las solicitudes): /api/empleados/vacaciones-balance?pais=HN
router.get("/vacaciones-balance", async (req, res) => {
  const pais = leerPais(req.query.pais);
  if (!paisValido(pais)) return res.status(400).json({ mensaje: "País inválido." });
  try { res.json(await balancePais(pais, texto(req.query.area))); } catch (err) { falla(res, err, "calcular el balance de vacaciones"); }
});

/* ================= Solicitudes de vacaciones y exportaciones a Excel ================= */
const ESTADOS_SOLICITUD = ["En Proceso", "Completada", "Denegada", "Cancelado"];
const colU = (m, clave) => (m[clave] ? `u.[${m[clave]}]` : "NULL");
// Activo = 1 (o "true"/"Activo"). Los inactivos (2) y cualquier otro valor quedan fuera.
const condActivo = (m) => (m.activo
  ? `(TRY_CAST(LTRIM(RTRIM(CAST(u.[${m.activo}] AS NVARCHAR(20)))) AS INT) = 1 OR LOWER(LTRIM(RTRIM(CAST(u.[${m.activo}] AS NVARCHAR(20))))) IN ('true','activo'))`
  : "1=1");
const correoU = (m) => (m.correo ? `LOWER(LTRIM(RTRIM(u.[${m.correo}])))` : "NULL");
// Países de usuarios_regional que usan la lista de un país (HN incluye Loveo)
const paisesUsuarios = (pais) => (pais === "HN" ? "('HN','LV')" : pais === "LV" ? "('LV')" : `('${pais}')`);

// Consulta base: solicitud + colaborador + rango de días del detalle (fechas en hora local)
function sqlSolicitudes(m, pais, where) {
  return `SELECT s.id_request AS id_solicitud, s.sp_id, ${colU(m, "codigo")} AS codigo,
                 COALESCE(${colU(m, "nombre")}, s.creator) AS colaborador, s.creator AS correo,
                 ${colU(m, "area")} AS area, ${colU(m, "departamento")} AS departamento,
                 s.type AS tipo, s.reason AS motivo, s.time_unit AS unidad, s.quantity AS cantidad,
                 s.status AS estado, s.resolution AS resolucion,
                 ${FECHA_LOCAL("s.request_created")} AS fecha_solicitud,
                 d.desde, d.hasta, d.dias_detalle, s.approval AS aprobador, s.approval_email AS correo_aprobador,
                 s.comment AS comentario, ${FECHA_LOCAL("s.Created")} AS creada
          FROM ${T_MASTER} s
          ${pais === "LV" ? "" : "LEFT "}JOIN ${TABLA} u ON u.pais IN ${paisesUsuarios(pais)} AND ${correoU(m)} = s.creator
          OUTER APPLY (SELECT ${FECHA_LOCAL("MIN(x.date_day)")} AS desde, ${FECHA_LOCAL("MAX(x.date_day)")} AS hasta, COUNT(*) AS dias_detalle
                       FROM ${T_DETAIL} x WHERE x.id_request = s.id_request) d
          WHERE s.country = @paisSol AND ${where}
          ORDER BY s.request_created DESC, s.id_request DESC`;
}

const fechaXls = (v) => (v ? String(v instanceof Date ? v.toISOString() : v).slice(0, 10) : "");
const filaSolicitud = (r) => ({
  "N.° solicitud": r.sp_id ?? r.id_solicitud,
  "Código": r.codigo ?? "",
  "Colaborador": r.colaborador ?? "",
  "Correo": r.correo ?? "",
  "Área": r.area ?? "",
  "Departamento": r.departamento ?? "",
  "Tipo": r.tipo ?? "",
  "Motivo": r.motivo ?? "",
  "Unidad": r.unidad ?? "",
  "Cantidad": r.cantidad == null ? "" : Number(r.cantidad),
  "Estado": r.estado ?? "",
  "Resolución": r.resolucion ?? "",
  "Fecha solicitud": fechaXls(r.fecha_solicitud),
  "Desde": fechaXls(r.desde),
  "Hasta": fechaXls(r.hasta),
  "Días en detalle": r.dias_detalle ?? 0,
  "Aprobador": r.aprobador ?? "",
  "Correo aprobador": r.correo_aprobador ?? "",
  "Comentario": r.comentario ?? "",
});
const ENC_SOL = ["N.° solicitud", "Código", "Colaborador", "Correo", "Área", "Departamento", "Tipo", "Motivo", "Unidad", "Cantidad", "Estado", "Resolución", "Fecha solicitud", "Desde", "Hasta", "Días en detalle", "Aprobador", "Correo aprobador", "Comentario"];

// Resumen por colaborador (total de días y horas por estado)
function resumenPorColaborador(filas) {
  const mapa = new Map();
  for (const r of filas) {
    const k = r.correo;
    if (!mapa.has(k)) mapa.set(k, { "Código": r.codigo ?? "", "Colaborador": r.colaborador ?? "", "Correo": r.correo, "Área": r.area ?? "",
      "Solicitudes": 0, "Días solicitados": 0, "Horas solicitadas": 0, "Días aprobados (Completada)": 0, "Horas aprobadas (Completada)": 0, "Vacaciones aprobadas (días)": 0 });
    const x = mapa.get(k);
    const cant = Number(r.cantidad) || 0;
    const horas = String(r.unidad).toLowerCase().startsWith("hora");
    x["Solicitudes"] += 1;
    x[horas ? "Horas solicitadas" : "Días solicitados"] += cant;
    if (r.estado === "Completada") {
      x[horas ? "Horas aprobadas (Completada)" : "Días aprobados (Completada)"] += cant;
      if (String(r.tipo).startsWith("Vacaci") && !horas) x["Vacaciones aprobadas (días)"] += cant;
    }
  }
  return [...mapa.values()].map((x) => {
    for (const k of Object.keys(x)) if (typeof x[k] === "number") x[k] = redondear(x[k]);
    return x;
  }).sort((a, b) => String(a["Colaborador"]).localeCompare(String(b["Colaborador"])));
}

function hojaDe(filas, encabezados) {
  const hoja = XLSX.utils.json_to_sheet(filas, encabezados ? { header: encabezados } : undefined);
  const cols = encabezados ?? Object.keys(filas[0] ?? {});
  hoja["!cols"] = cols.map((c) => ({ wch: Math.min(60, Math.max(c.length + 2, ...filas.slice(0, 500).map((f) => String(f[c] ?? "").length + 2))) }));
  if (hoja["!ref"]) hoja["!autofilter"] = { ref: hoja["!ref"] };
  return hoja;
}

function enviarExcel(res, nombre, hojas) {
  const libro = XLSX.utils.book_new();
  for (const [titulo, filas, encabezados] of hojas) XLSX.utils.book_append_sheet(libro, hojaDe(filas, encabezados), titulo.slice(0, 31));
  const buffer = XLSX.write(libro, { type: "buffer", bookType: "xlsx" });
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="${nombre}"`);
  res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");
  res.send(buffer);
}

const hoyTxt = () => isoFecha(hoyLocal());
const nombreArchivo = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9_-]+/g, "_");

// Excel general de solicitudes: /api/empleados/exportar/solicitudes?pais=HN&estado=Completada
router.get("/exportar/solicitudes", async (req, res) => {
  const pais = leerPais(req.query.pais);
  const estado = texto(req.query.estado);
  if (!paisValido(pais)) return res.status(400).json({ mensaje: "País inválido." });
  if (estado && !ESTADOS_SOLICITUD.includes(estado)) return res.status(400).json({ mensaje: "Estado inválido." });
  try {
    const meta = await leerMeta();
    const pool = await getPool();
    const r = await pool.request().input("paisSol", sql.NVarChar(3), paisSolicitudes(pais)).input("estado", sql.NVarChar(30), estado || null)
      .query(sqlSolicitudes(meta.mapa, pais, "(@estado IS NULL OR s.status = @estado)"));
    const filas = r.recordset;
    enviarExcel(res, nombreArchivo(`Solicitudes_${pais}_${estado || "Todas"}_${hoyTxt()}`) + ".xlsx", [
      ["Resumen por colaborador", resumenPorColaborador(filas)],
      ["Solicitudes", filas.map(filaSolicitud), ENC_SOL],
    ]);
  } catch (err) { falla(res, err, "exportar las solicitudes"); }
});

// Datos para el balance: colaboradores activos + sus solicitudes + historial anterior
async function datosBalance(pais, area) {
  const meta = await leerMeta();
  const m = meta.mapa;
  const pool = await getPool();
  const filtroArea = m.area ? `AND (@area IS NULL OR ${colU(m, "area")} = @area)` : "";
  const emp = await pool.request().input("pais", sql.NVarChar(5), pais).input("area", sql.NVarChar(150), area || null)
    .query(`SELECT u.id_usuario, ${colU(m, "codigo")} AS codigo, ${colU(m, "nombre")} AS colaborador, ${correoU(m)} AS correo,
                   ${colU(m, "area")} AS area, ${colU(m, "departamento")} AS departamento, ${colU(m, "puesto")} AS puesto,
                   ${colU(m, "contrato")} AS contrato, ${colU(m, "ingreso")} AS ingreso
            FROM ${TABLA} u WHERE u.pais = @pais AND ${condActivo(m)} ${filtroArea}
            ORDER BY colaborador`);
  const tot = await pool.request().input("paisSol", sql.NVarChar(3), paisSolicitudes(pais)).query(`
    SELECT creator, CAST(${LOCAL("request_created")} AS date) AS dia, type_id, status, time_unit, SUM(quantity) AS q
    FROM ${T_MASTER} WHERE country = @paisSol AND status IN (N'Completada', N'En Proceso')
    GROUP BY creator, CAST(${LOCAL("request_created")} AS date), type_id, status, time_unit`);
  const porCorreo = new Map();
  for (const x of tot.recordset) {
    if (!porCorreo.has(x.creator)) porCorreo.set(x.creator, []);
    porCorreo.get(x.creator).push(x);
  }
  const hist = await consultaOpcional(() => pool.request().input("pais", sql.NVarChar(5), pais)
    .query(`SELECT id_usuario, LOWER(correo) AS correo, dias_tomados_historial AS h FROM ${T_BALANCE} WHERE pais = @pais`));
  const histId = new Map(), histCorreo = new Map();
  for (const h of hist?.recordset ?? []) { if (h.id_usuario) histId.set(h.id_usuario, Number(h.h) || 0); if (h.correo) histCorreo.set(h.correo, Number(h.h) || 0); }

  return emp.recordset.map((e) => {
    const base = aFecha(e.contrato) ?? aFecha(e.ingreso);
    const filas = (porCorreo.get(e.correo) ?? []).filter((x) => !base || aFecha(x.dia) >= base);
    return { e, base, filas, historial: histId.get(e.id_usuario) ?? histCorreo.get(e.correo) ?? 0 };
  });
}

// Días de vacación (Completada o En Proceso) hasta una fecha; las horas se pasan a días
function vacacionesHasta(filas, estado, hasta) {
  let t = 0;
  for (const x of filas) {
    if (x.type_id !== ID_VACACION || x.status !== estado) continue;
    if (hasta && aFecha(x.dia) > hasta) continue;
    t += x.time_unit === "Horas" ? Number(x.q || 0) / HORAS_POR_DIA : Number(x.q || 0);
  }
  return t;
}

// Saldo de todos los colaboradores activos de un país (calculado desde las solicitudes)
async function balancePais(pais, area) {
  const hoy = hoyLocal();
  const datos = await datosBalance(pais, area);
  return datos.map(({ e, base, filas, historial }) => {
    const ganados = diasAcumulados(pais, base, hoy);
    const tomados = redondear(vacacionesHasta(filas, "Completada") + historial);
    return {
      "Código": e.codigo ?? "", "Colaborador": e.colaborador ?? "", "Correo": e.correo ?? "",
      "Área": e.area ?? "", "Departamento": e.departamento ?? "", "Puesto": e.puesto ?? "",
      "Fecha base": isoFecha(base) ?? "", "Años de servicio": base ? redondear((hoy - base) / (365 * DIA_MS)) : "",
      "Días ganados": ganados, "Días tomados": tomados,
      "En proceso (días)": redondear(vacacionesHasta(filas, "En Proceso")),
      "Saldo días": redondear(ganados - tomados),
    };
  });
}

// Saldo por mes del año en curso: solo hasta el mes actual + diciembre proyectado
const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
function encabezadoMensual() {
  const mesActual = hoyLocal().getUTCMonth(); // 0 = enero
  return ["Código", "Nombre", "Área", "Departamento", "Fecha de ingreso", ...MESES.slice(0, mesActual + 1), "Diciembre proyectado"];
}

async function balanceMensual(pais, area) {
  const hoy = hoyLocal();
  const anio = hoy.getUTCFullYear();
  const mesActual = hoy.getUTCMonth();
  const finDeMes = (mes) => new Date(Date.UTC(anio, mes + 1, 0)); // último día del mes
  const datos = await datosBalance(pais, area);
  return datos.map(({ e, base, filas, historial }) => {
    const saldoAl = (fecha) => redondear(diasAcumulados(pais, base, fecha) - vacacionesHasta(filas, "Completada", fecha) - historial);
    const fila = {
      "Código": e.codigo ?? "", "Nombre": e.colaborador ?? "", "Área": e.area ?? "", "Departamento": e.departamento ?? "",
      "Fecha de ingreso": isoFecha(base) ?? "",
    };
    for (let i = 0; i <= mesActual; i++) {
      // Mes cerrado: saldo al último día. Mes en curso: saldo a hoy.
      const corte = i === mesActual ? hoy : finDeMes(i);
      fila[MESES[i]] = base && corte >= base ? saldoAl(corte) : "";
    }
    // Proyección al 31 de diciembre con lo tomado hasta hoy
    const dic = finDeMes(11);
    fila["Diciembre proyectado"] = base && dic >= base ? saldoAl(dic) : "";
    return fila;
  });
}

// Excel de balance por área (solo activos): /api/empleados/exportar/balance?pais=HN&area=Sistemas
router.get("/exportar/balance", async (req, res) => {
  const pais = leerPais(req.query.pais);
  const area = texto(req.query.area);
  if (!paisValido(pais)) return res.status(400).json({ mensaje: "País inválido." });
  try {
    const filas = await balancePais(pais, area);
    const mensual = await balanceMensual(pais, area);
    enviarExcel(res, nombreArchivo(`Balance_${pais}_${area || "Todas_las_areas"}_${hoyTxt()}`) + ".xlsx", [
      ["Balance activos", filas],
      [`Saldo por mes ${hoyLocal().getUTCFullYear()}`, mensual, encabezadoMensual()],
      ["Cómo se calcula", [
        { "Concepto": "Días ganados", "Detalle": REGLAS_VACACIONES[pais]?.texto ?? "" },
        { "Concepto": "Fecha base", "Detalle": "Fecha de contrato; si no tiene, la fecha de ingreso." },
        { "Concepto": "Días tomados", "Detalle": "Solicitudes de Vacación en estado Completada desde la fecha base (incluye el historial anterior al sistema)." },
        { "Concepto": "Saldo días", "Detalle": "Días ganados − Días tomados." },
        { "Concepto": "Saldo por mes", "Detalle": "Saldo al último día de cada mes cerrado y, en el mes actual, saldo a hoy. Solo aparecen los meses hasta el mes en curso; vacío si aún no trabajaba." },
        { "Concepto": "Diciembre proyectado", "Detalle": "Saldo que tendrá al 31 de diciembre con los días tomados hasta hoy (no resta solicitudes En Proceso)." },
        { "Concepto": "Generado", "Detalle": hoyTxt() },
      ]],
    ]);
  } catch (err) { falla(res, err, "exportar el balance"); }
});

router.get("/meta", async (_req, res) => {
  try {
    res.json(await leerMeta());
  } catch (err) { falla(res, err, "leer la estructura de empleados"); }
});

// Recargar columnas (si se agregan columnas nuevas en SQL)
router.post("/meta/recargar", async (_req, res) => {
  metaCache = null;
  try { res.json(await leerMeta()); } catch (err) { falla(res, err, "recargar la estructura"); }
});

// Lista de empleados de un país
router.get("/", async (req, res) => {
  const pais = leerPais(req.query.pais);
  if (!paisValido(pais)) return res.status(400).json({ mensaje: "País inválido." });
  try {
    const meta = await leerMeta();
    const pool = await getPool();
    const orden = meta.mapa.nombre ? `[${meta.mapa.nombre}]` : "id_usuario";
    const r = await pool.request()
      .input("pais", sql.NVarChar(5), pais)
      .query(`SELECT ${listaColumnas(meta)} FROM ${TABLA} WHERE pais = @pais ORDER BY ${orden}`);
    res.json(r.recordset);
  } catch (err) { falla(res, err, "cargar los empleados"); }
});

// Un empleado
router.get("/:id", async (req, res) => {
  const id = idValido(req.params.id);
  const pais = leerPais(req.query.pais);
  if (!id || !paisValido(pais)) return res.status(400).json({ mensaje: "Datos inválidos." });
  try {
    const emp = await leerEmpleado(id, pais);
    if (!emp) return res.status(404).json({ mensaje: "Empleado no encontrado." });
    res.json(emp);
  } catch (err) { falla(res, err, "cargar el empleado"); }
});

// Modificar un empleado (solo los campos que cambiaron)
router.put("/:id", async (req, res) => {
  const id = idValido(req.params.id);
  const pais = leerPais(req.body?.pais);
  const usuario = texto(req.body?.usuario);
  const cambios = req.body?.cambios;
  if (!id || !paisValido(pais) || !usuario || !cambios || typeof cambios !== "object")
    return res.status(400).json({ mensaje: "Datos inválidos." });

  try {
    const meta = await leerMeta();
    const editables = new Map(meta.columnas.filter((c) => c.editable).map((c) => [c.name, c]));
    const campos = Object.keys(cambios).filter((k) => editables.has(k));
    if (campos.length === 0) return res.status(400).json({ mensaje: "No hay cambios para guardar." });

    const anterior = await leerEmpleado(id, pais);
    if (!anterior) return res.status(404).json({ mensaje: "Empleado no encontrado." });

    const pool = await getPool();
    const reqSql = pool.request().input("id", sql.Int, id).input("pais", sql.NVarChar(5), pais);
    const sets = campos.map((campo, i) => {
      const v = cambios[campo];
      const valor = v === null || v === undefined || (typeof v === "string" && v.trim() === "") ? null : String(v).trim();
      reqSql.input(`v${i}`, sql.NVarChar(sql.MAX), valor);
      return `[${campo}] = @v${i}`;
    });
    const nombres = meta.columnas.map((c) => c.name.toLowerCase());
    if (nombres.includes("modified")) sets.push("[Modified] = SYSDATETIME()");
    if (nombres.includes("modifiedby")) { reqSql.input("usuario", sql.NVarChar(150), usuario); sets.push("[ModifiedBy] = @usuario"); }

    await reqSql.query(`UPDATE ${TABLA} SET ${sets.join(", ")} WHERE id_usuario = @id AND pais = @pais`);

    // Historial de cambios (si la tabla existe)
    try {
      for (const campo of campos) {
        const antes = anterior[campo] instanceof Date ? anterior[campo].toISOString().slice(0, 10) : anterior[campo];
        const despues = cambios[campo];
        if (String(antes ?? "") === String(despues ?? "")) continue;
        await pool.request()
          .input("pais", sql.NVarChar(5), pais)
          .input("id", sql.Int, id)
          .input("campo", sql.NVarChar(128), campo)
          .input("antes", sql.NVarChar(sql.MAX), antes == null ? null : String(antes))
          .input("despues", sql.NVarChar(sql.MAX), despues == null ? null : String(despues))
          .input("usuario", sql.NVarChar(150), usuario)
          .query(`INSERT INTO [user].empleados_historial (pais, id_usuario, campo, valor_anterior, valor_nuevo, CreatedBy)
                  VALUES (@pais, @id, @campo, @antes, @despues, @usuario)`);
      }
    } catch (e) { console.warn("No se guardó el historial:", e.message); }

    res.json({ mensaje: "Empleado actualizado.", empleado: await leerEmpleado(id, pais) });
  } catch (err) { falla(res, err, "guardar los cambios"); }
});

/* ================= Rutas: vacaciones ================= */
router.get("/:id/vacaciones", async (req, res) => {
  const id = idValido(req.params.id);
  const pais = leerPais(req.query.pais);
  if (!id || !paisValido(pais)) return res.status(400).json({ mensaje: "Datos inválidos." });
  try {
    const resumen = await resumenVacaciones(id, pais);
    if (!resumen) return res.status(404).json({ mensaje: "Empleado no encontrado." });
    res.json({ resumen, registros: [] });
  } catch (err) { falla(res, err, "calcular las vacaciones"); }
});

// Saldo a futuro: /api/empleados/9/saldo?pais=HN&fecha=2026-12-31
router.get("/:id/saldo", async (req, res) => {
  const id = idValido(req.params.id);
  const pais = leerPais(req.query.pais);
  const fecha = texto(req.query.fecha);
  if (!id || !paisValido(pais) || !/^\d{4}-\d{2}-\d{2}$/.test(fecha))
    return res.status(400).json({ mensaje: "Indique una fecha válida." });
  try {
    const resumen = await resumenVacaciones(id, pais, fecha);
    if (!resumen) return res.status(404).json({ mensaje: "Empleado no encontrado." });
    res.json(resumen);
  } catch (err) { falla(res, err, "calcular el saldo"); }
});

/* ================= Rutas: solicitudes de un colaborador ================= */
async function solicitudesDe(id, pais) {
  const meta = await leerMeta();
  const emp = await leerEmpleado(id, pais);
  if (!emp) return null;
  const correo = meta.mapa.correo ? String(emp[meta.mapa.correo] ?? "").trim().toLowerCase() : "";
  if (!correo) return { emp, filas: [] };
  const pool = await getPool();
  const r = await pool.request().input("paisSol", sql.NVarChar(3), paisSolicitudes(pais)).input("correo", sql.NVarChar(150), correo)
    .query(sqlSolicitudes(meta.mapa, pais === "LV" ? "HN" : pais, "s.creator = @correo"));
  // Si el colaborador no aparece en el JOIN, se completan sus datos
  const filas = r.recordset.map((f) => ({
    ...f,
    codigo: f.codigo ?? (meta.mapa.codigo ? emp[meta.mapa.codigo] : null),
    colaborador: meta.mapa.nombre && emp[meta.mapa.nombre] ? emp[meta.mapa.nombre] : f.colaborador,
    area: f.area ?? (meta.mapa.area ? emp[meta.mapa.area] : null),
    departamento: f.departamento ?? (meta.mapa.departamento ? emp[meta.mapa.departamento] : null),
  }));
  // Evita duplicados si el correo está repetido en usuarios_regional
  const vistos = new Set();
  return { emp, filas: filas.filter((f) => !vistos.has(f.id_solicitud) && vistos.add(f.id_solicitud)) };
}

async function diasDe(idsSolicitud) {
  if (!idsSolicitud.length) return [];
  const pool = await getPool();
  const filas = [];
  for (let i = 0; i < idsSolicitud.length; i += 1000) {
    const lote = idsSolicitud.slice(i, i + 1000).map(Number).filter(Number.isInteger);
    if (!lote.length) continue;
    const r = await pool.request().query(`
      SELECT id_detail, id_request, ${FECHA_LOCAL("date_day")} AS fecha, day_type, quantity, hours, minutes, type
      FROM ${T_DETAIL} WHERE id_request IN (${lote.join(",")}) ORDER BY date_day`);
    filas.push(...r.recordset);
  }
  return filas;
}

router.get("/:id/solicitudes", async (req, res) => {
  const id = idValido(req.params.id);
  const pais = leerPais(req.query.pais);
  if (!id || !paisValido(pais)) return res.status(400).json({ mensaje: "Datos inválidos." });
  try {
    const r = await solicitudesDe(id, pais);
    if (!r) return res.status(404).json({ mensaje: "Empleado no encontrado." });
    res.json(r.filas);
  } catch (err) { falla(res, err, "cargar las solicitudes"); }
});

// Días de una solicitud (detalle)
router.get("/solicitudes/:idsol/dias", async (req, res) => {
  const idsol = idValido(req.params.idsol);
  if (!idsol) return res.status(400).json({ mensaje: "Datos inválidos." });
  try { res.json(await diasDe([idsol])); } catch (err) { falla(res, err, "cargar el detalle"); }
});

router.get("/:id/solicitudes/exportar", async (req, res) => {
  const id = idValido(req.params.id);
  const pais = leerPais(req.query.pais);
  if (!id || !paisValido(pais)) return res.status(400).json({ mensaje: "Datos inválidos." });
  try {
    const r = await solicitudesDe(id, pais);
    if (!r) return res.status(404).json({ mensaje: "Empleado no encontrado." });
    const meta = await leerMeta();
    const nombre = (meta.mapa.nombre && r.emp[meta.mapa.nombre]) || `colaborador_${id}`;
    const resumen = await resumenVacaciones(id, pais);
    const porId = new Map(r.filas.map((f) => [f.id_solicitud, f]));
    const dias = (await diasDe(r.filas.map((f) => f.id_solicitud))).map((d) => {
      const s = porId.get(d.id_request) ?? {};
      return {
        "N.° solicitud": s.sp_id ?? d.id_request, "Fecha": fechaXls(d.fecha), "Tipo de día": d.day_type ?? "",
        "Tipo": d.type ?? s.tipo ?? "", "Cantidad": d.quantity == null ? "" : Number(d.quantity),
        "Horas": d.hours == null ? "" : Number(d.hours), "Minutos": d.minutes == null ? "" : Number(d.minutes),
        "Estado solicitud": s.estado ?? "", "Motivo": s.motivo ?? "",
      };
    });
    const saldo = resumen ? [
      { "Concepto": "Colaborador", "Valor": nombre },
      { "Concepto": "País", "Valor": pais },
      { "Concepto": resumen.base_tipo === "contrato" ? "Fecha de contrato (base)" : "Fecha de ingreso (base)", "Valor": resumen.fecha_base ?? "" },
      { "Concepto": "Años de servicio", "Valor": resumen.anios_servicio ?? "" },
      { "Concepto": "Días ganados (ley)", "Valor": resumen.acumulado },
      { "Concepto": "Días de vacación tomados en el sistema", "Valor": resumen.dias_tomados_sistema },
      { "Concepto": "Días de historial anterior", "Valor": resumen.dias_tomados_historial },
      { "Concepto": "Total días tomados", "Valor": resumen.dias_tomados },
      { "Concepto": "SALDO DE DÍAS", "Valor": resumen.saldo },
      { "Concepto": "Días en proceso (pendientes de aprobar)", "Valor": resumen.dias_en_proceso },
      { "Concepto": "Saldo si se aprueban los pendientes", "Valor": resumen.saldo_despues_pendientes },
      { "Concepto": "Horas de ausencia aprobadas", "Valor": resumen.horas_tomadas },
      { "Concepto": "Ley aplicada", "Valor": resumen.regla },
      { "Concepto": "Calculado el", "Valor": hoyTxt() },
    ] : [];
    enviarExcel(res, nombreArchivo(`Solicitudes_${nombre}_${hoyTxt()}`) + ".xlsx", [
      ["Saldo", saldo, ["Concepto", "Valor"]],
      ["Solicitudes", r.filas.map(filaSolicitud), ENC_SOL],
      ["Detalle de días", dias],
      ["Resumen", resumenPorColaborador(r.filas)],
    ]);
  } catch (err) { falla(res, err, "exportar las solicitudes"); }
});

/* ================= Rutas: aprobadores (tabla regional) ================= */

router.get("/:id/aprobadores", async (req, res) => {
  const id = idValido(req.params.id);
  if (!id) return res.status(400).json({ mensaje: "Datos inválidos." });
  try {
    const meta = await leerMeta();
    const colCorreo = meta.mapa.correo ? `[${meta.mapa.correo}]` : null;
    const pool = await getPool();
    const filtroCorreo = colCorreo
      ? `OR a.correo_empleado = (SELECT LOWER(LTRIM(RTRIM(${colCorreo}))) FROM ${TABLA} WHERE id_usuario = @id)`
      : "";
    const r = await pool.request().input("id", sql.Int, id)
      .query(`SELECT a.id_registro, a.pais, a.id_app, COALESCE(p.nombre_es, a.app) AS app, a.orden,
                     a.id_aprobador, a.nombre_aprobador AS aprobador, a.correo_aprobador AS correo,
                     a.Created, a.CreatedBy
              FROM ${T_APROB} a
              LEFT JOIN ${T_APPS} p ON p.id_app = a.id_app
              WHERE a.id_usuario = @id ${filtroCorreo}
              ORDER BY a.id_app, a.orden, a.nombre_aprobador`);
    res.json(r.recordset);
  } catch (err) { falla(res, err, "cargar los aprobadores"); }
});

router.post("/:id/aprobadores", async (req, res) => {
  const id = idValido(req.params.id);
  const idAprobador = idValido(req.body?.id_aprobador);
  const idApp = idValido(req.body?.id_app);
  const orden = idValido(req.body?.orden) ?? 1;
  const { usuario } = req.body ?? {};
  const pais = leerPais(req.body?.pais);
  if (!id || !idAprobador || !idApp || !paisValido(pais) || !texto(usuario))
    return res.status(400).json({ mensaje: "Seleccione la app y el aprobador." });
  if (id === idAprobador) return res.status(400).json({ mensaje: "Un colaborador no puede ser su propio aprobador." });
  try {
    const meta = await leerMeta();
    const m = meta.mapa;
    if (!m.correo) return res.status(500).json({ mensaje: "No se encontró la columna de correo en usuarios_regional." });
    const col = (c) => (c ? `[${c}]` : "NULL");
    const pool = await getPool();
    const r = await pool.request()
      .input("pais", sql.NVarChar(5), pais)
      .input("id", sql.Int, id)
      .input("app", sql.Int, idApp)
      .input("apr", sql.Int, idAprobador)
      .input("orden", sql.Int, orden)
      .input("usuario", sql.NVarChar(150), texto(usuario))
      .query(`
        DECLARE @ce NVARCHAR(150), @ca NVARCHAR(150);
        SELECT @ce = LOWER(LTRIM(RTRIM(${col(m.correo)}))) FROM ${TABLA} WHERE id_usuario = @id;
        SELECT @ca = LOWER(LTRIM(RTRIM(${col(m.correo)}))) FROM ${TABLA} WHERE id_usuario = @apr;
        IF @ce IS NULL OR @ca IS NULL OR @ce = '' OR @ca = ''
          BEGIN SELECT 'SIN_CORREO' AS r; RETURN; END
        IF OBJECT_ID('[user].apps_aprobacion_pais','U') IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM [user].apps_aprobacion_pais WHERE id_app = @app AND pais = @pais)
          BEGIN SELECT 'APP_PAIS' AS r; RETURN; END
        IF EXISTS (SELECT 1 FROM ${T_APROB} WHERE correo_empleado = @ce AND id_app = @app AND correo_aprobador = @ca)
          BEGIN SELECT 'EXISTE' AS r; RETURN; END
        INSERT INTO ${T_APROB}
          (pais, id_app, app, orden, id_usuario, cod_user_empleado, nombre_empleado, correo_empleado,
           id_aprobador, cod_user_aprobador, nombre_aprobador, correo_aprobador, azure, origen_lista, CreatedBy)
        SELECT @pais, @app, (SELECT nombre FROM ${T_APPS} WHERE id_app = @app), @orden,
               e.id_usuario, TRY_CAST(e.${col(m.codigo)} AS BIGINT), e.${col(m.nombre)}, @ce,
               a.id_usuario, TRY_CAST(a.${col(m.codigo)} AS BIGINT), a.${col(m.nombre)}, @ca,
               N'si', N'app-react', @usuario
        FROM ${TABLA} e CROSS JOIN ${TABLA} a
        WHERE e.id_usuario = @id AND a.id_usuario = @apr;
        SELECT 'OK' AS r;`);
    const estado = r.recordset?.[0]?.r;
    if (estado === "SIN_CORREO") return res.status(400).json({ mensaje: "El colaborador o el aprobador no tiene correo registrado." });
    if (estado === "APP_PAIS") return res.status(400).json({ mensaje: "Esa app no aplica para este país." });
    if (estado === "EXISTE") return res.status(409).json({ mensaje: "Ese aprobador ya está asignado para esa app." });
    res.status(201).json({ mensaje: "Aprobador agregado." });
  } catch (err) { falla(res, err, "agregar el aprobador"); }
});

router.delete("/aprobadores/:ida", async (req, res) => {
  const ida = idValido(req.params.ida);
  if (!ida) return res.status(400).json({ mensaje: "Datos inválidos." });
  try {
    const pool = await getPool();
    const r = await pool.request().input("ida", sql.Int, ida)
      .query(`DELETE FROM ${T_APROB} WHERE id_registro = @ida`);
    if (r.rowsAffected[0] === 0) return res.status(404).json({ mensaje: "Registro no encontrado." });
    res.json({ mensaje: "Aprobador quitado." });
  } catch (err) { falla(res, err, "quitar el aprobador"); }
});

/* ================= Rutas: historial ================= */
router.get("/:id/historial", async (req, res) => {
  const id = idValido(req.params.id);
  const pais = leerPais(req.query.pais);
  if (!id || !paisValido(pais)) return res.status(400).json({ mensaje: "Datos inválidos." });
  try {
    const pool = await getPool();
    const r = await pool.request().input("id", sql.Int, id).input("pais", sql.NVarChar(5), pais)
      .query(`SELECT TOP 200 id_historial, campo, valor_anterior, valor_nuevo, Created, CreatedBy
              FROM [user].empleados_historial WHERE id_usuario = @id AND pais = @pais
              ORDER BY Created DESC, id_historial DESC`);
    res.json(r.recordset);
  } catch (err) { falla(res, err, "cargar el historial"); }
});

export default router;
