import { Router } from "express";
import { getPool, sql } from "../db.js";

/* =====================================================================
   NUEVO INGRESO
   GET  /api/nuevo-ingreso/datos?pais=HN   -> último código, jefes y listas
   POST /api/nuevo-ingreso                 -> guarda el colaborador
   GET  /api/nuevo-ingreso/diagnostico     -> qué campo va a qué columna
   ===================================================================== */
const router = Router();
const TABLA = "[user].usuarios_regional";
const PAISES_VALIDOS = ["HN", "SV", "NI", "LV"];

const texto = (v) => (typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim());
// La pantalla manda "NIC" para Nicaragua; en usuarios_regional se guarda "NI"
const leerPais = (v) => {
  const p = texto(v).toUpperCase();
  return p === "NIC" ? "NI" : p;
};
const q = (c) => `[${String(c).replace(/]/g, "]]")}]`;

// Campo del formulario -> nombres posibles de la columna en usuarios_regional
const CAMPOS = {
  cod_user: ["cod_user", "codigo", "employee_code"],
  name: ["name", "nombre", "full_name"],
  email: ["email", "correo"],
  identification: ["identification", "identificacion", "dni"],
  tax_number: ["tax_number", "rtn", "nit"],
  social_security_number: ["social_security_number", "ihss", "seguro_social"],
  date_of_birth: ["date_of_birth", "birth_date", "fecha_nacimiento"],
  marital_status: ["marital_status", "estado_civil"],
  genero: ["genero", "gender"],
  admission_date: ["admission_date", "hire_date", "fecha_ingreso", "date_of_admission", "entry_date"],
  contract_date: ["contract_date", "fecha_contratacion"],
  contract_type: ["contract_type", "tipo_contrato"],
  organization: ["organization", "organizacion"],
  head_office: ["head_office", "oficina", "office"],
  id_area: ["id_area"],
  area: ["area", "area_name"],
  id_department: ["id_department", "id_departamento"],
  department: ["department", "departamento"],
  id_position: ["id_position", "id_posicion", "position_id"],
  position: ["position", "puesto", "posicion"],
  immediate_boss: ["immediate_boss", "jefe_inmediato", "boss", "jefe"],
  area_correo: ["area_correo", "correo_jefe", "boss_email"],
  category: ["category", "categoria"],
  workday: ["workday", "jornada"],
  bank: ["bank", "banco"],
  bankaccount: ["bankaccount", "bank_account", "cuenta_bancaria"],
  department_geographic: ["department_geographic", "departamento_residencia", "depto_residencia"],
  municipality: ["municipality", "municipio"],
  city: ["city", "ciudad"],
  neighborhood: ["neighborhood", "colonia"],
  address: ["address", "direccion"],
  type_of_vehicle: ["type_of_vehicle", "vehicle_type", "tipo_vehiculo"],
  license_number: ["license_number", "licencia"],
  fuel_type: ["fuel_type", "combustible"],
  insure_date: ["insure_date", "insurance_date"],
  overtime_work: ["overtime_work", "horas_extra"],
  homeoffice: ["homeoffice", "home_office"],
  sure: ["sure", "seguro", "insurance"],
};
const NUMERICOS = ["int", "bigint", "smallint", "tinyint", "decimal", "numeric", "float", "real"];

