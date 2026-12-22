/*
  Revisa que tu base tenga todas las tablas y columnas que usa el conector.
  Correr sobre TU_BASE (solo lee). Resultado esperado: 0 filas.
  Si devuelve filas, esa columna no existe en tu version de SAP B1.
  Probado con CINF.Version = 1000320.
*/
SELECT
  v.Tabla,
  v.Columna,
  CASE WHEN c.COLUMN_NAME IS NULL THEN 'FALTA' ELSE c.DATA_TYPE END AS Estado
FROM (VALUES
  ('CINF','Version'),
  ('OADM','CompnyName'),
  ('OCRD','CardCode'),('OCRD','CardName'),('OCRD','CardType'),('OCRD','GroupCode'),('OCRD','LicTradNum'),
  ('OCRD','Phone1'),('OCRD','Cellular'),('OCRD','E_Mail'),('OCRD','Currency'),('OCRD','Balance'),
  ('OCRD','CreditLine'),('OCRD','validFor'),('OCRD','frozenFor'),('OCRD','City'),('OCRD','Country'),('OCRD','CardFName'),
  ('OCRG','GroupCode'),('OCRG','GroupName'),
  ('OCPR','CardCode'),('OCPR','Name'),('OCPR','Tel1'),('OCPR','E_MailL'),
  ('CRD1','CardCode'),('CRD1','AdresType'),('CRD1','Address'),('CRD1','Street'),('CRD1','City'),('CRD1','ZipCode'),('CRD1','Country'),
  ('CUFD','TableID'),('CUFD','FieldID'),('CUFD','AliasID'),('CUFD','Descr'),('CUFD','TypeID'),('CUFD','EditType'),
  ('CUFD','SizeID'),('CUFD','EditSize'),('CUFD','Dflt'),('CUFD','NotNull'),('CUFD','RTable'),
  ('UFD1','TableID'),('UFD1','FieldID'),('UFD1','IndexID'),('UFD1','FldValue'),('UFD1','Descr'),
  ('OITM','ItemCode'),('OITM','ItemName'),('OITM','InvntItem'),('OITM','frozenFor'),('OITM','InvntryUom'),('OITM','OnHand'),
  ('OITW','ItemCode'),('OITW','WhsCode'),('OITW','OnHand'),('OITW','IsCommited'),('OITW','OnOrder'),('OITW','MinStock'),
  ('OWHS','WhsCode'),('OWHS','WhsName'),
  ('INV1','DocEntry'),('INV1','LineNum'),('INV1','ItemCode'),('INV1','Quantity'),('INV1','OpenQty'),('INV1','BaseType'),('INV1','BaseEntry'),('INV1','BaseLine'),('INV1','LineStatus'),('INV1','InvntSttus'),('INV1','TargetType'),('INV1','TrgetEntry'),
  ('DLN1','DocEntry'),('DLN1','LineNum'),('DLN1','Quantity'),('DLN1','BaseType'),('DLN1','BaseEntry'),('DLN1','BaseLine'),('DLN1','LineStatus'),
  ('OINV','isIns'),('OINV','CANCELED'),('OINV','DocStatus'),('OINV','DocTotal'),('OINV','PaidToDate'),('OINV','DocTotalFC'),('OINV','PaidFC'),('OINV','DocCur'),('OINV','DocDueDate'),
  ('ORDR','CANCELED'),('ORDR','DocStatus'),('ORDR','DocTotal'),('ORDR','DocTotalFC'),('ORDR','DocCur'),('ORDR','DocDueDate'),
  ('ODLN','CANCELED'),('ODLN','DocStatus'),('ODLN','DocTotal'),('ODLN','DocTotalFC'),('ODLN','DocCur'),('ODLN','DocDueDate'),
  ('ORIN','CANCELED'),('ORIN','DocStatus'),('ORIN','DocTotal'),('ORIN','PaidToDate'),('ORIN','DocTotalFC'),('ORIN','PaidFC'),('ORIN','DocCur'),
  ('OPCH','CANCELED'),('OPCH','DocStatus'),('OPCH','DocTotal'),('OPCH','PaidToDate'),('OPCH','DocTotalFC'),('OPCH','PaidFC'),('OPCH','DocCur'),('OPCH','DocDueDate')
) AS v(Tabla, Columna)
LEFT JOIN INFORMATION_SCHEMA.COLUMNS c
       ON c.TABLE_NAME = v.Tabla
      AND c.COLUMN_NAME = v.Columna
WHERE c.COLUMN_NAME IS NULL
ORDER BY v.Tabla, v.Columna;
