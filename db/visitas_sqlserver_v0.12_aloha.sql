/* =====================================================================
   App de Control de Visitas a Sucursal - Grupo Pollo Pepe
   Script de creación de base de datos para SQL Server (2017 o superior)
   Versión: v0.12 - 2026-12-03 (instalación dentro de la base Aloha, aislada en el esquema "visitas")
   Basado en: pestaña "Diccionario de datos" del documento técnico.

   Orden de ejecución:
     1. Base de datos y esquema
     2. Catálogos (12 tablas)
     3. Operación (7 tablas)
     4. Encuesta, bitácora y resúmenes (4 tablas)
     5. Índices
     6. Datos iniciales de catálogos
     7. Procedimientos de resumen mensual y depuración
     8. (Opcional) Job mensual de SQL Server Agent

   Convenciones:
     - Esquema "visitas", nombres en snake_case singular.
     - Horas de eventos en DATETIMEOFFSET(0) (guardan zona horaria).
     - Auditoría en todas las tablas: creado_en/por, actualizado_en/por.
     - Borrado lógico: eliminado_en NULL = registro activo.
   ===================================================================== */

/* ---------- 1. Base de datos y esquema ---------- */
-- Se instala dentro de la base Aloha (la única donde el proveedor permite crear tablas).
-- TODO queda en el esquema "visitas": no se crea, modifica ni borra NADA fuera de él.
-- Antes de ejecutar: confirme que el proveedor tiene respaldo reciente de la base.
USE Aloha;
GO

-- Candado: si el esquema "visitas" ya tiene tablas, el script se detiene sin cambiar nada
-- (evita instalar dos veces o chocar con algo que ya exista con ese nombre).
IF EXISTS (SELECT 1 FROM sys.objects WHERE schema_id = SCHEMA_ID(N'visitas'))
BEGIN
    PRINT N'ALTO: el esquema visitas ya tiene objetos. No se ejecutó nada. Revise antes de continuar.';
    SET NOEXEC ON;   -- lo que sigue se revisa pero NO se ejecuta
END
GO

IF SCHEMA_ID(N'visitas') IS NULL EXEC (N'CREATE SCHEMA visitas');
GO

/* ---------- 2. Catálogos ---------- */

-- Seis catálogos simples con la misma estructura
CREATE TABLE visitas.marca (
    id              INT IDENTITY(1,1) CONSTRAINT pk_marca PRIMARY KEY,
    nombre          NVARCHAR(60) NOT NULL CONSTRAINT uq_marca_nombre UNIQUE,
    prefijo         NVARCHAR(3) NOT NULL CONSTRAINT uq_marca_prefijo UNIQUE, -- PP, PB, BRB
    activo          BIT NOT NULL CONSTRAINT df_marca_activo DEFAULT (1),
    creado_en       DATETIMEOFFSET(0) NOT NULL CONSTRAINT df_marca_creado DEFAULT (SYSDATETIMEOFFSET()),
    creado_por      INT NULL,
    actualizado_en  DATETIMEOFFSET(0) NULL,
    actualizado_por INT NULL,
    eliminado_en    DATETIMEOFFSET(0) NULL
);

-- Las 32 entidades federativas (lista fija, se carga en la sección 6)
CREATE TABLE visitas.estado (
    id              INT IDENTITY(1,1) CONSTRAINT pk_estado PRIMARY KEY,
    nombre          NVARCHAR(60) NOT NULL CONSTRAINT uq_estado_nombre UNIQUE,
    creado_en       DATETIMEOFFSET(0) NOT NULL CONSTRAINT df_estado_creado DEFAULT (SYSDATETIMEOFFSET())
);

-- Municipios (alcaldías en CDMX). Crece desde la pantalla de Sucursales.
CREATE TABLE visitas.municipio (
    id              INT IDENTITY(1,1) CONSTRAINT pk_municipio PRIMARY KEY,
    estado_id       INT NOT NULL CONSTRAINT fk_municipio_estado REFERENCES visitas.estado(id),
    nombre          NVARCHAR(100) COLLATE Modern_Spanish_CI_AI NOT NULL, -- ignora acentos y mayúsculas
    creado_en       DATETIMEOFFSET(0) NOT NULL CONSTRAINT df_municipio_creado DEFAULT (SYSDATETIMEOFFSET()),
    creado_por      INT NULL,
    eliminado_en    DATETIMEOFFSET(0) NULL,
    -- Sin duplicados en el mismo estado: con CI_AI, 'Zapopan' y 'ZAPOPÁN' cuentan como el mismo
    CONSTRAINT uq_municipio_estado_nombre UNIQUE (estado_id, nombre)
);

CREATE TABLE visitas.rol (
    id              INT IDENTITY(1,1) CONSTRAINT pk_rol PRIMARY KEY,
    nombre          NVARCHAR(60) NOT NULL CONSTRAINT uq_rol_nombre UNIQUE,
    activo          BIT NOT NULL CONSTRAINT df_rol_activo DEFAULT (1),
    creado_en       DATETIMEOFFSET(0) NOT NULL CONSTRAINT df_rol_creado DEFAULT (SYSDATETIMEOFFSET()),
    creado_por      INT NULL,
    actualizado_en  DATETIMEOFFSET(0) NULL,
    actualizado_por INT NULL,
    eliminado_en    DATETIMEOFFSET(0) NULL
);

-- Tipos de equipo del inventario (tabla activo). Las fallas usan problema_falla/opcion_falla.
CREATE TABLE visitas.tipo_equipo (
    id              INT IDENTITY(1,1) CONSTRAINT pk_tipo_equipo PRIMARY KEY,
    nombre          NVARCHAR(60) NOT NULL CONSTRAINT uq_tipo_equipo_nombre UNIQUE,
    activo          BIT NOT NULL CONSTRAINT df_tipo_equipo_activo DEFAULT (1),
    creado_en       DATETIMEOFFSET(0) NOT NULL CONSTRAINT df_tipo_equipo_creado DEFAULT (SYSDATETIMEOFFSET()),
    creado_por      INT NULL,
    actualizado_en  DATETIMEOFFSET(0) NULL,
    actualizado_por INT NULL,
    eliminado_en    DATETIMEOFFSET(0) NULL
);

