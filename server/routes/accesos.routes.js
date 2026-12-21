import { Router } from "express";
import { getPool, sql } from "../db.js";
import { verificarTokenPortal } from "./portalSso.js";

/* =====================================================================
   Acceso al Módulo de Recursos Humanos con el portal Lotoclik
   - Quién es: encabezado X-Portal-Token (lo pone el portal en cada petición)
   - Si entra: [user].user_modules (module activo y asignado)
   - Qué ve:   [user].permissions + [user].options del module
       ADMINISTRADOR -> HN, SV, NI y LV
       ADMINHN       -> HN y LV (Loveo)
       ADMINSV       -> SV
       ADMINNI       -> NI
   Variables: PORTAL_AUDIENCE, PORTAL_JWKS_URL, PORTAL_MODULE_ID (4 en dev)
   En la PC (sin Azure) se entra como CORREO_DEV del .env, o omartinez@loto.hn
   ===================================================================== */
const router = Router();
const MODULE_ID = () => Number(process.env.PORTAL_MODULE_ID || 4);
const EN_AZURE = Boolean(process.env.WEBSITE_SITE_NAME); // Azure siempre la define
const CORREO_DEV = () => (process.env.CORREO_DEV || "omartinez@loto.hn").trim().toLowerCase();

const PAISES_POR_ROL = {
  ADMINISTRADOR: ["HN", "SV", "NI", "LV"],
  ADMINHN: ["HN", "LV"],
  ADMINSV: ["SV"],
  ADMINNI: ["NI"],
  ADMINNIC: ["NI"],
  ADMINLV: ["LV"],
};
const ORDEN = ["HN", "SV", "NI", "LV"];
const claveRol = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const normalizarPais = (p) => {
  const v = String(p ?? "").trim().toUpperCase();
  return v === "NIC" ? "NI" : v;
};

/* ---------- Permisos desde las tablas del portal (solo lectura) ---------- */
const cache = new Map(); // correo -> { datos, vence }
const CACHE_MS = 30 * 1000;

export async function accesosDe(correo) {
  const guardado = cache.get(correo);
  if (guardado && guardado.vence > Date.now()) return guardado.datos;

  const pool = await getPool();
  const r = await pool.request()
    .input("email", sql.VarChar(200), correo)
    .input("moduleId", sql.Int, MODULE_ID())
    .query(`
      SELECT u.id_usuario, u.name,
             STRING_AGG(UPPER(LTRIM(RTRIM(o.name_options))), ',') AS roles
      FROM [user].usuarios_regional u
      JOIN [user].user_modules um ON um.id_usuario = u.id_usuario AND um.active = 1
      JOIN [user].modules m ON m.module_id = um.module_id AND m.status = 1
      LEFT JOIN [user].permissions p ON p.user_id = u.id_usuario AND p.active = 1
      LEFT JOIN [user].options o ON o.option_id = p.option_id
                                AND o.module_id = m.module_id AND o.status_options = 1
      WHERE LOWER(LTRIM(RTRIM(u.email))) = @email
        AND u.active = 1 AND m.module_id = @moduleId
      GROUP BY u.id_usuario, u.name`);

  const filas = r.recordset;
  const roles = [...new Set(filas.flatMap((f) => (f.roles ? f.roles.split(",") : [])).map((x) => x.trim()).filter(Boolean))];
  const paises = new Set(roles.flatMap((x) => PAISES_POR_ROL[claveRol(x)] ?? []));
  const datos = {
    acceso: filas.length > 0,
    correo,
    nombre: filas[0]?.name ?? "",
    roles,
    paises: ORDEN.filter((p) => paises.has(p)),
  };
  cache.set(correo, { datos, vence: Date.now() + CACHE_MS });
  return datos;
}

/* ---------- ¿Quién hace la petición? ---------- */
async function identificar(req) {
  const token = req.headers["x-portal-token"];
  if (token) {
    const datos = await verificarTokenPortal(token); // lanza Error si no es válido
    const correo = String(datos.email || "").trim().toLowerCase();
    if (!correo) throw new Error("Sesión del portal sin correo");
    return { correo, nombrePortal: datos.name || "", origen: "portal" };
  }
  // Solo en la PC del desarrollador (fuera de Azure)
  if (!EN_AZURE) return { correo: CORREO_DEV(), nombrePortal: "", origen: "local" };
  return null;
}

/* ---------- Candado para TODA la API (se monta en server.js) ---------- */
export async function exigirAcceso(req, res, next) {
  let quien;
  try {
    quien = await identificar(req);
  } catch (err) {
    console.warn("SSO rechazado:", err.message); // nunca se escribe el token
    return res.status(401).json({ codigo: "SESION_INVALIDA", mensaje: "Su sesión del portal no es válida o venció. Vuelva a entrar desde Lotoclik." });
  }
  if (!quien) {
    return res.status(401).json({ codigo: "SIN_PORTAL", mensaje: "Entre al Módulo de Recursos Humanos desde el portal Lotoclik." });
  }

  let acc;
  try {
    acc = await accesosDe(quien.correo);
  } catch (err) {
    console.error("Error al leer permisos:", err);
    return res.status(500).json({ codigo: "ERROR_PERMISOS", mensaje: `No se pudieron leer los permisos: ${err.message}` });
  }
  if (!acc.acceso) {
    return res.status(403).json({ codigo: "SIN_SISTEMA", correo: quien.correo, mensaje: "Su usuario no tiene asignado el Módulo de Recursos Humanos en el portal." });
  }
  if (!acc.paises.length) {
    return res.status(403).json({ codigo: "SIN_ROL", correo: quien.correo, mensaje: "Tiene el módulo asignado pero ningún rol (Administrador, AdminHN, AdminSV o AdminNI)." });
  }

  // El país que pide la pantalla tiene que ser uno de los suyos
  const pais = normalizarPais(req.query?.pais ?? req.body?.pais);
  if (pais && !acc.paises.includes(pais)) {
    return res.status(403).json({ codigo: "PAIS_NO_PERMITIDO", mensaje: "No tiene acceso a ese país." });
  }

  req.usuario = { ...acc, nombre: acc.nombre || quien.nombrePortal, origen: quien.origen };
  // Auditoría: CreatedBy / ModifiedBy siempre con el usuario real
  if (req.body && typeof req.body === "object" && "usuario" in req.body) req.body.usuario = acc.correo;
  next();
}

/* ---------- /api/accesos -> quién soy y qué países veo ---------- */
router.get("/", (req, res) => {
  const u = req.usuario;
  res.json({ correo: u.correo, nombre: u.nombre, opciones: u.roles, paises: u.paises, origen: u.origen });
});

export default router;
