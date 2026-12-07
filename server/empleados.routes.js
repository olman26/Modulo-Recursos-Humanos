import { Router } from "express";
import { getPool, sql } from "../db.js";

const router = Router();

/* ================= Configuración ================= */
const TABLA = "[user].usuarios_regional";
const PAISES_VALIDOS = ["HN", "SV", "NIC"];
const NO_EDITABLES = ["id_usuario", "pais", "password_hash", "created", "createdby", "modified", "modifiedby"];
const HORAS_POR_DIA = 8;

// Días de vacaciones por año de servicio, según la ley laboral de cada país.
const REGLAS_VACACIONES = {
  HN: { texto: "Código de Trabajo de Honduras: 10 días el 1.er año, 12 el 2.º, 15 el 3.º y 20 del 4.º en adelante.", dias: (anio) => (anio === 1 ? 10 : anio === 2 ? 12 : anio === 3 ? 15 : 20) },
  SV: { texto: "Código de Trabajo de El Salvador: 15 días por cada año de servicio.", dias: () => 15 },
  NIC: { texto: "Código del Trabajo de Nicaragua: 30 días por año (15 días cada 6 meses).", dias: () => 30 },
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
const paisValido = (p) => PAISES_VALIDOS.includes(p);
const redondear = (n) => Math.round(n * 100) / 100;

function falla(res, err, accion) {
  console.error(`Error al ${accion}:`, err);
  if (err?.number === 208)
    return res.status(500).json({ mensaje: "Falta crear las tablas nuevas en SQL (vacaciones / aprobadores / historial). Ejecute el script SQL." });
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

async function resumenVacaciones(id, pais, hastaTexto) {
  const meta = await leerMeta();
  const emp = await leerEmpleado(id, pais);
  if (!emp) return null;
  const ingreso = meta.mapa.ingreso ? aFecha(emp[meta.mapa.ingreso]) : null;
  const hoy = aFecha(new Date());
  const hasta = hastaTexto ? aFecha(hastaTexto) : hoy;

  const pool = await getPool();
  const r = await pool.request()
    .input("id", sql.Int, id)
    .input("pais", sql.NVarChar(5), pais)
    .query(`SELECT ISNULL(SUM(dias),0) AS dias, ISNULL(SUM(horas),0) AS horas
            FROM [user].vacaciones WHERE id_usuario = @id AND pais = @pais`);
  const dias = Number(r.recordset[0].dias);
  const horas = Number(r.recordset[0].horas);
  const acumulado = diasAcumulados(pais, ingreso, hasta);
  return {
    fecha_ingreso: ingreso ? ingreso.toISOString().slice(0, 10) : null,
    fecha_calculo: hasta ? hasta.toISOString().slice(0, 10) : null,
    acumulado,
    dias_tomados: redondear(dias),
    horas_tomadas: redondear(horas),
    saldo: redondear(acumulado - dias - horas / HORAS_POR_DIA),
    regla: REGLAS_VACACIONES[pais]?.texto ?? "",
    horas_por_dia: HORAS_POR_DIA,
  };
}

/* ================= Rutas: empleados ================= */
// Columnas y columnas clave detectadas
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
  const pais = texto(req.query.pais);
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
  const pais = texto(req.query.pais);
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
  const pais = texto(req.body?.pais);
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
  const pais = texto(req.query.pais);
  if (!id || !paisValido(pais)) return res.status(400).json({ mensaje: "Datos inválidos." });
  try {
    const resumen = await resumenVacaciones(id, pais);
    if (!resumen) return res.status(404).json({ mensaje: "Empleado no encontrado." });
    const pool = await getPool();
    const r = await pool.request()
      .input("id", sql.Int, id)
      .input("pais", sql.NVarChar(5), pais)
      .query(`SELECT id_vacacion, fecha_inicio, fecha_fin, dias, horas, comentario, Created, CreatedBy
              FROM [user].vacaciones WHERE id_usuario = @id AND pais = @pais
              ORDER BY fecha_inicio DESC, id_vacacion DESC`);
    res.json({ resumen, registros: r.recordset });
  } catch (err) { falla(res, err, "cargar las vacaciones"); }
});