-- Fallas en dos niveles. El Administrador elimina definitivamente (sin "activo"):
-- usar los procedimientos visitas.sp_eliminar_* para no romper el historial.
CREATE TABLE visitas.problema_falla (          -- Hardware, Software, Red, Energía
    id              INT IDENTITY(1,1) CONSTRAINT pk_problema_falla PRIMARY KEY,
    nombre          NVARCHAR(60) NOT NULL CONSTRAINT uq_problema_falla_nombre UNIQUE,
    creado_en       DATETIMEOFFSET(0) NOT NULL CONSTRAINT df_problema_falla_creado DEFAULT (SYSDATETIMEOFFSET()),
    creado_por      INT NULL,
    actualizado_en  DATETIMEOFFSET(0) NULL,
    actualizado_por INT NULL
);

CREATE TABLE visitas.opcion_falla (            -- Hardware → Falla CPU, Impresora de tickets…
    id              INT IDENTITY(1,1) CONSTRAINT pk_opcion_falla PRIMARY KEY,
    problema_id     INT NOT NULL CONSTRAINT fk_opcion_falla_problema REFERENCES visitas.problema_falla(id),
    nombre          NVARCHAR(80) NOT NULL,
    creado_en       DATETIMEOFFSET(0) NOT NULL CONSTRAINT df_opcion_falla_creado DEFAULT (SYSDATETIMEOFFSET()),
    creado_por      INT NULL,
    actualizado_en  DATETIMEOFFSET(0) NULL,
    actualizado_por INT NULL,
    CONSTRAINT uq_opcion_falla_nombre UNIQUE (problema_id, nombre)
);

CREATE TABLE visitas.causa_falla (
    id              INT IDENTITY(1,1) CONSTRAINT pk_causa_falla PRIMARY KEY,
    nombre          NVARCHAR(60) NOT NULL CONSTRAINT uq_causa_falla_nombre UNIQUE,
    creado_en       DATETIMEOFFSET(0) NOT NULL CONSTRAINT df_causa_falla_creado DEFAULT (SYSDATETIMEOFFSET()),
    creado_por      INT NULL,
    actualizado_en  DATETIMEOFFSET(0) NULL,
    actualizado_por INT NULL,
    eliminado_en    DATETIMEOFFSET(0) NULL
);

-- Una fila por ubicación (~238)
CREATE TABLE visitas.sucursal (
    id              INT IDENTITY(1,1) CONSTRAINT pk_sucursal PRIMARY KEY,
    marca_id        INT NOT NULL CONSTRAINT fk_sucursal_marca REFERENCES visitas.marca(id),
    estado_id       INT NOT NULL CONSTRAINT fk_sucursal_estado REFERENCES visitas.estado(id),
    municipio_id    INT NOT NULL CONSTRAINT fk_sucursal_municipio REFERENCES visitas.municipio(id),
    codigo          NVARCHAR(20) NOT NULL CONSTRAINT uq_sucursal_codigo UNIQUE,
    nombre          NVARCHAR(100) NOT NULL,
    direccion       NVARCHAR(200) NULL,
    latitud         DECIMAL(9,6) NULL,   -- solo para el mapa de rutas
    longitud        DECIMAL(9,6) NULL,
    correo_gerente  NVARCHAR(120) NULL,  -- destino del PDF de la visita
    activo          BIT NOT NULL CONSTRAINT df_sucursal_activo DEFAULT (1), -- 0 = no aparece al programar
    creado_en       DATETIMEOFFSET(0) NOT NULL CONSTRAINT df_sucursal_creado DEFAULT (SYSDATETIMEOFFSET()),
    creado_por      INT NULL,
    actualizado_en  DATETIMEOFFSET(0) NULL,
    actualizado_por INT NULL,
    eliminado_en    DATETIMEOFFSET(0) NULL,
    -- Formato PP-001, PB-001, BRB-001 (el prefijo debe coincidir con marca.prefijo; lo valida la app)
    CONSTRAINT ck_sucursal_codigo CHECK (codigo LIKE N'[A-Z][A-Z]-[0-9][0-9][0-9]' OR codigo LIKE N'[A-Z][A-Z][A-Z]-[0-9][0-9][0-9]')
);

-- Usuarios: los da de alta el Administrador. La contraseña se guarda SOLO como hash
-- Argon2/bcrypt generado por el backend (nunca en texto plano).
CREATE TABLE visitas.usuario (
    id              INT IDENTITY(1,1) CONSTRAINT pk_usuario PRIMARY KEY,
    rol_id          INT NOT NULL CONSTRAINT fk_usuario_rol REFERENCES visitas.rol(id),
    sucursal_id     INT NULL CONSTRAINT fk_usuario_sucursal REFERENCES visitas.sucursal(id), -- solo gerentes
    nombre          NVARCHAR(120) NOT NULL,
    correo          NVARCHAR(120) NOT NULL CONSTRAINT uq_usuario_correo UNIQUE, -- usuario de acceso
    contrasena_hash NVARCHAR(255) NOT NULL,
    debe_cambiar_contrasena BIT NOT NULL CONSTRAINT df_usuario_debe_cambiar DEFAULT (1), -- primer acceso
    intentos_fallidos TINYINT NOT NULL CONSTRAINT df_usuario_intentos DEFAULT (0),
    bloqueado_hasta DATETIMEOFFSET(0) NULL,  -- bloqueo temporal tras varios intentos fallidos
    ultimo_acceso   DATETIMEOFFSET(0) NULL,
    activo          BIT NOT NULL CONSTRAINT df_usuario_activo DEFAULT (1), -- 0 = dado de baja
    creado_en       DATETIMEOFFSET(0) NOT NULL CONSTRAINT df_usuario_creado DEFAULT (SYSDATETIMEOFFSET()),
    creado_por      INT NULL,
    actualizado_en  DATETIMEOFFSET(0) NULL,
    actualizado_por INT NULL,
    eliminado_en    DATETIMEOFFSET(0) NULL
);

