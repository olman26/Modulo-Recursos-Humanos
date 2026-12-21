import { Router } from "express";
import { getPool, sql } from "../db.js";

/* =====================================================================
   Accesos por país del Módulo de Recursos Humanos (module_id = 4)
   Opciones en [user].options:
     Administrador -> HN, SV, NI y LV
     AdminHN       -> HN y LV (Loveo)
     AdminSV       -> SV
     AdminNI       -> NI
   La tabla que une usuarios con opciones se detecta sola. Si hiciera
   falta fijarla, en el .env / Azure: ACCESOS_TABLA, ACCESOS_COL_CORREO
   ===================================================================== */
const router = Router();
const MODULO = 4;
const ACCESO_POR_OPCION = {
  administrador: ["HN", "SV", "NI", "LV"],
  adminhn: ["HN", "LV"],
  adminsv: ["SV"],
  adminni: ["NI"],
  adminnic: ["NI"],
  adminlv: ["LV"],
};
const ORDEN = ["HN", "SV", "NI", "LV"];

const clave = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const q = (n) => `[${String(n).replace(/]/g, "]]")}]`;
const RX_OPCION = /^(option_id|id_option|options_id|id_options|option)$/i;
const RX_CORREO = /^(email|e_mail|mail|correo|user_email|email_user|correo_usuario|usuario_correo|user_name|username|usuario|user|upn|user_principal_name|login)$/i;
const RX_CORREO_SUAVE = /(email|correo|mail)/i;
const RX_IDUSUARIO = /^(user_id|id_user|id_usuario|usuario_id|users_id|id_users)$/i;

let enlace = null; // se guarda la detección

async function detectarEnlace(pool) {
  if (enlace) return enlace;
  if (process.env.ACCESOS_TABLA && process.env.ACCESOS_COL_CORREO) {
    enlace = {
      tabla: process.env.ACCESOS_TABLA,
      colOpcion: process.env.ACCESOS_COL_OPCION || "option_id",
      colCorreo: process.env.ACCESOS_COL_CORREO,
      join: null,
      origen: "variables de entorno",
    };
    return enlace;
  }
  const r = await pool.request().query(`
    SELECT c.TABLE_SCHEMA AS esquema, c.TABLE_NAME AS tabla, c.COLUMN_NAME AS col
    FROM INFORMATION_SCHEMA.COLUMNS c
    JOIN INFORMATION_SCHEMA.TABLES t ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME
    WHERE t.TABLE_TYPE IN ('BASE TABLE','VIEW')`);
  const tablas = new Map();
  for (const f of r.recordset) {
    const k = `${q(f.esquema)}.${q(f.tabla)}`;
    if (!tablas.has(k)) tablas.set(k, { k, nombre: f.tabla, cols: [] });
    tablas.get(k).cols.push(f.col);
  }
  const lista = [...tablas.values()];
  const correoDe = (t) => t.cols.find((c) => RX_CORREO.test(c)) ?? t.cols.find((c) => RX_CORREO_SUAVE.test(c));
  const puntos = (t) => (/user|usuario/i.test(t.nombre) ? 2 : 0) + (/perm|acces|rol|option|opcion/i.test(t.nombre) ? 2 : 0) + (t.k.startsWith("[user]") ? 1 : 0);

  const candidatas = lista
    .filter((t) => t.nombre.toLowerCase() !== "options" && t.cols.some((c) => RX_OPCION.test(c)))
    .sort((a, b) => puntos(b) - puntos(a));

  // 1) Tabla de enlace con el correo directo
  for (const t of candidatas) {
    const colCorreo = correoDe(t);
    if (colCorreo) {
      enlace = { tabla: t.k, colOpcion: t.cols.find((c) => RX_OPCION.test(c)), colCorreo, join: null, origen: "detectada" };
      return enlace;
    }
  }
  // 2) Tabla de enlace con id de usuario + tabla de usuarios con correo
  for (const t of candidatas) {
    const colId = t.cols.find((c) => RX_IDUSUARIO.test(c));
    if (!colId) continue;
    const usuarios = lista
      .filter((u) => u.k !== t.k && u.cols.some((c) => c.toLowerCase() === colId.toLowerCase()) && correoDe(u))
      .sort((a, b) => puntos(b) - puntos(a))[0];
    if (usuarios) {
      enlace = {
        tabla: t.k, colOpcion: t.cols.find((c) => RX_OPCION.test(c)), colCorreo: correoDe(usuarios),
        join: { tabla: usuarios.k, colId: usuarios.cols.find((c) => c.toLowerCase() === colId.toLowerCase()), colIdEnlace: colId },
        origen: "detectada (con tabla de usuarios)",
      };
      return enlace;
    }
  }
  const e = new Error("No se encontró la tabla que une usuarios con opciones (option_id + correo).");
  e.candidatas = candidatas.map((t) => `${t.k} (${t.cols.join(", ")})`);
  throw e;
}

const correoDeSolicitud = (req) =>
  String(req.headers["x-ms-client-principal-name"] || req.query.correo || req.headers["x-usuario"] || "").trim().toLowerCase();

export async function accesosDe(correo) {
  const pool = await getPool();
  const e = await detectarEnlace(pool);
  const desde = e.join
    ? `${e.tabla} l JOIN ${e.join.tabla} u ON u.${q(e.join.colId)} = l.${q(e.join.colIdEnlace)}`
    : `${e.tabla} l`;
  const colCorreo = e.join ? `u.${q(e.colCorreo)}` : `l.${q(e.colCorreo)}`;
  const r = await pool.request()
    .input("correo", sql.NVarChar(200), correo)
    .input("modulo", sql.Int, MODULO)
    .query(`SELECT DISTINCT o.option_id, o.name_options
            FROM ${desde}
            JOIN [user].options o ON o.option_id = l.${q(e.colOpcion)}
            WHERE o.module_id = @modulo AND o.status_options = 1
              AND LOWER(LTRIM(RTRIM(CAST(${colCorreo} AS NVARCHAR(200))))) = @correo`);
  const opciones = r.recordset.map((x) => x.name_options);
  const set = new Set(opciones.flatMap((n) => ACCESO_POR_OPCION[clave(n)] ?? []));
  return { correo, paises: ORDEN.filter((p) => set.has(p)), opciones, administrador: opciones.some((n) => clave(n) === "administrador") };
}

// /api/accesos?correo=x  -> { paises: ["NI"], opciones: ["AdminNI"] }
router.get("/", async (req, res) => {
  const correo = correoDeSolicitud(req);
  if (!correo) return res.status(400).json({ mensaje: "Falta el correo del usuario." });
  try {
    res.json(await accesosDe(correo));
  } catch (err) {
    console.error("Error al leer accesos:", err);
    res.status(500).json({ mensaje: `No se pudieron leer los accesos: ${err.message}`, candidatas: err.candidatas });
  }
});

// /api/accesos/diagnostico?correo=x  -> qué tabla se usó y qué opciones tiene
router.get("/diagnostico", async (req, res) => {
  try {
    const pool = await getPool();
    const e = await detectarEnlace(pool);
    const correo = correoDeSolicitud(req);
    res.json({ enlace: e, ...(correo ? await accesosDe(correo) : {}) });
  } catch (err) {
    res.status(500).json({ mensaje: err.message, candidatas: err.candidatas });
  }
});

export default router;