/* ---------- Columnas reales de la tabla (se leen una vez) ---------- */
let metaCache = null;
async function leerMeta() {
  if (metaCache) return metaCache;
  const pool = await getPool();
  const r = await pool.request().query(`
    SELECT c.COLUMN_NAME AS name, c.DATA_TYPE AS type,
           COLUMNPROPERTY(OBJECT_ID('[user].usuarios_regional'), c.COLUMN_NAME, 'IsIdentity') AS identidad,
           COLUMNPROPERTY(OBJECT_ID('[user].usuarios_regional'), c.COLUMN_NAME, 'IsComputed') AS calculada
    FROM INFORMATION_SCHEMA.COLUMNS c
    WHERE c.TABLE_SCHEMA = 'user' AND c.TABLE_NAME = 'usuarios_regional'`);
  const cols = new Map(r.recordset.map((c) => [c.name.toLowerCase(), c]));
  const busca = (lista) => lista.map((n) => cols.get(n.toLowerCase())).find((c) => c && !c.identidad && !c.calculada) ?? null;

  const mapa = {};
  const faltan = [];
  for (const [campo, nombres] of Object.entries(CAMPOS)) {
    const c = busca(nombres);
    if (c) mapa[campo] = c; else faltan.push(campo);
  }
  metaCache = {
    mapa,
    faltan,
    pais: cols.get("pais"),
    activo: busca(["active", "activo", "status", "estado"]),
    creado: busca(["Created", "created_at", "fecha_creacion"]),
    creadoPor: busca(["CreatedBy", "created_by", "creado_por"]),
  };
  return metaCache;
}

// Valor del formulario -> valor para la columna según su tipo
function convertir(col, v) {
  if (typeof v === "boolean") {
    if (col.type === "bit" || NUMERICOS.includes(col.type)) return v ? 1 : 0;
    return v ? "1" : "0";
  }
  const t = texto(v);
  return t === "" ? null : t;
}

function falla(res, err, accion) {
  console.error(`Error al ${accion}:`, err);
  if (err?.number === 2627 || err?.number === 2601) return res.status(409).json({ error: "Ya existe un colaborador con esos datos." });
  if (err?.number === 245 || err?.number === 241 || err?.number === 8114)
    return res.status(400).json({ error: "Algún dato no tiene el formato correcto (revise fechas y números)." });
  if (err?.number === 515) return res.status(400).json({ error: `Falta un dato obligatorio en la base: ${err.message}` });
  return res.status(500).json({ error: `No se pudo ${accion}: ${err.message}` });
}