CREATE TABLE visitas.tipo_visita (
    id              INT IDENTITY(1,1) CONSTRAINT pk_tipo_visita PRIMARY KEY,
    nombre          NVARCHAR(40) NOT NULL CONSTRAINT uq_tipo_visita_nombre UNIQUE,
    frecuencia_dias SMALLINT NULL,       -- programación automática (ej. 90)
    creado_en       DATETIMEOFFSET(0) NOT NULL CONSTRAINT df_tipo_visita_creado DEFAULT (SYSDATETIMEOFFSET()),
    creado_por      INT NULL,
    actualizado_en  DATETIMEOFFSET(0) NULL,
    actualizado_por INT NULL,
    eliminado_en    DATETIMEOFFSET(0) NULL
);

CREATE TABLE visitas.checklist_item (
    id              INT IDENTITY(1,1) CONSTRAINT pk_checklist_item PRIMARY KEY,
    tipo_visita_id  INT NOT NULL CONSTRAINT fk_checklist_item_tipo REFERENCES visitas.tipo_visita(id),
    orden           SMALLINT NOT NULL,
    descripcion     NVARCHAR(200) NOT NULL,
    obligatorio     BIT NOT NULL CONSTRAINT df_checklist_item_oblig DEFAULT (1),
    creado_en       DATETIMEOFFSET(0) NOT NULL CONSTRAINT df_checklist_item_creado DEFAULT (SYSDATETIMEOFFSET()),
    creado_por      INT NULL,
    actualizado_en  DATETIMEOFFSET(0) NULL,
    actualizado_por INT NULL,
    eliminado_en    DATETIMEOFFSET(0) NULL
);

CREATE TABLE visitas.pregunta_encuesta (
    id              INT IDENTITY(1,1) CONSTRAINT pk_pregunta_encuesta PRIMARY KEY,
    orden           SMALLINT NOT NULL,
    texto           NVARCHAR(200) NOT NULL,
    activa          BIT NOT NULL CONSTRAINT df_pregunta_activa DEFAULT (1),
    creado_en       DATETIMEOFFSET(0) NOT NULL CONSTRAINT df_pregunta_creado DEFAULT (SYSDATETIMEOFFSET()),
    creado_por      INT NULL,
    actualizado_en  DATETIMEOFFSET(0) NULL,
    actualizado_por INT NULL,
    eliminado_en    DATETIMEOFFSET(0) NULL
);
GO

/* ---------- 3. Operación ---------- */

CREATE TABLE visitas.visita (
    id                   INT IDENTITY(1,1) CONSTRAINT pk_visita PRIMARY KEY,
    -- Folio automático: F + 7 dígitos del id (F0000001). Lo calcula SQL Server, no se captura ni se repite.
    folio                AS (CONCAT(N'F', RIGHT(CONCAT(N'0000000', id), 7))) PERSISTED CONSTRAINT uq_visita_folio UNIQUE,
    sucursal_id          INT NOT NULL CONSTRAINT fk_visita_sucursal REFERENCES visitas.sucursal(id),
    ingeniero_id         INT NOT NULL CONSTRAINT fk_visita_ingeniero REFERENCES visitas.usuario(id),
    coordinador_id       INT NOT NULL CONSTRAINT fk_visita_coordinador REFERENCES visitas.usuario(id),
    tipo_visita_id       INT NOT NULL CONSTRAINT fk_visita_tipo REFERENCES visitas.tipo_visita(id),
    fecha_programada     DATE NOT NULL,
    hora_programada      TIME(0) NOT NULL,
    estado               NVARCHAR(20) NOT NULL CONSTRAINT df_visita_estado DEFAULT (N'Programada'),
    motivo               NVARCHAR(300) NULL,  -- obligatorio al reprogramar o cancelar
    ticket_ref           NVARCHAR(30) NULL,   -- versiones anteriores: folio escrito a mano (ya no se captura)
    hora_inicio          DATETIMEOFFSET(0) NULL,  -- reloj del celular
    hora_fin             DATETIMEOFFSET(0) NULL,
    hora_servidor_inicio DATETIMEOFFSET(0) NULL,  -- cuándo llegó al servidor
    hora_servidor_fin    DATETIMEOFFSET(0) NULL,
    duracion_min         AS DATEDIFF(MINUTE, hora_inicio, hora_fin) PERSISTED,
    revisar_hora         BIT NOT NULL CONSTRAINT df_visita_revisar DEFAULT (0),
    bloqueada            BIT NOT NULL CONSTRAINT df_visita_bloqueada DEFAULT (0),
    observaciones        NVARCHAR(1000) NULL,
    creado_en            DATETIMEOFFSET(0) NOT NULL CONSTRAINT df_visita_creado DEFAULT (SYSDATETIMEOFFSET()),
    creado_por           INT NULL,
    actualizado_en       DATETIMEOFFSET(0) NULL,
    actualizado_por      INT NULL,
    eliminado_en         DATETIMEOFFSET(0) NULL,
    CONSTRAINT ck_visita_estado CHECK (estado IN (N'Programada', N'Reprogramada', N'En curso', N'Cerrada', N'Cancelada')),
    CONSTRAINT ck_visita_horas CHECK (hora_fin IS NULL OR (hora_inicio IS NOT NULL AND hora_fin >= hora_inicio)),
    CONSTRAINT ck_visita_motivo CHECK (estado NOT IN (N'Reprogramada', N'Cancelada') OR motivo IS NOT NULL),
    CONSTRAINT ck_visita_cerrada CHECK (estado <> N'Cerrada' OR (hora_inicio IS NOT NULL AND hora_fin IS NOT NULL))
);