// Saldo a futuro: /api/empleados/9/saldo?pais=HN&fecha=2026-12-31
router.get("/:id/saldo", async (req, res) => {
  const id = idValido(req.params.id);
  const pais = texto(req.query.pais);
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
  const { pais, usuario, fecha_inicio, fecha_fin, comentario } = req.body ?? {};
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
  const pais = texto(req.query.pais);
  if (!idv || !paisValido(pais)) return res.status(400).json({ mensaje: "Datos inválidos." });
  try {
    const pool = await getPool();
    const r = await pool.request().input("idv", sql.Int, idv).input("pais", sql.NVarChar(5), pais)
      .query("DELETE FROM [user].vacaciones WHERE id_vacacion = @idv AND pais = @pais");
    if (r.rowsAffected[0] === 0) return res.status(404).json({ mensaje: "Registro no encontrado." });
    res.json({ mensaje: "Registro eliminado." });
  } catch (err) { falla(res, err, "eliminar el registro"); }
});

/* ================= Rutas: aprobadores ================= */
router.get("/:id/aprobadores", async (req, res) => {
  const id = idValido(req.params.id);
  const pais = texto(req.query.pais);
  if (!id || !paisValido(pais)) return res.status(400).json({ mensaje: "Datos inválidos." });
  try {
    const meta = await leerMeta();
    const colNombre = meta.mapa.nombre ? `u.[${meta.mapa.nombre}]` : "NULL";
    const colCorreo = meta.mapa.correo ? `u.[${meta.mapa.correo}]` : "NULL";
    const pool = await getPool();
    const r = await pool.request().input("id", sql.Int, id).input("pais", sql.NVarChar(5), pais)
      .query(`SELECT a.id_registro, a.app, a.id_aprobador, ${colNombre} AS aprobador, ${colCorreo} AS correo, a.Created, a.CreatedBy
              FROM [user].aprobadores a
              LEFT JOIN ${TABLA} u ON u.id_usuario = a.id_aprobador
              WHERE a.id_usuario = @id AND a.pais = @pais
              ORDER BY a.app, aprobador`);
    res.json(r.recordset);
  } catch (err) { falla(res, err, "cargar los aprobadores"); }
});

router.post("/:id/aprobadores", async (req, res) => {
  const id = idValido(req.params.id);
  const idAprobador = idValido(req.body?.id_aprobador);
  const app = texto(req.body?.app);
  const { pais, usuario } = req.body ?? {};
  if (!id || !idAprobador || !app || !paisValido(pais) || !texto(usuario))
    return res.status(400).json({ mensaje: "Seleccione la app y el aprobador." });
  if (id === idAprobador) return res.status(400).json({ mensaje: "Un colaborador no puede ser su propio aprobador." });
  try {
    const pool = await getPool();
    await pool.request()
      .input("pais", sql.NVarChar(5), pais)
      .input("id", sql.Int, id)
      .input("app", sql.NVarChar(100), app)
      .input("apr", sql.Int, idAprobador)
      .input("usuario", sql.NVarChar(150), texto(usuario))
      .query(`INSERT INTO [user].aprobadores (pais, id_usuario, app, id_aprobador, CreatedBy)
              VALUES (@pais, @id, @app, @apr, @usuario)`);
    res.status(201).json({ mensaje: "Aprobador agregado." });
  } catch (err) { falla(res, err, "agregar el aprobador"); }
});

router.delete("/aprobadores/:ida", async (req, res) => {
  const ida = idValido(req.params.ida);
  const pais = texto(req.query.pais);
  if (!ida || !paisValido(pais)) return res.status(400).json({ mensaje: "Datos inválidos." });
  try {
    const pool = await getPool();
    const r = await pool.request().input("ida", sql.Int, ida).input("pais", sql.NVarChar(5), pais)
      .query("DELETE FROM [user].aprobadores WHERE id_registro = @ida AND pais = @pais");
    if (r.rowsAffected[0] === 0) return res.status(404).json({ mensaje: "Registro no encontrado." });
    res.json({ mensaje: "Aprobador quitado." });
  } catch (err) { falla(res, err, "quitar el aprobador"); }
});

/* ================= Rutas: historial ================= */
router.get("/:id/historial", async (req, res) => {
  const id = idValido(req.params.id);
  const pais = texto(req.query.pais);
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
