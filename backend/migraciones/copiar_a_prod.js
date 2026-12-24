/* =====================================================================
   Migración DEV -> PROD, tabla por tabla
   Uso (desde la carpeta backend):
     node migraciones/copiar_a_prod.js revisar
     node migraciones/copiar_a_prod.js apps_aprobacion
     node migraciones/copiar_a_prod.js empleados_historial --sin-datos
   - Crea la tabla en PROD con la misma estructura de DEV (si no existe).
   - Copia los datos de DEV a PROD en una transacción (si falla, no queda nada a medias).
   - Si la tabla ya tiene datos en PROD, NO hace nada.
   ===================================================================== */
import sql from "mssql";
import { AzureCliCredential, InteractiveBrowserCredential, ChainedTokenCredential } from "@azure/identity";

const DEV = { server: "srvdbcacdev.database.windows.net", database: "dblotocacdev" };
const PROD = { server: "srvlotocacprod.database.windows.net", database: "bdlotocacprod" };
const ESQUEMA = "user";

// Solo estas tablas se pueden copiar (en este orden)
const PERMITIDAS = ["apps_aprobacion", "apps_aprobacion_pais", "aprobadores_regional",
  "vacaciones_balance", "leaverequest_detail_reg", "empleados_historial"];
// Estas solo se comparan (ya existen en PROD; no se tocan)
const SOLO_REVISAR = ["areas", "departments", "positions", "usuarios_regional", "leaverequest_master_reg"];

const credencial = new ChainedTokenCredential(new AzureCliCredential(), new InteractiveBrowserCredential({}));
const conectar = (d) => new sql.ConnectionPool({
  ...d, port: 1433, requestTimeout: 600000, connectionTimeout: 60000,
  options: { encrypt: true, trustServerCertificate: false },
  authentication: { type: "token-credential", options: { credential: credencial } },
}).connect();

const nombre = (t) => `[${ESQUEMA}].[${t}]`;

async function columnas(pool, tabla) {
  const r = await pool.request().input("t", tabla).input("e", ESQUEMA).query(`
    SELECT c.column_id, c.name, TYPE_NAME(c.user_type_id) AS tipo, c.max_length, c.precision, c.scale,
           c.is_nullable, c.is_identity, c.is_computed, cc.definition AS calculo,
           CAST(ic.seed_value AS BIGINT) AS semilla, CAST(ic.increment_value AS BIGINT) AS incremento,
           dc.definition AS por_defecto
    FROM sys.columns c
    LEFT JOIN sys.identity_columns ic ON ic.object_id = c.object_id AND ic.column_id = c.column_id
    LEFT JOIN sys.computed_columns cc ON cc.object_id = c.object_id AND cc.column_id = c.column_id
    LEFT JOIN sys.default_constraints dc ON dc.object_id = c.default_object_id
    WHERE c.object_id = OBJECT_ID(QUOTENAME(@e) + '.' + QUOTENAME(@t))
    ORDER BY c.column_id`);
  return r.recordset;
}

function tipoSql(c) {
  const t = c.tipo.toLowerCase();
  if (["nvarchar", "nchar"].includes(t)) return `${t}(${c.max_length === -1 ? "MAX" : c.max_length / 2})`;
  if (["varchar", "char", "varbinary", "binary"].includes(t)) return `${t}(${c.max_length === -1 ? "MAX" : c.max_length})`;
  if (["decimal", "numeric"].includes(t)) return `${t}(${c.precision},${c.scale})`;
  if (["datetime2", "time", "datetimeoffset"].includes(t)) return `${t}(${c.scale})`;
  return t;
}

async function crearTablaSql(pool, tabla) {
  const cols = await columnas(pool, tabla);
  const lineas = cols.map((c) => {
    if (c.is_computed) return `  [${c.name}] AS ${c.calculo}`;
    let l = `  [${c.name}] ${tipoSql(c)}`;
    if (c.is_identity) l += ` IDENTITY(${c.semilla},${c.incremento})`;
    l += c.is_nullable ? " NULL" : " NOT NULL";
    if (c.por_defecto) l += ` DEFAULT ${c.por_defecto}`;
    return l;
  });
  const pk = await pool.request().input("t", tabla).input("e", ESQUEMA).query(`
    SELECT kc.name, i.type_desc, col.name AS col
    FROM sys.key_constraints kc
    JOIN sys.indexes i ON i.object_id = kc.parent_object_id AND i.index_id = kc.unique_index_id
    JOIN sys.index_columns ic ON ic.object_id = i.object_id AND ic.index_id = i.index_id
    JOIN sys.columns col ON col.object_id = ic.object_id AND col.column_id = ic.column_id
    WHERE kc.parent_object_id = OBJECT_ID(QUOTENAME(@e) + '.' + QUOTENAME(@t)) AND kc.type = 'PK'
    ORDER BY ic.key_ordinal`);
  if (pk.recordset.length) {
    const p = pk.recordset[0];
    lineas.push(`  CONSTRAINT [${p.name}] PRIMARY KEY ${p.type_desc === "CLUSTERED" ? "CLUSTERED" : "NONCLUSTERED"} (${pk.recordset.map((x) => `[${x.col}]`).join(", ")})`);
  }
  const ck = await pool.request().input("t", tabla).input("e", ESQUEMA).query(`
    SELECT name, definition FROM sys.check_constraints
    WHERE parent_object_id = OBJECT_ID(QUOTENAME(@e) + '.' + QUOTENAME(@t))`);
  for (const c of ck.recordset) lineas.push(`  CONSTRAINT [${c.name}] CHECK ${c.definition}`);
  return { cols, sql: `CREATE TABLE ${nombre(tabla)} (\n${lineas.join(",\n")}\n);` };
}