CREATE TABLE visitas.activo (
    id              INT IDENTITY(1,1) CONSTRAINT pk_activo PRIMARY KEY,
    sucursal_id     INT NOT NULL CONSTRAINT fk_activo_sucursal REFERENCES visitas.sucursal(id),
    tipo_equipo_id  INT NOT NULL CONSTRAINT fk_activo_tipo REFERENCES visitas.tipo_equipo(id),
    marca_modelo    NVARCHAR(100) NULL,
    numero_serie    NVARCHAR(60) NULL,
    codigo_qr       NVARCHAR(40) NOT NULL CONSTRAINT uq_activo_qr UNIQUE,
    fecha_alta      DATE NULL,
    estado          NVARCHAR(20) NOT NULL CONSTRAINT df_activo_estado DEFAULT (N'Operando'),
    creado_en       DATETIMEOFFSET(0) NOT NULL CONSTRAINT df_activo_creado DEFAULT (SYSDATETIMEOFFSET()),
    creado_por      INT NULL,
    actualizado_en  DATETIMEOFFSET(0) NULL,
    actualizado_por INT NULL,
    eliminado_en    DATETIMEOFFSET(0) NULL,
    CONSTRAINT ck_activo_estado CHECK (estado IN (N'Operando', N'En reparación', N'Baja'))
);

-- descripcion guarda el texto del paso: si el paso se elimina del catálogo, el historial lo conserva.
CREATE TABLE visitas.visita_checklist (
    id                INT IDENTITY(1,1) CONSTRAINT pk_visita_checklist PRIMARY KEY,
    visita_id         INT NOT NULL CONSTRAINT fk_vchk_visita REFERENCES visitas.visita(id),
    checklist_item_id INT NULL CONSTRAINT fk_vchk_item REFERENCES visitas.checklist_item(id),
    descripcion       NVARCHAR(200) NOT NULL,
    cumplido          BIT NOT NULL CONSTRAINT df_vchk_cumplido DEFAULT (0),
    nota              NVARCHAR(300) NULL,
    creado_en         DATETIMEOFFSET(0) NOT NULL CONSTRAINT df_vchk_creado DEFAULT (SYSDATETIMEOFFSET()),
    creado_por        INT NULL,
    actualizado_en    DATETIMEOFFSET(0) NULL,
    actualizado_por   INT NULL,
    eliminado_en      DATETIMEOFFSET(0) NULL
);

CREATE TABLE visitas.falla (
    id                 INT IDENTITY(1,1) CONSTRAINT pk_falla PRIMARY KEY,
    visita_id          INT NOT NULL CONSTRAINT fk_falla_visita REFERENCES visitas.visita(id),
    activo_id          INT NULL CONSTRAINT fk_falla_activo REFERENCES visitas.activo(id),
    -- Ids NULL = el elemento se eliminó del catálogo; los nombres conservan el historial.
    problema_falla_id  INT NULL CONSTRAINT fk_falla_problema REFERENCES visitas.problema_falla(id),
    causa_falla_id     INT NULL CONSTRAINT fk_falla_causa REFERENCES visitas.causa_falla(id),
    problema           NVARCHAR(60) NOT NULL,
    causa              NVARCHAR(60) NOT NULL,
    solucion           NVARCHAR(500) NOT NULL,
    tiempo_min         SMALLINT NOT NULL CONSTRAINT ck_falla_tiempo CHECK (tiempo_min >= 0),
    es_reincidencia    BIT NOT NULL CONSTRAINT df_falla_reinc DEFAULT (0),
    creado_en          DATETIMEOFFSET(0) NOT NULL CONSTRAINT df_falla_creado DEFAULT (SYSDATETIMEOFFSET()),
    creado_por         INT NULL,
    actualizado_en     DATETIMEOFFSET(0) NULL,
    actualizado_por    INT NULL,
    eliminado_en       DATETIMEOFFSET(0) NULL
);

-- Opciones marcadas en la falla (Hardware → CPU, Monitor). opcion guarda el nombre para el historial.
CREATE TABLE visitas.falla_opcion (
    falla_id        INT NOT NULL CONSTRAINT fk_fopc_falla REFERENCES visitas.falla(id) ON DELETE CASCADE,
    opcion_falla_id INT NULL CONSTRAINT fk_fopc_opcion REFERENCES visitas.opcion_falla(id),
    opcion          NVARCHAR(80) NOT NULL,
    CONSTRAINT pk_falla_opcion PRIMARY KEY (falla_id, opcion)
);

-- Las fotos viven en Google Cloud Storage; aquí solo ruta y hash.
-- ruta_archivo admite NULL para cuando el archivo se borra a los 12 meses.
CREATE TABLE visitas.evidencia (
    id              BIGINT IDENTITY(1,1) CONSTRAINT pk_evidencia PRIMARY KEY,
    visita_id       INT NOT NULL CONSTRAINT fk_evidencia_visita REFERENCES visitas.visita(id),
    momento         NVARCHAR(10) NOT NULL CONSTRAINT ck_evidencia_momento CHECK (momento IN (N'antes', N'despues')),
    ruta_archivo    NVARCHAR(300) NULL,
    hash_sha256     CHAR(64) NOT NULL,
    tomada_en       DATETIMEOFFSET(0) NOT NULL,
    tamano_kb       INT NOT NULL,
    creado_en       DATETIMEOFFSET(0) NOT NULL CONSTRAINT df_evidencia_creado DEFAULT (SYSDATETIMEOFFSET()),
    creado_por      INT NULL,
    actualizado_en  DATETIMEOFFSET(0) NULL,
    actualizado_por INT NULL,
    eliminado_en    DATETIMEOFFSET(0) NULL
);

