/* =====================================================================
   App de Control de Visitas a Sucursal (IT Visitas) - Grupo Pollo Pepe
   Instalación dentro de la base Aloha: 5 tablas en el esquema "itvisitas".
   Versión: v1.0 - 2026-12-03   (reemplaza a los scripts de 24 tablas v0.x)

   Qué hace:
     - Crea el esquema itvisitas y 5 tablas: Usuario, Sucursal, Catalogo, Visita, Bitacora.
     - Crea índices y una vista para reportes de fallas (vw_Falla).
   Qué NO hace:
     - No crea bases de datos.
     - No crea, modifica ni borra NADA del esquema dbo ni de otras tablas de Aloha.
     - No guarda fotos (solo su ruta); no crea triggers ni trabajos programados.

   Cómo identificar lo de la app: todo empieza con "itvisitas." y aparece al final
   de la lista de tablas en Management Studio.

   Diseño: lo que varía por visita (checklist, fallas, fotos, firmas, encuesta)
   va en columnas JSON dentro de itvisitas.Visita. La vista vw_Falla lo presenta
   como tabla normal para reportes y para la predicción de fallas.
   ===================================================================== */

USE Aloha;
GO

-- Candado: si el esquema itvisitas ya tiene objetos, no se ejecuta nada.
IF EXISTS (SELECT 1 FROM sys.objects WHERE schema_id = SCHEMA_ID(N'itvisitas'))
BEGIN
    PRINT N'ALTO: el esquema itvisitas ya tiene objetos. No se ejecutó nada.';
    SET NOEXEC ON;
END
GO

IF SCHEMA_ID(N'itvisitas') IS NULL EXEC (N'CREATE SCHEMA itvisitas');
GO

/* ---------- 1. Usuario: personal que entra a la app ---------- */
CREATE TABLE itvisitas.Usuario (
    id                      INT IDENTITY(1,1) CONSTRAINT pk_itv_usuario PRIMARY KEY,
    nombre                  NVARCHAR(120) NOT NULL,
    correo                  NVARCHAR(160) NOT NULL CONSTRAINT uq_itv_usuario_correo UNIQUE,
    rol                     NVARCHAR(20)  NOT NULL
        CONSTRAINT ck_itv_usuario_rol CHECK (rol IN (N'Administrador', N'Coordinador', N'Ingeniero')),
    activo                  BIT NOT NULL CONSTRAINT df_itv_usuario_activo DEFAULT (1),
    debe_cambiar_contrasena BIT NOT NULL CONSTRAINT df_itv_usuario_cambiar DEFAULT (1),
    contrasena_hash         NVARCHAR(255) NOT NULL,   -- nunca la contraseña en texto
    contrasena_sal          NVARCHAR(64)  NULL,       -- solo para contraseñas del prototipo
    creado_en               DATETIMEOFFSET(0) NOT NULL CONSTRAINT df_itv_usuario_creado DEFAULT (SYSDATETIMEOFFSET()),
    actualizado_en          DATETIMEOFFSET(0) NULL
);

/* ---------- 2. Catalogo: municipios, checklist y fallas en una sola tabla ----------
   tipo        nombre (ejemplo)            padre_id          grupo
   municipio   Zapopan                     -                 Jalisco (estado)
   checklist   Limpieza de equipos POS     -                 Preventivo (tipo de visita)
   problema    Hardware                    -                 -
   opcion      CPU                         id de Hardware    -
   causa       Desgaste                    -                 -                          */
CREATE TABLE itvisitas.Catalogo (
    id          INT IDENTITY(1,1) CONSTRAINT pk_itv_catalogo PRIMARY KEY,
    tipo        NVARCHAR(20)  NOT NULL
        CONSTRAINT ck_itv_catalogo_tipo CHECK (tipo IN (N'municipio', N'checklist', N'problema', N'opcion', N'causa')),
    nombre      NVARCHAR(200) NOT NULL,
    padre_id    INT NULL CONSTRAINT fk_itv_catalogo_padre REFERENCES itvisitas.Catalogo(id),
    grupo       NVARCHAR(40)  NULL,
    orden       INT NULL,
    creado_en   DATETIMEOFFSET(0) NOT NULL CONSTRAINT df_itv_catalogo_creado DEFAULT (SYSDATETIMEOFFSET())
);

