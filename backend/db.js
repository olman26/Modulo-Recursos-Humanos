import sql from "mssql";
import "dotenv/config";
import { DefaultAzureCredential, ManagedIdentityCredential } from "@azure/identity";
 
/**
* Conexión a Azure SQL con IDENTIDAD ADMINISTRADA usando una CADENA DE CONEXIÓN.
*
* La cadena se lee, en este orden, de:
*   1. SQLAZURECONNSTR_DB   -> App Service > Configuración > Cadenas de conexión (Nombre: DB, Tipo: SQLAzure)
*   2. CUSTOMCONNSTR_DB     -> igual, con Tipo: Custom
*   3. DB_CONNECTION_STRING -> variable normal o .env (pruebas locales)
*
* Ejemplo:
*   Server=tcp:servidor.database.windows.net,1433;Database=mibd;Authentication=Active Directory Managed Identity;User Id=<client-id>;Encrypt=True;
*
* Local con az login:      Authentication=Active Directory Default;
* Local con usuario SQL:   User Id=usuario;Password=clave;  (sin Authentication)
*/
 
function obtenerCadena() {
  const cadena =
    process.env.SQLAZURECONNSTR_DB ||
    process.env.CUSTOMCONNSTR_DB ||
    process.env.DB_CONNECTION_STRING;
 
  if (!cadena) {
    throw new Error("No se encontró la cadena de conexión (SQLAZURECONNSTR_DB, CUSTOMCONNSTR_DB o DB_CONNECTION_STRING)");
  }
 
  return cadena;
}
 
function parsearCadena(cadena) {
  const valores = {};
 
  for (const parte of cadena.split(";")) {
    const i = parte.indexOf("=");
    if (i > 0) {
      valores[parte.slice(0, i).trim().toLowerCase()] = parte.slice(i + 1).trim();
    }
  }
 
  return valores;
}
 
function leer(valores, ...claves) {
  for (const clave of claves) {
    if (valores[clave]) return valores[clave];
  }
  return undefined;
}
 
function crearConfig() {
  const valores = parsearCadena(obtenerCadena());
 
  let servidor = leer(valores, "server", "data source", "address", "addr");
  if (!servidor) throw new Error("La cadena de conexión no tiene Server");
 
  servidor = servidor.replace(/^tcp:/i, "");
  let puerto = 1433;
 
  if (servidor.includes(",")) {
    const [host, port] = servidor.split(",");
    servidor = host.trim();
    puerto = parseInt(port, 10) || 1433;
  }
 
  const baseDatos = leer(valores, "database", "initial catalog");
  if (!baseDatos) throw new Error("La cadena de conexión no tiene Database");
 
  const autenticacion = (leer(valores, "authentication") || "").toLowerCase().replace(/\s+/g, "");
  const usuario = leer(valores, "user id", "uid", "user");
  const clave = leer(valores, "password", "pwd");
 
  const config = {
    server: servidor,
    port: puerto,
    database: baseDatos,
    options: { encrypt: true, trustServerCertificate: false },
    pool: { max: 10, min: 0, idleTimeoutMillis: 30000 },
  };
 
  const clientId = usuario || process.env.AZURE_CLIENT_ID;
 
  if (autenticacion === "activedirectorymanagedidentity" || autenticacion === "activedirectorymsi") {
    config.authentication = {
      type: "token-credential",
      options: {
        credential: clientId
          ? new ManagedIdentityCredential({ clientId })
          : new ManagedIdentityCredential(),
      },
    };
  } else if (autenticacion === "activedirectorydefault") {
    config.authentication = {
      type: "token-credential",
      options: {
        credential: new DefaultAzureCredential(
          clientId ? { managedIdentityClientId: clientId } : undefined
        ),
      },
    };
  } else {
    config.user = usuario;
    config.password = clave;
  }
 
  return config;
}
 
let poolPromise;
 
export function getPool() {
  if (!poolPromise) {
    poolPromise = Promise.resolve()
      .then(() => new sql.ConnectionPool(crearConfig()).connect())
      .then((pool) => {
        pool.on("error", (err) => {
          console.error("Error en el pool de SQL Server:", err.message);
          poolPromise = undefined;
        });
        return pool;
      })
      .catch((err) => {
        poolPromise = undefined;
        throw err;
      });
  }
 
  return poolPromise;
}
 
export { sql };