-- Dos firmas por visita cerrada; los datos personales se anonimizan a los 12 meses.
CREATE TABLE visitas.firma (
    id              INT IDENTITY(1,1) CONSTRAINT pk_firma PRIMARY KEY,
    visita_id       INT NOT NULL CONSTRAINT fk_firma_visita REFERENCES visitas.visita(id),
    rol_firma       NVARCHAR(10) NOT NULL CONSTRAINT ck_firma_rol CHECK (rol_firma IN (N'ingeniero', N'receptor')),
    usuario_id      INT NULL CONSTRAINT fk_firma_usuario REFERENCES visitas.usuario(id),
    nombre          NVARCHAR(120) NOT NULL,
    puesto          NVARCHAR(80) NOT NULL,
    ruta_imagen     NVARCHAR(300) NULL,
    hash_sha256     CHAR(64) NOT NULL,
    firmada_en      DATETIMEOFFSET(0) NOT NULL,
    anonimizada     BIT NOT NULL CONSTRAINT df_firma_anon DEFAULT (0),
    creado_en       DATETIMEOFFSET(0) NOT NULL CONSTRAINT df_firma_creado DEFAULT (SYSDATETIMEOFFSET()),
    creado_por      INT NULL,
    actualizado_en  DATETIMEOFFSET(0) NULL,
    actualizado_por INT NULL,
    eliminado_en    DATETIMEOFFSET(0) NULL,
    CONSTRAINT uq_firma_visita_rol UNIQUE (visita_id, rol_firma),
    CONSTRAINT ck_firma_puesto_receptor CHECK (rol_firma = N'ingeniero' OR puesto IN (N'Gerente', N'Subgerente', N'Otro'))
);
GO

/* ---------- 4. Encuesta, bitácora y resúmenes ---------- */

CREATE TABLE visitas.encuesta (
    id              INT IDENTITY(1,1) CONSTRAINT pk_encuesta PRIMARY KEY,
    visita_id       INT NOT NULL CONSTRAINT fk_encuesta_visita REFERENCES visitas.visita(id)
                        CONSTRAINT uq_encuesta_visita UNIQUE,
    token           UNIQUEIDENTIFIER NOT NULL CONSTRAINT df_encuesta_token DEFAULT (NEWID())
                        CONSTRAINT uq_encuesta_token UNIQUE,
    enviada_en      DATETIMEOFFSET(0) NOT NULL,
    contestada_en   DATETIMEOFFSET(0) NULL,
    comentario      NVARCHAR(500) NULL,
    creado_en       DATETIMEOFFSET(0) NOT NULL CONSTRAINT df_encuesta_creado DEFAULT (SYSDATETIMEOFFSET()),
    creado_por      INT NULL,
    actualizado_en  DATETIMEOFFSET(0) NULL,
    actualizado_por INT NULL,
    eliminado_en    DATETIMEOFFSET(0) NULL
);

CREATE TABLE visitas.encuesta_respuesta (
    encuesta_id     INT NOT NULL CONSTRAINT fk_encresp_encuesta REFERENCES visitas.encuesta(id),
    pregunta_id     INT NOT NULL CONSTRAINT fk_encresp_pregunta REFERENCES visitas.pregunta_encuesta(id),
    calificacion    TINYINT NOT NULL CONSTRAINT ck_encresp_calif CHECK (calificacion BETWEEN 1 AND 5),
    creado_en       DATETIMEOFFSET(0) NOT NULL CONSTRAINT df_encresp_creado DEFAULT (SYSDATETIMEOFFSET()),
    CONSTRAINT pk_encuesta_respuesta PRIMARY KEY (encuesta_id, pregunta_id)
);

-- Solo inserciones: la aplicación no debe tener permiso de UPDATE ni DELETE aquí.
CREATE TABLE visitas.bitacora (
    id              BIGINT IDENTITY(1,1) CONSTRAINT pk_bitacora PRIMARY KEY,
    tabla           NVARCHAR(50) NOT NULL,
    registro_id     BIGINT NOT NULL,
    accion          NVARCHAR(20) NOT NULL,
    usuario_id      INT NOT NULL CONSTRAINT fk_bitacora_usuario REFERENCES visitas.usuario(id),
    valor_antes     NVARCHAR(MAX) NULL,   -- JSON
    valor_despues   NVARCHAR(MAX) NULL,   -- JSON
    ocurrio_en      DATETIMEOFFSET(0) NOT NULL CONSTRAINT df_bitacora_ocurrio DEFAULT (SYSDATETIMEOFFSET()),
    CONSTRAINT ck_bitacora_accion CHECK (accion IN (N'alta', N'cambio', N'baja', N'inicio', N'cierre', N'reprogramacion')),
    CONSTRAINT ck_bitacora_json_antes CHECK (valor_antes IS NULL OR ISJSON(valor_antes) = 1),
    CONSTRAINT ck_bitacora_json_despues CHECK (valor_despues IS NULL OR ISJSON(valor_despues) = 1)
);

-- Memoria permanente para la predicción: nunca se borra.
CREATE TABLE visitas.resumen_mensual_falla (
    anio_mes           DATE NOT NULL,   -- primer día del mes
    sucursal_id        INT NOT NULL CONSTRAINT fk_resumen_sucursal REFERENCES visitas.sucursal(id),
    problema           NVARCHAR(60) NOT NULL,   -- por nombre: sobrevive a la eliminación en catálogos
    opcion             NVARCHAR(80) NOT NULL,
    num_fallas         INT NOT NULL,
    num_reincidencias  INT NOT NULL,
    minutos_reparacion INT NOT NULL,
    generado_en        DATETIMEOFFSET(0) NOT NULL CONSTRAINT df_resumen_generado DEFAULT (SYSDATETIMEOFFSET()),
    CONSTRAINT pk_resumen_mensual_falla PRIMARY KEY (anio_mes, sucursal_id, problema, opcion),
    CONSTRAINT ck_resumen_primer_dia CHECK (DAY(anio_mes) = 1)
);
GO

