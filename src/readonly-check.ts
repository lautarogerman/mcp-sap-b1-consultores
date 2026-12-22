/**
 * Comprobacion de arranque del servidor demo: el login con el que se conecta NO puede tener
 * permisos de escritura. Si los tiene, el servidor demo se niega a ejecutar consultas.
 */
export const ROLE_CHECK_SQL = `SELECT
  IS_SRVROLEMEMBER('sysadmin') AS EsSysadmin,
  IS_MEMBER('db_owner')        AS EsDbOwner,
  IS_MEMBER('db_datawriter')   AS EsDatawriter,
  IS_MEMBER('db_ddladmin')     AS EsDdladmin`;

export interface RoleRow {
  EsSysadmin: number | null;
  EsDbOwner: number | null;
  EsDatawriter: number | null;
  EsDdladmin: number | null;
}

/** Devuelve el motivo si el login tiene permisos de mas, o null si esta bien. */
export function writePrivilegeProblem(row: RoleRow | undefined): string | null {
  if (!row) return "No se pudo verificar los roles del login.";
  const found: string[] = [];
  if (row.EsSysadmin === 1) found.push("sysadmin");
  if (row.EsDbOwner === 1) found.push("db_owner");
  if (row.EsDatawriter === 1) found.push("db_datawriter");
  if (row.EsDdladmin === 1) found.push("db_ddladmin");
  return found.length > 0
    ? `El login de la base tiene permisos de escritura (${found.join(", ")}). El servidor demo solo funciona con un login de solo lectura (db_datareader).`
    : null;
}
