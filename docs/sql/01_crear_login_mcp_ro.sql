/*
  Crea el usuario de SOLO LECTURA para el servidor sapb1-demo.
  Antes de correrlo, REEMPLAZAR:
    <TU_BASE>      = nombre de tu base de pruebas (aparece 2 veces)
    <CLAVE_FUERTE> = una clave nueva, tuya
  Correr en SSMS con un login sysadmin.
*/

-- 1) Login a nivel servidor (autenticacion SQL)
USE master;
GO
CREATE LOGIN mcp_ro
    WITH PASSWORD = N'<CLAVE_FUERTE>',
         CHECK_POLICY = ON,
         CHECK_EXPIRATION = OFF,
         DEFAULT_DATABASE = <TU_BASE>;
GO

-- 2) Usuario en la base y rol de solo lectura (nada mas)
USE <TU_BASE>;
GO
CREATE USER mcp_ro FOR LOGIN mcp_ro;
ALTER ROLE db_datareader ADD MEMBER mcp_ro;
GO

-- 3) Opcional (recomendado): que ni siquiera lea los hashes de claves de usuarios de SAP
-- DENY SELECT ON OUSR TO mcp_ro;
-- GO

-- 4) Verificacion (correr como mcp_ro: EXECUTE AS LOGIN o conectandose con ese login)
-- Esperado: EsDatareader = 1; todo lo demas = 0
-- SELECT
--     SUSER_NAME()                                  AS Login,
--     IS_SRVROLEMEMBER('sysadmin')                  AS EsSysadmin,
--     IS_MEMBER('db_owner')                         AS EsDbOwner,
--     IS_MEMBER('db_datareader')                    AS EsDatareader,
--     IS_MEMBER('db_datawriter')                    AS EsDatawriter,
--     HAS_PERMS_BY_NAME(DB_NAME(), 'DATABASE', 'CREATE TABLE') AS PuedeCrearTablas;