/* ---------- 5. Índices ---------- */
CREATE INDEX ix_visita_ingeniero_fecha ON visitas.visita (ingeniero_id, fecha_programada) WHERE eliminado_en IS NULL;
CREATE INDEX ix_visita_sucursal_fecha  ON visitas.visita (sucursal_id, fecha_programada);
CREATE INDEX ix_visita_estado          ON visitas.visita (estado, fecha_programada);
CREATE INDEX ix_falla_visita           ON visitas.falla (visita_id);
CREATE UNIQUE INDEX ux_vchk_item     ON visitas.visita_checklist (visita_id, checklist_item_id) WHERE checklist_item_id IS NOT NULL;
CREATE INDEX ix_fopc_opcion            ON visitas.falla_opcion (opcion_falla_id) WHERE opcion_falla_id IS NOT NULL;
CREATE INDEX ix_falla_activo           ON visitas.falla (activo_id) WHERE activo_id IS NOT NULL;
CREATE INDEX ix_evidencia_visita       ON visitas.evidencia (visita_id);
CREATE INDEX ix_activo_sucursal        ON visitas.activo (sucursal_id);
CREATE INDEX ix_bitacora_registro      ON visitas.bitacora (tabla, registro_id);
CREATE INDEX ix_bitacora_fecha         ON visitas.bitacora (ocurrio_en);
GO

/* ---------- 6. Datos iniciales de catálogos ---------- */
INSERT INTO visitas.marca (nombre, prefijo) VALUES (N'Pollo Pepe', N'PP'), (N'Pollo Bronco', N'PB'), (N'Barbacos', N'BRB');

INSERT INTO visitas.estado (nombre) VALUES
    (N'Aguascalientes'),
    (N'Baja California'),
    (N'Baja California Sur'),
    (N'Campeche'),
    (N'Chiapas'),
    (N'Chihuahua'),
    (N'Ciudad de México'),
    (N'Coahuila'),
    (N'Colima'),
    (N'Durango'),
    (N'Estado de México'),
    (N'Guanajuato'),
    (N'Guerrero'),
    (N'Hidalgo'),
    (N'Jalisco'),
    (N'Michoacán'),
    (N'Morelos'),
    (N'Nayarit'),
    (N'Nuevo León'),
    (N'Oaxaca'),
    (N'Puebla'),
    (N'Querétaro'),
    (N'Quintana Roo'),
    (N'San Luis Potosí'),
    (N'Sinaloa'),
    (N'Sonora'),
    (N'Tabasco'),
    (N'Tamaulipas'),
    (N'Tlaxcala'),
    (N'Veracruz'),
    (N'Yucatán'),
    (N'Zacatecas');

INSERT INTO visitas.rol (nombre) VALUES
    (N'Administrador'), (N'Coordinador'), (N'Ingeniero'), (N'Gerente de sucursal'), (N'Lectura');

INSERT INTO visitas.tipo_equipo (nombre) VALUES
    (N'POS'), (N'Impresora de tickets'), (N'Router'), (N'Switch'),
    (N'Cámaras / DVR'), (N'KDS'), (N'Terminal bancaria');

INSERT INTO visitas.problema_falla (nombre) VALUES
    (N'Hardware'), (N'Software'), (N'Red'), (N'Energía');

INSERT INTO visitas.opcion_falla (problema_id, nombre)
SELECT p.id, v.nombre
FROM (VALUES
    (N'Hardware', N'Falla CPU'), (N'Hardware', N'Falla monitor'), (N'Hardware', N'Impresora de tickets'),
    (N'Hardware', N'Cámara'), (N'Hardware', N'DVR'), (N'Hardware', N'Mouse / Teclado'), (N'Hardware', N'Terminal bancaria'),
    (N'Software', N'Instalación de sistema operativo'), (N'Software', N'Instalación de videowall'),
    (N'Software', N'Sistema de punto de venta'), (N'Software', N'Antivirus y actualizaciones'),
    (N'Red', N'Router'), (N'Red', N'Switch'), (N'Red', N'Sin internet'), (N'Red', N'Cableado'),
    (N'Energía', N'No break / UPS'), (N'Energía', N'Regulador'), (N'Energía', N'Sin energía eléctrica')
) AS v(problema, nombre)
JOIN visitas.problema_falla p ON p.nombre = v.problema;

INSERT INTO visitas.causa_falla (nombre) VALUES
    (N'Desgaste'), (N'Mala operación'), (N'Variación eléctrica'),
    (N'Configuración'), (N'Falla del proveedor'), (N'Desconocida');

INSERT INTO visitas.tipo_visita (nombre, frecuencia_dias) VALUES
    (N'Preventivo', 90), (N'Correctivo', NULL), (N'Instalación', NULL);

INSERT INTO visitas.checklist_item (tipo_visita_id, orden, descripcion)
SELECT t.id, v.orden, v.descripcion
FROM (VALUES
    (N'Preventivo', 1, N'Limpieza de equipos POS'),
    (N'Preventivo', 2, N'Revisión de impresoras de tickets'),
    (N'Preventivo', 3, N'Prueba de red y router'),
    (N'Preventivo', 4, N'Revisión de cámaras / DVR'),
    (N'Preventivo', 5, N'Respaldo de configuración'),
    (N'Correctivo', 1, N'Diagnóstico de la falla'),
    (N'Correctivo', 2, N'Reparación o reemplazo'),
    (N'Correctivo', 3, N'Prueba de funcionamiento'),
    (N'Correctivo', 4, N'Explicación al encargado'),
    (N'Correctivo', 5, N'Limpieza del área al terminar'),
    (N'Instalación', 1, N'Instalación del equipo'),
    (N'Instalación', 2, N'Configuración'),
    (N'Instalación', 3, N'Prueba con el encargado'),
    (N'Instalación', 4, N'Etiqueta QR colocada'),
    (N'Instalación', 5, N'Respaldo de configuración')
) AS v (tipo, orden, descripcion)
JOIN visitas.tipo_visita t ON t.nombre = v.tipo;

INSERT INTO visitas.pregunta_encuesta (orden, texto) VALUES
    (1, N'¿El problema quedó resuelto?'),
    (2, N'Puntualidad del ingeniero'),
    (3, N'Trato y comunicación'),
    (4, N'Limpieza del área al terminar'),
    (5, N'Satisfacción general');

-- Pendiente: cargar municipios y sucursales (código PP-/PB-/BRB-).
-- El primer Administrador lo crea el backend con su script de instalación (genera el hash);
-- después el Administrador da de alta al resto desde la pestaña Personal.
GO