/* ---------- 3. Sucursal ---------- */
CREATE TABLE itvisitas.Sucursal (
    id              INT IDENTITY(1,1) CONSTRAINT pk_itv_sucursal PRIMARY KEY,
    codigo          NVARCHAR(10)  NOT NULL CONSTRAINT uq_itv_sucursal_codigo UNIQUE,   -- PP-001, PB-001, BRB-001
    nombre          NVARCHAR(150) NOT NULL,
    marca           NVARCHAR(30)  NOT NULL
        CONSTRAINT ck_itv_sucursal_marca CHECK (marca IN (N'Pollo Pepe', N'Pollo Bronco', N'Barbacos')),
    estado          NVARCHAR(40)  NOT NULL,
    municipio_id    INT NULL CONSTRAINT fk_itv_sucursal_municipio REFERENCES itvisitas.Catalogo(id),
    activo          BIT NOT NULL CONSTRAINT df_itv_sucursal_activo DEFAULT (1),
    creado_en       DATETIMEOFFSET(0) NOT NULL CONSTRAINT df_itv_sucursal_creado DEFAULT (SYSDATETIMEOFFSET()),
    actualizado_en  DATETIMEOFFSET(0) NULL
);

/* ---------- 4. Visita: una fila por visita, con su folio automático ---------- */
CREATE TABLE itvisitas.Visita (
    id                    INT IDENTITY(1,1) CONSTRAINT pk_itv_visita PRIMARY KEY,
    folio                 AS (CONCAT(N'F', RIGHT(CONCAT(N'0000000', id), 7))) PERSISTED
                          CONSTRAINT uq_itv_visita_folio UNIQUE,            -- F0000001
    sucursal_id           INT NOT NULL CONSTRAINT fk_itv_visita_sucursal REFERENCES itvisitas.Sucursal(id),
    ingeniero_id          INT NOT NULL CONSTRAINT fk_itv_visita_ingeniero REFERENCES itvisitas.Usuario(id),
    coordinador_id        INT NOT NULL CONSTRAINT fk_itv_visita_coordinador REFERENCES itvisitas.Usuario(id),
    tipo_visita           NVARCHAR(20) NOT NULL
        CONSTRAINT ck_itv_visita_tipo CHECK (tipo_visita IN (N'Preventivo', N'Correctivo', N'Instalación')),
    fecha_programada      DATE NOT NULL,
    hora_programada       TIME(0) NOT NULL,
    estado                NVARCHAR(15) NOT NULL CONSTRAINT df_itv_visita_estado DEFAULT (N'Programada')
        CONSTRAINT ck_itv_visita_estado CHECK (estado IN (N'Programada', N'Reprogramada', N'En curso', N'Cerrada', N'Cancelada')),
    motivo                NVARCHAR(300) NULL,                -- obligatorio al reprogramar o cancelar
    hora_inicio           DATETIMEOFFSET(0) NULL,            -- reloj del celular
    hora_fin              DATETIMEOFFSET(0) NULL,
    hora_servidor_inicio  DATETIMEOFFSET(0) NULL,            -- cuándo llegó al servidor
    hora_servidor_fin     DATETIMEOFFSET(0) NULL,
    revisar_hora          BIT NOT NULL CONSTRAINT df_itv_visita_revisar DEFAULT (0),
    bloqueada             BIT NOT NULL CONSTRAINT df_itv_visita_bloqueada DEFAULT (0),
    observaciones         NVARCHAR(1000) NULL,
    -- Partes variables, en JSON:
    checklist             NVARCHAR(MAX) NULL,  -- [{"pasoId":1,"paso":"Limpieza de equipos POS","cumplido":true}]
    fallas                NVARCHAR(MAX) NULL,  -- [{"problema":"Hardware","opciones":["CPU","Monitor"],"causa":"Desgaste","solucion":"...","tiempoMin":15}]
    evidencias            NVARCHAR(MAX) NULL,  -- [{"momento":"antes","ruta":"PP/PP-001/2026/12/...","tomadaEn":"..."}]
    firmas                NVARCHAR(MAX) NULL,  -- {"ingeniero":{...},"receptor":{"nombre":"...","puesto":"Gerente",...}}
    encuesta              NVARCHAR(MAX) NULL,  -- {"calificaciones":[5,5,4,5,5],"comentario":"...","contestadaEn":"..."}
    creado_en             DATETIMEOFFSET(0) NOT NULL CONSTRAINT df_itv_visita_creado DEFAULT (SYSDATETIMEOFFSET()),
    actualizado_en        DATETIMEOFFSET(0) NULL,
    CONSTRAINT ck_itv_visita_json CHECK (
        (checklist  IS NULL OR ISJSON(checklist)  = 1) AND
        (fallas     IS NULL OR ISJSON(fallas)     = 1) AND
        (evidencias IS NULL OR ISJSON(evidencias) = 1) AND
        (firmas     IS NULL OR ISJSON(firmas)     = 1) AND
        (encuesta   IS NULL OR ISJSON(encuesta)   = 1)),
    CONSTRAINT ck_itv_visita_horas  CHECK (hora_fin IS NULL OR (hora_inicio IS NOT NULL AND hora_fin >= hora_inicio)),
    CONSTRAINT ck_itv_visita_motivo CHECK (estado NOT IN (N'Reprogramada', N'Cancelada') OR motivo IS NOT NULL)
);