/* ---------- Datos para la pantalla ---------- */
router.get("/datos", async (req, res) => {
  const pais = leerPais(req.query.pais);
  if (!PAISES_VALIDOS.includes(pais)) return res.status(400).json({ error: "País inválido." });
  try {
    const m = await leerMeta();
    const pool = await getPool();
    const respuesta = { ultimo: null, sugerido: null, jefes: [], valores: {} };

    // 1) Código sugerido: el siguiente al ÚLTIMO colaborador registrado (por fecha de creación),
    //    no al número más alto. Así los códigos especiales (5000, 7000, 10000...) no lo desordenan.
    if (m.mapa.cod_user) {
      const cod = `TRY_CAST(CAST(${q(m.mapa.cod_user.name)} AS NVARCHAR(50)) AS BIGINT)`;
      const nombre = m.mapa.name ? q(m.mapa.name.name) : "NULL";
      const orden = m.creado ? `${q(m.creado.name)} DESC, id_usuario DESC` : "id_usuario DESC";
      const r = await pool.request().input("pais", sql.NVarChar(5), pais).query(`
        SELECT ${cod} AS codigo, ${nombre} AS nombre FROM ${TABLA}
        WHERE pais = @pais AND ${cod} BETWEEN 1 AND 99999999
        ORDER BY ${orden};`);
      const filas = r.recordset;
      if (filas.length) {
        const usados = new Set(filas.map((f) => Number(f.codigo)));
        const ultimo = filas[0];
        let siguiente = Number(ultimo.codigo) + 1;
        while (usados.has(siguiente)) siguiente++;
        const maximo = Math.max(...usados);
        respuesta.ultimo = { codigo: String(ultimo.codigo), nombre: ultimo.nombre, maximo: String(maximo) };
        respuesta.sugerido = String(siguiente);
      }
    }

    // 2) Jefes: colaboradores que tienen personal a cargo (por nombre o por correo)
    const { immediate_boss: cJefe, name: cNom, email: cMail, position: cPuesto, department: cDep } = m.mapa;
    if (cJefe && cNom) {
      const jefe = `LOWER(LTRIM(RTRIM(CAST(x.${q(cJefe.name)} AS NVARCHAR(300)))))`;
      const porNombre = `LOWER(LTRIM(RTRIM(CAST(u.${q(cNom.name)} AS NVARCHAR(300)))))`;
      const porCorreo = cMail ? `LOWER(LTRIM(RTRIM(CAST(u.${q(cMail.name)} AS NVARCHAR(300)))))` : "NULL";
      const cCod = m.mapa.cod_user;
      const porCodigo = cCod ? `LTRIM(RTRIM(CAST(u.${q(cCod.name)} AS NVARCHAR(300))))` : "NULL";
      const activoU = m.activo ? `AND CAST(u.${q(m.activo.name)} AS NVARCHAR(20)) IN ('1','true','True','Activo','activo')` : "";
      const r = await pool.request().input("pais", sql.NVarChar(5), pais).query(`
        SELECT u.id_usuario, u.pais,
               u.${q(cNom.name)} AS nombre,
               ${cMail ? `u.${q(cMail.name)}` : "NULL"} AS correo,
               ${cPuesto ? `u.${q(cPuesto.name)}` : "NULL"} AS puesto,
               ${cDep ? `u.${q(cDep.name)}` : "NULL"} AS departamento,
               ${cCod ? `u.${q(cCod.name)}` : "NULL"} AS codigo,
               COUNT(*) AS a_cargo,
               SUM(CASE WHEN ${jefe} = ${porCodigo} THEN 1 ELSE 0 END) AS por_codigo,
               SUM(CASE WHEN ${jefe} = ${porCorreo} THEN 1 ELSE 0 END) AS por_correo
        FROM ${TABLA} u
        JOIN ${TABLA} x ON x.pais = @pais AND x.id_usuario <> u.id_usuario
                       AND ${jefe} <> '' AND (${jefe} = ${porNombre} OR ${jefe} = ${porCorreo} OR ${jefe} = ${porCodigo})
        WHERE 1 = 1 ${activoU}
        GROUP BY u.id_usuario, u.pais, u.${q(cNom.name)} ${cMail ? `, u.${q(cMail.name)}` : ""}
                 ${cPuesto ? `, u.${q(cPuesto.name)}` : ""} ${cDep ? `, u.${q(cDep.name)}` : ""} ${cCod ? `, u.${q(cCod.name)}` : ""}
        ORDER BY nombre;`);
      // Se guarda igual que en los registros existentes: por nombre, por correo o por código
      const total = r.recordset.reduce((s, j) => s + j.a_cargo, 0);
      const totalCorreo = r.recordset.reduce((s, j) => s + j.por_correo, 0);
      const totalCodigo = r.recordset.reduce((s, j) => s + j.por_codigo, 0);
      const forma = total > 0 && totalCodigo / total > 0.5 ? "codigo" : total > 0 && totalCorreo / total > 0.5 ? "correo" : "nombre";
      respuesta.jefes = r.recordset.map((j) => ({
        id_usuario: j.id_usuario,
        pais: j.pais,
        nombre: j.nombre,
        correo: j.correo,
        puesto: j.puesto,
        departamento: j.departamento,
        a_cargo: j.a_cargo,
        valor: forma === "codigo" && j.codigo != null ? String(j.codigo) : forma === "correo" && j.correo ? j.correo : j.nombre,
      }));
    }

    // 3) Valores que ya existen en la base (para completar las listas)
    for (const campo of ["head_office", "bank", "category", "workday"]) {
      const c = m.mapa[campo];
      if (!c) continue;
      const r = await pool.request().input("pais", sql.NVarChar(5), pais).query(`
        SELECT DISTINCT LTRIM(RTRIM(CAST(${q(c.name)} AS NVARCHAR(200)))) AS v FROM ${TABLA}
        WHERE pais = @pais AND ${q(c.name)} IS NOT NULL AND LTRIM(RTRIM(CAST(${q(c.name)} AS NVARCHAR(200)))) <> ''`);
      respuesta.valores[campo] = r.recordset.map((x) => x.v);
    }

    res.json(respuesta);
  } catch (err) { falla(res, err, "cargar los datos de nuevo ingreso"); }
});