/* ---------- 7. Procedimientos de resumen y depuración ---------- */

-- Resume un mes de fallas. Sin parámetro, resume el mes anterior.
-- Es repetible: si el mes ya estaba resumido, lo recalcula.
CREATE OR ALTER PROCEDURE visitas.sp_resumen_mensual
    @anio_mes DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @anio_mes IS NULL
        SET @anio_mes = DATEADD(MONTH, -1, DATEFROMPARTS(YEAR(GETDATE()), MONTH(GETDATE()), 1));
    ELSE
        SET @anio_mes = DATEFROMPARTS(YEAR(@anio_mes), MONTH(@anio_mes), 1);

    DECLARE @fin DATE = DATEADD(MONTH, 1, @anio_mes);

    BEGIN TRANSACTION;

    DELETE FROM visitas.resumen_mensual_falla WHERE anio_mes = @anio_mes;

    INSERT INTO visitas.resumen_mensual_falla
        (anio_mes, sucursal_id, problema, opcion,
         num_fallas, num_reincidencias, minutos_reparacion)
    SELECT @anio_mes, v.sucursal_id, f.problema, fo.opcion,
           COUNT(*),
           SUM(CAST(f.es_reincidencia AS INT)),
           SUM(CAST(f.tiempo_min AS INT))
    FROM visitas.falla f
    JOIN visitas.falla_opcion fo ON fo.falla_id = f.id
    JOIN visitas.visita v ON v.id = f.visita_id
    WHERE v.estado = N'Cerrada'
      AND v.fecha_programada >= @anio_mes
      AND v.fecha_programada <  @fin
      AND f.eliminado_en IS NULL
    GROUP BY v.sucursal_id, f.problema, fo.opcion;

    COMMIT TRANSACTION;
END;
GO

-- Aplica los plazos de conservación:
--   12 meses: anonimiza datos personales y marca archivos como borrados
--             (los archivos los borra la regla del bucket de Google Cloud Storage).
--    3 años: elimina el detalle, que ya quedó en resumen_mensual_falla.
-- @simular = 1 solo muestra cuántos registros se afectarían.
CREATE OR ALTER PROCEDURE visitas.sp_depurar
    @simular BIT = 1
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @corte_12m DATE = DATEADD(MONTH, -12, CAST(GETDATE() AS DATE));
    DECLARE @corte_3a  DATE = DATEADD(YEAR,  -3,  CAST(GETDATE() AS DATE));

    -- Seguridad: no borrar detalle de meses que aún no están resumidos.
    IF EXISTS (
        SELECT 1
        FROM visitas.visita v
        JOIN visitas.falla f ON f.visita_id = v.id
        WHERE v.fecha_programada < @corte_3a
          AND v.estado = N'Cerrada'
          AND NOT EXISTS (
              SELECT 1 FROM visitas.resumen_mensual_falla r
              WHERE r.anio_mes = DATEFROMPARTS(YEAR(v.fecha_programada), MONTH(v.fecha_programada), 1))
    )
    BEGIN
        RAISERROR (N'Hay meses con más de 3 años sin resumir. Ejecute visitas.sp_resumen_mensual para esos meses antes de depurar.', 16, 1);
        RETURN;
    END;

    IF @simular = 1
    BEGIN
        SELECT N'Firmas a anonimizar (12 meses)' AS accion, COUNT(*) AS registros
          FROM visitas.firma WHERE firmada_en < @corte_12m AND anonimizada = 0
        UNION ALL
        SELECT N'Fotos a marcar como borradas (12 meses)', COUNT(*)
          FROM visitas.evidencia WHERE tomada_en < @corte_12m AND ruta_archivo IS NOT NULL
        UNION ALL
        SELECT N'Comentarios de encuesta a vaciar (12 meses)', COUNT(*)
          FROM visitas.encuesta WHERE enviada_en < @corte_12m AND comentario IS NOT NULL
        UNION ALL
        SELECT N'Visitas a eliminar (3 años)', COUNT(*)
          FROM visitas.visita WHERE fecha_programada < @corte_3a
        UNION ALL
        SELECT N'Registros de bitácora a eliminar (3 años)', COUNT(*)
          FROM visitas.bitacora WHERE ocurrio_en < @corte_3a;
        RETURN;
    END;

    BEGIN TRANSACTION;

    /* --- 12 meses: anonimizar --- */
    UPDATE visitas.firma
       SET nombre = N'ANONIMIZADO', ruta_imagen = NULL,
           anonimizada = 1, actualizado_en = SYSDATETIMEOFFSET()
     WHERE firmada_en < @corte_12m AND anonimizada = 0 AND rol_firma = N'receptor';

    UPDATE visitas.firma
       SET ruta_imagen = NULL, anonimizada = 1, actualizado_en = SYSDATETIMEOFFSET()
     WHERE firmada_en < @corte_12m AND anonimizada = 0 AND rol_firma = N'ingeniero';

    UPDATE visitas.evidencia
       SET ruta_archivo = NULL, actualizado_en = SYSDATETIMEOFFSET()
     WHERE tomada_en < @corte_12m AND ruta_archivo IS NOT NULL;

    UPDATE visitas.encuesta
       SET comentario = NULL, actualizado_en = SYSDATETIMEOFFSET()
     WHERE enviada_en < @corte_12m AND comentario IS NOT NULL;

    -- La bitácora pudo copiar datos personales de firmas y encuestas.
    UPDATE visitas.bitacora
       SET valor_antes = NULL, valor_despues = NULL
     WHERE ocurrio_en < @corte_12m AND tabla IN (N'firma', N'encuesta')
       AND (valor_antes IS NOT NULL OR valor_despues IS NOT NULL);

    /* --- 3 años: eliminar detalle (hijos primero) --- */
    DECLARE @viejas TABLE (id INT PRIMARY KEY);
    INSERT INTO @viejas (id) SELECT id FROM visitas.visita WHERE fecha_programada < @corte_3a;

    DELETE r FROM visitas.encuesta_respuesta r
      JOIN visitas.encuesta e ON e.id = r.encuesta_id
      JOIN @viejas x ON x.id = e.visita_id;
    DELETE e FROM visitas.encuesta e        JOIN @viejas x ON x.id = e.visita_id;
    DELETE f FROM visitas.firma f           JOIN @viejas x ON x.id = f.visita_id;
    DELETE e FROM visitas.evidencia e       JOIN @viejas x ON x.id = e.visita_id;
    DELETE f FROM visitas.falla f           JOIN @viejas x ON x.id = f.visita_id;
    DELETE c FROM visitas.visita_checklist c JOIN @viejas x ON x.id = c.visita_id;
    DELETE v FROM visitas.visita v          JOIN @viejas x ON x.id = v.id;

    DELETE FROM visitas.bitacora WHERE ocurrio_en < @corte_3a;

    COMMIT TRANSACTION;
