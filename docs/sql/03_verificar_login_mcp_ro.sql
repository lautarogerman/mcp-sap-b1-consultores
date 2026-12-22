/*
  Verifica los permisos del usuario de solo lectura. Correr CONECTADO COMO mcp_ro, sobre TU_BASE.
  Esperado: EsDatareader = 1 y todo lo demas en 0. No intenta escribir nada.
*/
SELECT
  DB_NAME() AS Base,
  SUSER_NAME() AS Login,
  IS_SRVROLEMEMBER('sysadmin') AS EsSysadmin,
  IS_MEMBER('db_owner') AS EsDbOwner,
  IS_MEMBER('db_datareader') AS EsDatareader,
  IS_MEMBER('db_datawriter') AS EsDatawriter;

SELECT
  HAS_PERMS_BY_NAME('dbo.OCRD', 'OBJECT', 'INSERT') AS InsertOCRD,
  HAS_PERMS_BY_NAME('dbo.OCRD', 'OBJECT', 'UPDATE') AS UpdateOCRD,
  HAS_PERMS_BY_NAME('dbo.OCRD', 'OBJECT', 'DELETE') AS DeleteOCRD,
  HAS_PERMS_BY_NAME(DB_NAME(), 'DATABASE', 'CREATE TABLE') AS CrearTablas,
  HAS_PERMS_BY_NAME(DB_NAME(), 'DATABASE', 'CREATE VIEW') AS CrearVistas,
  HAS_PERMS_BY_NAME(DB_NAME(), 'DATABASE', 'EXECUTE') AS Ejecutar;