async function llavesForaneas(pool, tabla) {
  const r = await pool.request().input("t", tabla).input("e", ESQUEMA).query(`
    SELECT fk.name, OBJECT_SCHEMA_NAME(fk.referenced_object_id) AS esq_ref, OBJECT_NAME(fk.referenced_object_id) AS tabla_ref,
           STRING_AGG(QUOTENAME(COL_NAME(fkc.parent_object_id, fkc.parent_column_id)), ', ') WITHIN GROUP (ORDER BY fkc.constraint_column_id) AS cols,
           STRING_AGG(QUOTENAME(COL_NAME(fkc.referenced_object_id, fkc.referenced_column_id)), ', ') WITHIN GROUP (ORDER BY fkc.constraint_column_id) AS cols_ref
    FROM sys.foreign_keys fk JOIN sys.foreign_key_columns fkc ON fkc.constraint_object_id = fk.object_id
    WHERE fk.parent_object_id = OBJECT_ID(QUOTENAME(@e) + '.' + QUOTENAME(@t))
    GROUP BY fk.name, fk.referenced_object_id`);
  return r.recordset;
}

const existe = async (pool, tabla) =>
  (await pool.request().input("n", `[${ESQUEMA}].[${tabla}]`).query("SELECT OBJECT_ID(@n, 'U') AS id")).recordset[0].id != null;
const contar = async (pool, tabla) =>
  (await existe(pool, tabla)) ? (await pool.request().query(`SELECT COUNT_BIG(*) AS n FROM ${nombre(tabla)}`)).recordset[0].n * 1 : null;

async function revisar(dev, prod) {
  console.log("\nTABLA                      DEV        PROD       ESTRUCTURA");
  for (const t of [...PERMITIDAS, ...SOLO_REVISAR]) {
    const nd = await contar(dev, t), np = await contar(prod, t);
    let est = "";
    if (nd != null && np != null) {
      const firma = (cs) => new Map(cs.map((c) => [c.name, `${tipoSql(c)} ${c.is_nullable ? "NULL" : "NOT NULL"}`]));
      const a = firma(await columnas(dev, t)), b = firma(await columnas(prod, t));
      const dif = [];
      for (const [k, v] of a) if (!b.has(k)) dif.push(`falta en PROD: ${k} ${v}`); else if (b.get(k) !== v) dif.push(`${k}: DEV ${v} / PROD ${b.get(k)}`);
      for (const k of b.keys()) if (!a.has(k)) dif.push(`solo en PROD: ${k}`);
      est = dif.length ? "DIFERENTE -> " + dif.join(" | ") : "igual";
    }
    console.log(`${t.padEnd(26)} ${String(nd ?? "no existe").padEnd(10)} ${String(np ?? "no existe").padEnd(10)} ${est}`);
  }
}

