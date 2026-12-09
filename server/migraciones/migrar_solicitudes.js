/* =====================================================================
   MIGRACIÓN: Solicitudes de vacaciones/ausencias (SharePoint -> SQL Server)
   Origen : ls_leaverequest_master(_NIC/_SV)  y  ls_leaverequest_detail(_NIC/_SV)
   Destino: [user].vacaciones_solicitudes  y  [user].vacaciones_solicitudes_detalle
   Uso    : desde la carpeta del proyecto ->  node server/migraciones/migrar_solicitudes.js
   Se puede ejecutar varias veces: borra lo migrado y lo vuelve a cargar.
   ===================================================================== */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { getPool, sql } from "../db.js";

const aqui = dirname(fileURLToPath(import.meta.url));
const datos = JSON.parse(readFileSync(join(aqui, "solicitudes_vacaciones.json"), "utf8"));

const CREAR = `
IF OBJECT_ID('[user].vacaciones_solicitudes','U') IS NULL
CREATE TABLE [user].vacaciones_solicitudes (
    id_solicitud      INT IDENTITY(1,1) PRIMARY KEY,
    pais              NVARCHAR(5)    NOT NULL,        -- HN, SV, NI, LV
    origen_id         INT            NULL,            -- ID en SharePoint
    id_usuario        INT            NULL,            -- colaborador en usuarios_regional
    correo            NVARCHAR(150)  NOT NULL,        -- correo del colaborador
    tipo              NVARCHAR(30)   NULL,            -- Vacación / Ausencia
    unidad            NVARCHAR(10)   NULL,            -- Día / Horas
    cantidad          DECIMAL(10,2)  NULL,
    motivo            NVARCHAR(100)  NULL,
    comentario        NVARCHAR(MAX)  NULL,
    estado            NVARCHAR(30)   NULL,            -- En Proceso, Completada, Denegada, Cancelado
    resolucion        NVARCHAR(30)   NULL,            -- Aprobado, Denegado, Cancelado
    aprobador         NVARCHAR(200)  NULL,
    correo_aprobador  NVARCHAR(150)  NULL,
    fecha_solicitud   DATE           NULL,
    id_lotored        NVARCHAR(50)   NULL,
    fecha_lotored     DATE           NULL,
    Created           DATETIME2      NOT NULL DEFAULT SYSDATETIME(),
    CreatedBy         NVARCHAR(150)  NOT NULL DEFAULT N'migracion',
    Modified          DATETIME2      NULL,
    ModifiedBy        NVARCHAR(150)  NULL,
    CONSTRAINT CK_vac_sol_pais CHECK (pais IN ('HN','SV','NI','LV'))
);
IF OBJECT_ID('[user].vacaciones_solicitudes_detalle','U') IS NULL
CREATE TABLE [user].vacaciones_solicitudes_detalle (
    id_detalle        INT IDENTITY(1,1) PRIMARY KEY,
    id_solicitud      INT            NULL,
    pais              NVARCHAR(5)    NOT NULL,
    origen_solicitud  INT            NULL,            -- ID de la solicitud en SharePoint
    origen_id         INT            NULL,            -- ID del detalle en SharePoint
    fecha             DATE           NULL,
    tipo_dia          NVARCHAR(30)   NULL,            -- Día Completo / Medio Día
    cantidad          DECIMAL(10,2)  NULL,
    horas             DECIMAL(10,2)  NULL,
    minutos           DECIMAL(10,2)  NULL,
    tipo              NVARCHAR(30)   NULL,
    Created           DATETIME2      NOT NULL DEFAULT SYSDATETIME(),
    CreatedBy         NVARCHAR(150)  NOT NULL DEFAULT N'migracion'
);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_vac_sol_usuario')
    CREATE INDEX IX_vac_sol_usuario ON [user].vacaciones_solicitudes (id_usuario, fecha_solicitud);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_vac_sol_correo')
    CREATE INDEX IX_vac_sol_correo ON [user].vacaciones_solicitudes (correo);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_vac_sol_pais_estado')
    CREATE INDEX IX_vac_sol_pais_estado ON [user].vacaciones_solicitudes (pais, estado);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_vac_sol_origen')
    CREATE INDEX IX_vac_sol_origen ON [user].vacaciones_solicitudes (pais, origen_id);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_vac_det_solicitud')
    CREATE INDEX IX_vac_det_solicitud ON [user].vacaciones_solicitudes_detalle (id_solicitud);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_vac_det_origen')
    CREATE INDEX IX_vac_det_origen ON [user].vacaciones_solicitudes_detalle (pais, origen_solicitud);
`;

const fecha = (v) => (v ? new Date(v) : null);
const LOTE = 3000;

// Inserta en lotes para no pasar el tiempo límite de SQL
async function enLotes(filas, nuevaTabla, agregar) {
  const pool = await getPool();
  for (let i = 0; i < filas.length; i += LOTE) {
    const t = nuevaTabla();
    for (const r of filas.slice(i, i + LOTE)) agregar(t, r);
    await pool.request().bulk(t);
    process.stdout.write(`   ${Math.min(i + LOTE, filas.length)} / ${filas.length}\r`);
  }
  console.log("");
}

