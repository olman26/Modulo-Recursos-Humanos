/**
 * Inicio de sesión único (SSO) con el portal Lotoclik — versión ESM (import/export).
 * Es el portalSso del kit (17-dic-2026) sin cambios de lógica.
 *
 * Variables de entorno:
 *   PORTAL_AUDIENCE  OBLIGATORIA. "Nombre en el portal" del sistema
 *   PORTAL_JWKS_URL  Una o varias URLs separadas por coma (prod y dev)
 *   PORTAL_ISSUER    Opcional, por defecto "portal-loto"
 */
import crypto from "node:crypto";

const JWKS_URL_PROD = "https://lotoclik.net/api/auth/jwks.json";
const JWKS_TTL_MS = 10 * 60 * 1000;

let cacheJwks = { keys: null, expira: 0 };

function decodificarBase64Url(texto) {
  return Buffer.from(texto, "base64url");
}

async function obtenerLlaves(forzar = false) {
  if (!forzar && cacheJwks.keys && Date.now() < cacheJwks.expira) {
    return cacheJwks.keys;
  }
  const urls = (process.env.PORTAL_JWKS_URL || JWKS_URL_PROD)
    .split(",")
    .map((u) => u.trim())
    .filter(Boolean);

  let llaves = [];
  for (const url of urls) {
    try {
      const respuesta = await fetch(url);
      if (!respuesta.ok) {
        console.error(`No se pudo obtener el JWKS: ${url} (${respuesta.status})`);
        continue;
      }
      const { keys } = await respuesta.json();
      if (Array.isArray(keys)) llaves = llaves.concat(keys);
    } catch (error) {
      console.error(`No se pudo leer el JWKS: ${url}`, error.message);
    }
  }
  if (!llaves.length) throw new Error("No se pudo obtener el JWKS del portal");

  cacheJwks = { keys: llaves, expira: Date.now() + JWKS_TTL_MS };
  return cacheJwks.keys;
}

/** Verifica firma, emisor, audiencia y vencimiento. Devuelve los datos o lanza Error con el motivo. */
export async function verificarTokenPortal(token) {
  const audiencia = process.env.PORTAL_AUDIENCE;
  if (!audiencia) throw new Error("PORTAL_AUDIENCE no está configurada");
  const emisor = process.env.PORTAL_ISSUER || "portal-loto";

  const partes = typeof token === "string" ? token.split(".") : [];
  if (partes.length !== 3) throw new Error("Token con formato inválido");

  let encabezado;
  let datos;
  try {
    encabezado = JSON.parse(decodificarBase64Url(partes[0]).toString("utf8"));
    datos = JSON.parse(decodificarBase64Url(partes[1]).toString("utf8"));
  } catch {
    throw new Error("Token con formato inválido");
  }
  if (encabezado.alg !== "RS256") throw new Error("Algoritmo no permitido");

  let llaves = await obtenerLlaves();
  let jwk = llaves.find((k) => k.kid === encabezado.kid);
  if (!jwk) {
    llaves = await obtenerLlaves(true); // el portal pudo rotar la llave
    jwk = llaves.find((k) => k.kid === encabezado.kid);
  }
  if (!jwk) throw new Error("Llave del portal desconocida");

  const llavePublica = crypto.createPublicKey({ key: jwk, format: "jwk" });
  const firmaValida = crypto.verify(
    "RSA-SHA256",
    Buffer.from(`${partes[0]}.${partes[1]}`),
    llavePublica,
    decodificarBase64Url(partes[2])
  );
  if (!firmaValida) throw new Error("Firma inválida");
  if (datos.iss !== emisor) throw new Error("Emisor inválido");

  const audiencias = Array.isArray(datos.aud) ? datos.aud : [datos.aud];
  if (!audiencias.includes(audiencia)) throw new Error("El token no es para este sistema");
  if (typeof datos.exp !== "number" || datos.exp * 1000 <= Date.now()) throw new Error("Token vencido");

  return datos;
}