/* ---------- 5. Bitacora: quién hizo qué y cuándo ---------- */
CREATE TABLE itvisitas.Bitacora (
    id           BIGINT IDENTITY(1,1) CONSTRAINT pk_itv_bitacora PRIMARY KEY,
    tabla        NVARCHAR(20)  NOT NULL,     -- visita, usuario, sucursal, catalogo
    registro_id  INT NOT NULL,               -- 0 = varios registros
    accion       NVARCHAR(20)  NOT NULL
        CONSTRAINT ck_itv_bitacora_accion CHECK (accion IN (N'alta', N'cambio', N'baja', N'inicio', N'cierre', N'reprogramacion')),
    usuario_id   INT NULL CONSTRAINT fk_itv_bitacora_usuario REFERENCES itvisitas.Usuario(id),
    detalle      NVARCHAR(500) NOT NULL,
    ocurrio_en   DATETIMEOFFSET(0) NOT NULL CONSTRAINT df_itv_bitacora_ocurrio DEFAULT (SYSDATETIMEOFFSET())
);
GO

/* ---------- Índices (solo sobre tablas itvisitas) ---------- */
CREATE INDEX ix_itv_visita_ingeniero ON itvisitas.Visita (ingeniero_id, fecha_programada);
CREATE INDEX ix_itv_visita_sucursal  ON itvisitas.Visita (sucursal_id, fecha_programada);
CREATE INDEX ix_itv_visita_estado    ON itvisitas.Visita (estado, fecha_programada);
CREATE INDEX ix_itv_catalogo_tipo    ON itvisitas.Catalogo (tipo, padre_id);
CREATE INDEX ix_itv_bitacora_fecha   ON itvisitas.Bitacora (ocurrio_en);
GO

/* ---------- Vista para reportes: una fila por cada opción de falla ----------
   Ejemplo: SELECT problema, opcion, COUNT(*) FROM itvisitas.vw_Falla GROUP BY problema, opcion; */
CREATE VIEW itvisitas.vw_Falla AS
SELECT v.id AS visita_id, v.folio, v.sucursal_id, s.codigo AS sucursal, s.marca,
       v.fecha_programada, v.estado,
       JSON_VALUE(f.value, '$.problema')  AS problema,
       o.value                            AS opcion,
       JSON_VALUE(f.value, '$.causa')     AS causa,
       JSON_VALUE(f.value, '$.solucion')  AS solucion,
       TRY_CAST(JSON_VALUE(f.value, '$.tiempoMin') AS INT) AS tiempo_min
FROM itvisitas.Visita v
JOIN itvisitas.Sucursal s ON s.id = v.sucursal_id
CROSS APPLY OPENJSON(v.fallas) f
CROSS APPLY OPENJSON(f.value, '$.opciones') o
WHERE v.fallas IS NOT NULL;
GO

/* ---------- Usuario exclusivo para la API (ejecutar aparte, después) ----------
   Solo puede leer y escribir en el esquema itvisitas; nada más de Aloha.

USE master;
CREATE LOGIN itvisitas_api WITH PASSWORD = N'CAMBIAR-por-una-contraseña-larga', CHECK_POLICY = ON, DEFAULT_DATABASE = Aloha;
GO
USE Aloha;
CREATE USER itvisitas_api FOR LOGIN itvisitas_api WITH DEFAULT_SCHEMA = itvisitas;
GRANT SELECT, INSERT, UPDATE, DELETE ON SCHEMA::itvisitas TO itvisitas_api;
GO
*/

SET NOEXEC OFF;
GO
PRINT N'Tablas de la app en el esquema itvisitas (deben ser 5):';
SELECT s.name + N'.' + t.name AS tabla
FROM sys.tables t JOIN sys.schemas s ON s.schema_id = t.schema_id
WHERE s.name = N'itvisitas'
ORDER BY t.name;
GO