/* ---------- Guardar colaborador ---------- */
router.post("/", async (req, res) => {
  const b = req.body ?? {};
  const pais = leerPais(b.pais);
  const usuario = texto(b.creado_por);
  if (!PAISES_VALIDOS.includes(pais)) return res.status(400).json({ error: "País inválido." });
  if (!texto(b.cod_user) || !texto(b.name) || !texto(b.email)) return res.status(400).json({ error: "Faltan código, nombre o correo." });

  try {
    const m = await leerMeta();
    const pool = await getPool();

    // Código y correo no se pueden repetir en el mismo país
    if (m.mapa.cod_user) {
      const r = await pool.request().input("pais", sql.NVarChar(5), pais).input("v", sql.NVarChar(50), texto(b.cod_user))
        .query(`SELECT TOP 1 1 AS x FROM ${TABLA} WHERE pais = @pais AND CAST(${q(m.mapa.cod_user.name)} AS NVARCHAR(50)) = @v`);
      if (r.recordset.length) return res.status(409).json({ error: `El código ${texto(b.cod_user)} ya existe en este país.` });
    }
    if (m.mapa.email) {
      const r = await pool.request().input("pais", sql.NVarChar(5), pais).input("v", sql.NVarChar(200), texto(b.email).toLowerCase())
        .query(`SELECT TOP 1 1 AS x FROM ${TABLA} WHERE pais = @pais AND LOWER(LTRIM(RTRIM(${q(m.mapa.email.name)}))) = @v`);
      if (r.recordset.length) return res.status(409).json({ error: `El correo ${texto(b.email)} ya está registrado en este país.` });
    }

    const pedido = pool.request();
    const columnas = ["pais"];
    const valores = ["@pais"];
    pedido.input("pais", sql.NVarChar(5), pais);

    let i = 0;
    for (const [campo, col] of Object.entries(m.mapa)) {
      if (!(campo in b)) continue;
      const v = convertir(col, b[campo]);
      if (v === null) continue;
      const p = `p${i++}`;
      if (typeof v === "number") pedido.input(p, sql.BigInt, v);
      else pedido.input(p, sql.NVarChar(sql.MAX), v);
      columnas.push(q(col.name));
      valores.push(`@${p}`);
    }
    if (m.activo && !columnas.includes(q(m.activo.name))) {
      columnas.push(q(m.activo.name));
      valores.push(m.activo.type === "bit" || NUMERICOS.includes(m.activo.type) ? "1" : "'1'");
    }
    if (m.creado) { columnas.push(q(m.creado.name)); valores.push("SYSDATETIME()"); }
    if (m.creadoPor && usuario) { pedido.input("usuario", sql.NVarChar(150), usuario); columnas.push(q(m.creadoPor.name)); valores.push("@usuario"); }

    const r = await pedido.query(`
      INSERT INTO ${TABLA} (${columnas.join(", ")})
      OUTPUT INSERTED.id_usuario
      VALUES (${valores.join(", ")});`);

    const ignorados = m.faltan.filter((c) => texto(b[c]) !== "" && b[c] !== false);
    if (ignorados.length) console.warn("Nuevo ingreso: campos sin columna en usuarios_regional:", ignorados.join(", "));
    res.status(201).json({ id_usuario: r.recordset[0]?.id_usuario, ignorados });
  } catch (err) { falla(res, err, "guardar el colaborador"); }
});

/* ---------- Diagnóstico: qué campo se guarda en qué columna ---------- */
router.get("/diagnostico", async (_req, res) => {
  metaCache = null;
  try {
    const m = await leerMeta();
    res.json({
      guarda_en: Object.fromEntries(Object.entries(m.mapa).map(([k, c]) => [k, c.name])),
      sin_columna: m.faltan,
      activo: m.activo?.name ?? null,
      creado: m.creado?.name ?? null,
      creado_por: m.creadoPor?.name ?? null,
    });
  } catch (err) { falla(res, err, "revisar las columnas"); }
});

export default router;