async function main() {
  const pool = await getPool();
  console.log("1/5 Creando tablas (si no existen)...");
  await pool.request().batch(CREAR);

  console.log("2/5 Borrando la migración anterior...");
  await pool.request().query(`
    DELETE FROM [user].vacaciones_solicitudes_detalle WHERE CreatedBy = N'migracion';
    DELETE FROM [user].vacaciones_solicitudes WHERE CreatedBy = N'migracion';`);

  console.log(`3/5 Cargando ${datos.solicitudes.length} solicitudes...`);
  const nuevaT = () => { const t = new sql.Table("[user].vacaciones_solicitudes"); t.create = false;
  t.columns.add("pais", sql.NVarChar(5), { nullable: false });
  t.columns.add("origen_id", sql.Int, { nullable: true });
  t.columns.add("correo", sql.NVarChar(150), { nullable: false });
  t.columns.add("tipo", sql.NVarChar(30), { nullable: true });
  t.columns.add("unidad", sql.NVarChar(10), { nullable: true });
  t.columns.add("cantidad", sql.Decimal(10, 2), { nullable: true });
  t.columns.add("motivo", sql.NVarChar(100), { nullable: true });
  t.columns.add("comentario", sql.NVarChar(sql.MAX), { nullable: true });
  t.columns.add("estado", sql.NVarChar(30), { nullable: true });
  t.columns.add("resolucion", sql.NVarChar(30), { nullable: true });
  t.columns.add("aprobador", sql.NVarChar(200), { nullable: true });
  t.columns.add("correo_aprobador", sql.NVarChar(150), { nullable: true });
  t.columns.add("fecha_solicitud", sql.Date, { nullable: true });
  t.columns.add("id_lotored", sql.NVarChar(50), { nullable: true });
  t.columns.add("fecha_lotored", sql.Date, { nullable: true });
  t.columns.add("Created", sql.DateTime2, { nullable: false });
  t.columns.add("CreatedBy", sql.NVarChar(150), { nullable: false });
  t.columns.add("Modified", sql.DateTime2, { nullable: true }); return t; };
  await enLotes(datos.solicitudes, nuevaT, (t, r) => {
    const [pais, oid, correo, tipo, unidad, cant, motivo, coment, estado, resol, apr, aprMail, fSol, lotored, fLot, cre, mod] = r;
    t.rows.add(pais, oid, correo, tipo, unidad, cant, motivo, coment, estado, resol, apr, aprMail, fecha(fSol), lotored, fecha(fLot), fecha(cre) ?? new Date(), "migracion", fecha(mod));
  });

  console.log(`4/5 Cargando ${datos.detalle.length} días de detalle...`);
  const nuevaD = () => { const d = new sql.Table("[user].vacaciones_solicitudes_detalle"); d.create = false;
  d.columns.add("pais", sql.NVarChar(5), { nullable: false });
  d.columns.add("origen_solicitud", sql.Int, { nullable: true });
  d.columns.add("origen_id", sql.Int, { nullable: true });
  d.columns.add("fecha", sql.Date, { nullable: true });
  d.columns.add("tipo_dia", sql.NVarChar(30), { nullable: true });
  d.columns.add("cantidad", sql.Decimal(10, 2), { nullable: true });
  d.columns.add("horas", sql.Decimal(10, 2), { nullable: true });
  d.columns.add("minutos", sql.Decimal(10, 2), { nullable: true });
  d.columns.add("tipo", sql.NVarChar(30), { nullable: true });
  d.columns.add("CreatedBy", sql.NVarChar(150), { nullable: false }); return d; };
  await enLotes(datos.detalle, nuevaD, (d, r) => {
    const [pais, oSol, oid, f, tipoDia, cant, horas, min, tipo] = r;
    d.rows.add(pais, oSol, oid, fecha(f), tipoDia, cant, horas, min, tipo, "migracion");
  });

  console.log("5/5 Enlazando con usuarios_regional y Loveo...");
  await pool.request().query(`
    UPDATE d SET d.id_solicitud = s.id_solicitud
    FROM [user].vacaciones_solicitudes_detalle d
    JOIN [user].vacaciones_solicitudes s ON s.pais = d.pais AND s.origen_id = d.origen_solicitud
    WHERE d.id_solicitud IS NULL;

    UPDATE s SET s.id_usuario = u.id_usuario
    FROM [user].vacaciones_solicitudes s
    JOIN [user].usuarios_regional u ON LOWER(LTRIM(RTRIM(u.email))) = s.correo;

    UPDATE s SET s.pais = 'LV'
    FROM [user].vacaciones_solicitudes s
    JOIN [user].usuarios_regional u ON u.id_usuario = s.id_usuario
    WHERE u.pais = 'LV';

    UPDATE d SET d.pais = s.pais
    FROM [user].vacaciones_solicitudes_detalle d
    JOIN [user].vacaciones_solicitudes s ON s.id_solicitud = d.id_solicitud
    WHERE d.pais <> s.pais;`);

  const r = await pool.request().query(`
    SELECT pais, COUNT(*) AS solicitudes,
           SUM(CASE WHEN id_usuario IS NULL THEN 1 ELSE 0 END) AS sin_enlace
    FROM [user].vacaciones_solicitudes GROUP BY pais ORDER BY pais`);
  console.table(r.recordset);
  console.log("✅ Migración terminada.");
  process.exit(0);
}

main().catch((err) => {
  console.error("❌ Error en la migración:", err.message);
  process.exit(1);
});