async function copiar(dev, prod, tabla, sinDatos) {
  if (!PERMITIDAS.includes(tabla)) throw new Error(`"${tabla}" no está en la lista permitida: ${PERMITIDAS.join(", ")}`);
  if (!(await existe(dev, tabla))) throw new Error(`La tabla ${tabla} no existe en DEV.`);

  if (!(await existe(prod, tabla))) {
    const { sql: crear } = await crearTablaSql(dev, tabla);
    console.log("Creando tabla en PROD:\n" + crear);
    await prod.request().batch(crear);
  } else {
    const n = await contar(prod, tabla);
    if (n > 0) { console.log(`La tabla ${tabla} ya tiene ${n} filas en PROD. No se copió nada para no duplicar.`); return; }
    console.log(`La tabla ${tabla} ya existe en PROD y está vacía. Se cargarán los datos.`);
  }

  if (!sinDatos) {
    const cols = (await columnas(dev, tabla)).filter((c) => !c.is_computed);
    const lista = cols.map((c) => `[${c.name}]`).join(", ");
    const conIdentidad = cols.some((c) => c.is_identity);
    const filas = (await dev.request().query(`SELECT ${lista} FROM ${nombre(tabla)}`)).recordset;
    console.log(`Copiando ${filas.length} filas...`);
    const porLote = Math.max(1, Math.min(500, Math.floor(2000 / cols.length)));
    const tx = new sql.Transaction(prod);
    await tx.begin();
    try {
      for (let i = 0; i < filas.length; i += porLote) {
        const lote = filas.slice(i, i + porLote);
        const req = new sql.Request(tx);
        const valores = lote.map((f, j) => "(" + cols.map((c, k) => {
          const p = `p${j}_${k}`;
          req.input(p, f[c.name]);
          return `@${p}`;
        }).join(", ") + ")");
        const insert = `INSERT INTO ${nombre(tabla)} (${lista}) VALUES ${valores.join(", ")};`;
        await req.query(conIdentidad
          ? `SET IDENTITY_INSERT ${nombre(tabla)} ON; ${insert} SET IDENTITY_INSERT ${nombre(tabla)} OFF;`
          : insert);
        process.stdout.write(`\r  ${Math.min(i + porLote, filas.length)} / ${filas.length}`);
      }
      await tx.commit();
      console.log("\nDatos copiados.");
    } catch (e) {
      await tx.rollback().catch(() => {});
      throw new Error(`Falló la copia y se deshizo todo (PROD quedó con la tabla vacía): ${e.message}`);
    }
  }

  // Llaves foráneas (solo si la tabla a la que apuntan ya existe en PROD)
  for (const fk of await llavesForaneas(dev, tabla)) {
    const ya = (await prod.request().input("n", fk.name).query("SELECT 1 AS x FROM sys.foreign_keys WHERE name = @n")).recordset.length;
    if (ya) continue;
    if (!(await existe(prod, fk.tabla_ref))) { console.log(`Aviso: no se creó ${fk.name} porque ${fk.tabla_ref} no existe en PROD.`); continue; }
    await prod.request().batch(`ALTER TABLE ${nombre(tabla)} ADD CONSTRAINT [${fk.name}] FOREIGN KEY (${fk.cols}) REFERENCES [${fk.esq_ref}].[${fk.tabla_ref}] (${fk.cols_ref});`);
    console.log(`Relación ${fk.name} creada.`);
  }

  console.log(`\nResultado ${tabla}: DEV ${await contar(dev, tabla)} filas | PROD ${await contar(prod, tabla)} filas`);
}

// Filas que están en DEV y no en PROD (solo lectura), comparando por llave primaria
async function faltantes(dev, prod) {
  for (const t of ["areas", "departments", "positions", "usuarios_regional"]) {
    const pk = (await dev.request().input("n", `[${ESQUEMA}].[${t}]`).query(`
      SELECT c.name FROM sys.indexes i
      JOIN sys.index_columns ic ON ic.object_id = i.object_id AND ic.index_id = i.index_id
      JOIN sys.columns c ON c.object_id = ic.object_id AND c.column_id = ic.column_id
      WHERE i.object_id = OBJECT_ID(@n) AND i.is_primary_key = 1 ORDER BY ic.key_ordinal`)).recordset.map((x) => x.name);
    if (!pk.length) { console.log(`\n${t}: no tiene llave primaria, no se puede comparar.`); continue; }
    const clave = (f) => pk.map((k) => String(f[k])).join("|");
    const enProd = new Set((await prod.request().query(`SELECT ${pk.map((k) => `[${k}]`).join(", ")} FROM ${nombre(t)}`)).recordset.map(clave));
    const filas = (await dev.request().query(`SELECT * FROM ${nombre(t)}`)).recordset.filter((f) => !enProd.has(clave(f)));
    console.log(`\n=== ${t}: ${filas.length} fila(s) de DEV que no están en PROD ===`);
    if (filas.length) {
      const cols = Object.keys(filas[0]).slice(0, t === "usuarios_regional" ? 8 : 12);
      console.table(filas.map((f) => Object.fromEntries(cols.map((c) => [c, f[c] instanceof Date ? f[c].toISOString().slice(0, 10) : f[c]]))));
    }
  }
}

const [accion, ...resto] = process.argv.slice(2);
if (!accion) {
  console.log("Uso: node migraciones/copiar_a_prod.js revisar | <tabla> [--sin-datos]\nTablas: " + PERMITIDAS.join(", "));
  process.exit(0);
}
let dev, prod;
try {
  console.log("Conectando a DEV y PROD (puede abrir el navegador para iniciar sesión)...");
  dev = await conectar(DEV);
  prod = await conectar(PROD);
  if (accion === "revisar") await revisar(dev, prod);
  else if (accion === "faltantes") await faltantes(dev, prod);
  else await copiar(dev, prod, accion, resto.includes("--sin-datos"));
} catch (e) {
  console.error("\nERROR: " + e.message);
  process.exitCode = 1;
} finally {
  await dev?.close(); await prod?.close();
}
