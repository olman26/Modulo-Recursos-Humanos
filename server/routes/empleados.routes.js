import { Router } from "express";
import { getPool, sql } from "../db.js";

const router = Router();

/* ================= Configuración ================= */
const TABLA = "[user].usuarios_regional";
const PAISES_VALIDOS = ["HN", "SV", "NI", "LV"];
const NO_EDITABLES = ["id_usuario", "pais", "password_hash", "created", "createdby", "modified", "modifiedby"];
const HORAS_POR_DIA = 8;

// Días de vacaciones por año de servicio, según la ley laboral de cada país.
const REGLAS_VACACIONES = {
  HN: { texto: "Código de Trabajo de Honduras: 10 días el 1.er año, 12 el 2.º, 15 el 3.º y 20 del 4.º en adelante.", dias: (anio) => (anio === 1 ? 10 : anio === 2 ? 12 : anio === 3 ? 15 : 20) },
  SV: { texto: "Código de Trabajo de El Salvador: 15 días por cada año de servicio.", dias: () => 15 },
  LV: { texto: "Loveo (Código de Trabajo de Honduras): 10 días el 1.er año, 12 el 2.º, 15 el 3.º y 20 del 4.º en adelante.", dias: (anio) => (anio === 1 ? 10 : anio === 2 ? 12 : anio === 3 ? 15 : 20) },
  NI: { texto: "Código del Trabajo de Nicaragua: 30 días por año (15 días cada 6 meses).", dias: () => 30 },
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

/* ================= Cálculo de vacaciones ================= */
function aFecha(v) {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(String(v).slice(0, 10) + "T00:00:00Z");
  return isNaN(d.getTime()) ? null : new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}
const sumarAnios = (d, n) => new Date(Date.UTC(d.getUTCFullYear() + n, d.getUTCMonth(), d.getUTCDate()));

function diasAcumulados(pais, ingreso, hasta) {
  const regla = REGLAS_VACACIONES[pais];
  if (!regla || !ingreso || !hasta || hasta <= ingreso) return 0;
  let total = 0;
  for (let anio = 1; anio <= 80; anio++) {
    const inicio = sumarAnios(ingreso, anio - 1);
    const fin = sumarAnios(ingreso, anio);
    if (hasta >= fin) { total += regla.dias(anio); continue; }
    total += (regla.dias(anio) * (hasta - inicio)) / (fin - inicio);
    break;
  }
  return redondear(total);
}

const T_BALANCE = "[user].vacaciones_balance";
const isoFecha = (d) => (d ? d.toISOString().slice(0, 10) : null);

// Ejecuta una consulta; si la tabla todavía no existe (error 208) devuelve null
async function consultaOpcional(fn) {
  try { return await fn(); } catch (err) { if (err?.number === 208) return null; throw err; }
}

// Fila de [user].vacaciones_balance del colaborador (por id_usuario o por correo)
async function leerBalance(id, correo) {
  const pool = await getPool();
  return consultaOpcional(async () => {
    const r = await pool.request()
      .input("id", sql.Int, id)
      .input("correo", sql.NVarChar(150), (correo || "").trim().toLowerCase())
      .query(`SELECT TOP 1 * FROM ${T_BALANCE}
              WHERE id_usuario = @id OR (@correo <> '' AND correo = @correo)
              ORDER BY CASE WHEN id_usuario = @id THEN 0 ELSE 1 END, Modified DESC`);
    return r.recordset[0] ?? null;
  });
}

// Vacaciones registradas en la app nueva (opcionalmente solo después de una fecha)
async function tomasNuevas(id, pais, desde) {
  const pool = await getPool();
  const r = await consultaOpcional(() => pool.request()
    .input("id", sql.Int, id)
    .input("pais", sql.NVarChar(5), pais)
    .input("desde", sql.DateTime2, desde ?? new Date(0))
    .query(`SELECT ISNULL(SUM(dias),0) AS dias, ISNULL(SUM(horas),0) AS horas
            FROM [user].vacaciones WHERE id_usuario = @id AND pais = @pais AND Created > @desde`));
  const fila = r?.recordset?.[0] ?? { dias: 0, horas: 0 };
  return { dias: Number(fila.dias), horas: Number(fila.horas) };
}

function proximoAniversario(ingreso, hoy) {
  if (!ingreso) return null;
  for (let n = 1; n <= 80; n++) {
    const d = sumarAnios(ingreso, n);
    if (d > hoy) return { fecha: d, anio: n };
  }
  return null;
}

async function resumenVacaciones(id, pais, hastaTexto) {
  const meta = await leerMeta();
  const emp = await leerEmpleado(id, pais);
  if (!emp) return null;
  const correo = meta.mapa.correo ? String(emp[meta.mapa.correo] ?? "") : "";
  const balance = await leerBalance(id, correo);

  const ingreso = aFecha(balance?.fecha_ingreso) ?? (meta.mapa.ingreso ? aFecha(emp[meta.mapa.ingreso]) : null);
  const hoy = aFecha(new Date());
  const hasta = hastaTexto ? aFecha(hastaTexto) : hoy;
  const regla = REGLAS_VACACIONES[pais];

  let base;
  if (balance) {
    // Saldo oficial migrado de SharePoint, menos lo registrado en la app nueva después de esa fecha
    const nuevas = await tomasNuevas(id, pais, balance.Modified ?? balance.Created);
    base = {
      fuente: "balance",
      actualizado: balance.Modified ?? balance.Created,
      acumulado: redondear(Number(balance.dias_proporcionales)),
      dias_tomados: redondear(Number(balance.dias_tomados) + nuevas.dias),
      dias_tomados_historial: redondear(Number(balance.dias_tomados_historial)),
      horas_tomadas: redondear(Number(balance.horas_ausencia) + nuevas.horas),
      saldo: redondear(Number(balance.saldo) - nuevas.dias - nuevas.horas / HORAS_POR_DIA),
    };
  } else {
    // Sin balance migrado: se calcula con la ley del país
    const nuevas = await tomasNuevas(id, pais, null);
    const acumulado = diasAcumulados(pais, ingreso, hoy);
    base = {
      fuente: "calculado",
      actualizado: null,
      acumulado,
      dias_tomados: redondear(nuevas.dias),
      dias_tomados_historial: 0,
      horas_tomadas: redondear(nuevas.horas),
      saldo: redondear(acumulado - nuevas.dias - nuevas.horas / HORAS_POR_DIA),
    };
  }

  // Días que se ganan entre hoy y la fecha consultada
  const ganados = hasta && hasta > hoy ? redondear(diasAcumulados(pais, ingreso, hasta) - diasAcumulados(pais, ingreso, hoy)) : 0;
  const prox = proximoAniversario(ingreso, hoy);
  const anios = ingreso ? (hoy - ingreso) / (365.25 * 86400000) : null;

  return {
    ...base,
    fecha_ingreso: isoFecha(ingreso),
    fecha_calculo: isoFecha(hasta),
    dias_ganados_periodo: ganados,
    saldo_futuro: redondear(base.saldo + ganados),
    anios_servicio: anios === null ? null : redondear(anios),
    dias_por_anio: regla && prox ? regla.dias(prox.anio) : null,
    proximo_aniversario: prox ? isoFecha(prox.fecha) : null,
    regla: regla?.texto ?? "",
    horas_por_dia: HORAS_POR_DIA,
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

// Balance de vacaciones de todo un país: /api/empleados/vacaciones-balance?pais=HN
router.get("/vacaciones-balance", async (req, res) => {
  const pais = leerPais(req.query.pais);
  if (!paisValido(pais)) return res.status(400).json({ mensaje: "País inválido." });
  try {
    const pool = await getPool();
    const r = await pool.request().input("pais", sql.NVarChar(5), pais)
      .query(`SELECT id_balance, id_usuario, cod_user, nombre, correo, area, fecha_ingreso, activo,
                     dias_proporcionales, dias_tomados, horas_ausencia, saldo, Modified
              FROM ${T_BALANCE} WHERE pais = @pais ORDER BY saldo DESC`);
    res.json(r.recordset);
  } catch (err) { falla(res, err, "cargar el balance de vacaciones"); }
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
    const pool = await getPool();
    const r = await consultaOpcional(() => pool.request()
      .input("id", sql.Int, id)
      .input("pais", sql.NVarChar(5), pais)
      .query(`SELECT id_vacacion, fecha_inicio, fecha_fin, dias, horas, comentario, Created, CreatedBy
              FROM [user].vacaciones WHERE id_usuario = @id AND pais = @pais
              ORDER BY fecha_inicio DESC, id_vacacion DESC`));
    res.json({ resumen, registros: r?.recordset ?? [] });
  } catch (err) { falla(res, err, "cargar las vacaciones"); }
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

router.post("/:id/vacaciones", async (req, res) => {
  const id = idValido(req.params.id);
  const { usuario, fecha_inicio, fecha_fin, comentario } = req.body ?? {};
  const pais = leerPais(req.body?.pais);
  const dias = Number(req.body?.dias ?? 0);
  const horas = Number(req.body?.horas ?? 0);
  if (!id || !paisValido(pais) || !texto(usuario)) return res.status(400).json({ mensaje: "Datos inválidos." });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto(fecha_inicio))) return res.status(400).json({ mensaje: "La fecha de inicio es obligatoria." });
  if (!(dias >= 0) || !(horas >= 0) || dias + horas === 0) return res.status(400).json({ mensaje: "Indique días u horas tomadas." });
  try {
    const pool = await getPool();
    await pool.request()
      .input("pais", sql.NVarChar(5), pais)
      .input("id", sql.Int, id)
      .input("ini", sql.Date, texto(fecha_inicio))
      .input("fin", sql.Date, texto(fecha_fin) || texto(fecha_inicio))
      .input("dias", sql.Decimal(6, 2), dias)
      .input("horas", sql.Decimal(6, 2), horas)
      .input("comentario", sql.NVarChar(500), texto(comentario) || null)
      .input("usuario", sql.NVarChar(150), texto(usuario))
      .query(`INSERT INTO [user].vacaciones (pais, id_usuario, fecha_inicio, fecha_fin, dias, horas, comentario, CreatedBy)
              VALUES (@pais, @id, @ini, @fin, @dias, @horas, @comentario, @usuario)`);
    res.status(201).json({ mensaje: "Vacaciones registradas." });
  } catch (err) { falla(res, err, "registrar las vacaciones"); }
});

router.delete("/vacaciones/:idv", async (req, res) => {
  const idv = idValido(req.params.idv);
  const pais = leerPais(req.query.pais);
  if (!idv || !paisValido(pais)) return res.status(400).json({ mensaje: "Datos inválidos." });
  try {
    const pool = await getPool();
    const r = await pool.request().input("idv", sql.Int, idv).input("pais", sql.NVarChar(5), pais)
      .query("DELETE FROM [user].vacaciones WHERE id_vacacion = @idv AND pais = @pais");
    if (r.rowsAffected[0] === 0) return res.status(404).json({ mensaje: "Registro no encontrado." });
    res.json({ mensaje: "Registro eliminado." });
  } catch (err) { falla(res, err, "eliminar el registro"); }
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
