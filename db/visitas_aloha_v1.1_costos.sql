/* =====================================================================================
   IT Visitas · v1.1 · Costos de la visita (Uber, servicio y productos cambiados)
   Ejecutar UNA vez en Management Studio, con la base Aloha.
   Solo agrega una columna opcional a itvisitas.Visita (JSON); no toca nada fuera del esquema itvisitas
   ni modifica datos existentes. Si ya se ejecutó antes, no hace nada.
   La API funciona sin esta columna (los costos no se guardan hasta ejecutarlo).
   ===================================================================================== */
USE Aloha;
GO
IF COL_LENGTH(N'itvisitas.Visita', N'costos') IS NULL
BEGIN
    ALTER TABLE itvisitas.Visita ADD costos NVARCHAR(MAX) NULL;  -- {"uber":120,"servicio":500,"productos":[{"id":1,"nombre":"Fuente","costo":650}]}
    PRINT N'Listo: se agregó la columna costos a itvisitas.Visita.';
END
ELSE
    PRINT N'La columna costos ya existía; no se cambió nada.';
GO
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'ck_itv_visita_costos')
    ALTER TABLE itvisitas.Visita ADD CONSTRAINT ck_itv_visita_costos CHECK (costos IS NULL OR ISJSON(costos) = 1);
GO