END;
GO

/* ---------- 7b. Eliminación definitiva en catálogos ----------
   El historial no se pierde: falla y visita_checklist guardan los nombres y
   sus ids quedan en NULL. Un problema se elimina junto con sus opciones. */
CREATE OR ALTER PROCEDURE visitas.sp_eliminar_problema_falla @id INT AS
BEGIN
    SET NOCOUNT ON; SET XACT_ABORT ON;
    BEGIN TRANSACTION;
    UPDATE visitas.falla_opcion SET opcion_falla_id = NULL
        WHERE opcion_falla_id IN (SELECT id FROM visitas.opcion_falla WHERE problema_id = @id);
    UPDATE visitas.falla SET problema_falla_id = NULL WHERE problema_falla_id = @id;
    DELETE FROM visitas.opcion_falla WHERE problema_id = @id;
    DELETE FROM visitas.problema_falla WHERE id = @id;
    COMMIT TRANSACTION;
END;
GO

CREATE OR ALTER PROCEDURE visitas.sp_eliminar_opcion_falla @id INT AS
BEGIN
    SET NOCOUNT ON; SET XACT_ABORT ON;
    BEGIN TRANSACTION;
    UPDATE visitas.falla_opcion SET opcion_falla_id = NULL WHERE opcion_falla_id = @id;
    DELETE FROM visitas.opcion_falla WHERE id = @id;
    COMMIT TRANSACTION;
END;
GO

CREATE OR ALTER PROCEDURE visitas.sp_eliminar_causa_falla @id INT AS
BEGIN
    SET NOCOUNT ON; SET XACT_ABORT ON;
    BEGIN TRANSACTION;
    UPDATE visitas.falla SET causa_falla_id = NULL WHERE causa_falla_id = @id;
    DELETE FROM visitas.causa_falla WHERE id = @id;
    COMMIT TRANSACTION;
END;
GO

CREATE OR ALTER PROCEDURE visitas.sp_eliminar_checklist_item @id INT AS
BEGIN
    SET NOCOUNT ON; SET XACT_ABORT ON;
    BEGIN TRANSACTION;
    UPDATE visitas.visita_checklist SET checklist_item_id = NULL WHERE checklist_item_id = @id;
    DELETE FROM visitas.checklist_item WHERE id = @id;
    COMMIT TRANSACTION;
END;
GO

/* ---------- 8. (Opcional) Job mensual de SQL Server Agent ----------
   Corre el día 1 de cada mes a las 02:00: primero resume, luego depura.
   Revise el nombre del servidor y el propietario antes de ejecutarlo.

USE msdb;
GO
EXEC dbo.sp_add_job        @job_name = N'Visitas - resumen y depuracion mensual';
EXEC dbo.sp_add_jobstep    @job_name = N'Visitas - resumen y depuracion mensual',
                           @step_name = N'Resumen del mes anterior',
                           @subsystem = N'TSQL', @database_name = N'Aloha',
                           @command = N'EXEC visitas.sp_resumen_mensual;',
                           @on_success_action = 3;  -- continuar al siguiente paso
EXEC dbo.sp_add_jobstep    @job_name = N'Visitas - resumen y depuracion mensual',
                           @step_name = N'Depuracion por plazos',
                           @subsystem = N'TSQL', @database_name = N'Aloha',
                           @command = N'EXEC visitas.sp_depurar @simular = 0;';
EXEC dbo.sp_add_schedule   @schedule_name = N'Mensual dia 1 02:00',
                           @freq_type = 16, @freq_interval = 1,
                           @freq_recurrence_factor = 1, @active_start_time = 020000;
EXEC dbo.sp_attach_schedule @job_name = N'Visitas - resumen y depuracion mensual',
                            @schedule_name = N'Mensual dia 1 02:00';
EXEC dbo.sp_add_jobserver  @job_name = N'Visitas - resumen y depuracion mensual';
GO
*/

/* ---------- 9. Usuario exclusivo para la API (recomendado) ----------
   La API NO debe usar un usuario con acceso a toda la base Aloha (ventas del punto de venta).
   Pida al proveedor (o ejecute, si su usuario tiene permiso) un login que solo pueda
   leer y escribir en el esquema "visitas". Cambie la contraseña antes de ejecutar.

USE master;
CREATE LOGIN itvisitas_api WITH PASSWORD = N'CAMBIAR-por-una-contraseña-larga', CHECK_POLICY = ON;
GO
USE Aloha;
CREATE USER itvisitas_api FOR LOGIN itvisitas_api WITH DEFAULT_SCHEMA = visitas;
GRANT SELECT, INSERT, UPDATE, DELETE, EXECUTE ON SCHEMA::visitas TO itvisitas_api;
GO
*/

-- Al final: deja la sesión normal por si el candado de arriba se activó.
SET NOEXEC OFF;
GO
PRINT N'Listo. Tablas en el esquema visitas:';
SELECT COUNT(*) AS tablas_visitas FROM sys.tables WHERE schema_id = SCHEMA_ID(N'visitas');
GO
