import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { type Database } from '@google-cloud/spanner';
import { carpetaMigraciones, crearCliente, leerConfiguracion, log } from './cliente.ts';
import { sentencias } from './migrar.ts';

/**
 * Exporta la base del emulador a archivos SQL (GoogleSQL) que se pegan en Spanner Studio:
 *   entregables/spanner/01-ddl.sql, 02-datos.sql (o 02-datos-parte-N.sql) y 03-datos-demo.sql.
 * Uso: `npm run db:exportar-sql` (después de `npm run db:reset`).
 */

export const TABLAS_DEMO = ['auditoria', 'lote_cambio', 'sesion_log', 'ejecucion_proceso', 'excepcion_rut'] as const;
const TABLAS_EFIMERAS: readonly string[] = ['presencia'];
/** Schema de las tablas propias del mantenedor (los otros dos son los de BICE y la propuesta). */
export const SCHEMA_CONFIG = 'mantenedor_config';
export const SCHEMAS = [SCHEMA_CONFIG, 'mantenedor', 'mantenedor_propuesta'] as const;
export const MAX_FILAS_POR_SENTENCIA = 200;
export const MAX_BYTES_POR_ARCHIVO = 1_000_000;

export const carpetaSalida = resolve(import.meta.dirname, '..', '..', 'entregables', 'spanner');

export interface Columna {
  nombre: string;
  tipo: string;
}

export interface Tabla {
  schema: string;
  nombre: string;
  padre: string | null;
  columnas: Columna[];
  clave: string[];
}

/** Separa las filas de `usuario`: las de correo `@demo.local` van a 03 (demo); el resto, a 02. */
export function separarUsuarios(
  tabla: Tabla,
  filas: Array<Array<string | null>>,
): { principales: Array<Array<string | null>>; demo: Array<Array<string | null>> } {
  const i = tabla.columnas.findIndex((c) => c.nombre === 'correo');
  if (i < 0) throw new Error('La tabla usuario no tiene columna correo');
  const esDemo = (f: Array<string | null>) => (f[i] ?? '').endsWith('@demo.local');
  return { principales: filas.filter((f) => !esDemo(f)), demo: filas.filter(esDemo) };
}

/** Escribe un STRING GoogleSQL entre comillas simples, escapando `\`, `'` y caracteres de control. */
export function literalString(valor: string): string {
  let salida = '';
  for (const ch of valor) {
    const codigo = ch.codePointAt(0) ?? 0;
    if (ch === '\\') salida += '\\\\';
    else if (ch === "'") salida += "\\'";
    else if (ch === '\n') salida += '\\n';
    else if (ch === '\r') salida += '\\r';
    else if (ch === '\t') salida += '\\t';
    else if (codigo < 0x20 || codigo === 0x7f) salida += `\\x${codigo.toString(16).padStart(2, '0')}`;
    else salida += ch;
  }
  return `'${salida}'`;
}

export function tipoBase(tipo: string): string {
  return tipo.replace(/\(.*?\)/g, '').trim();
}

export function nombreCompleto(t: { schema: string; nombre: string }): string {
  return t.schema === '' ? t.nombre : `${t.schema}.${t.nombre}`;
}

function identificador(t: { schema: string; nombre: string }): string {
  return t.schema === '' ? `\`${t.nombre}\`` : `\`${t.schema}\`.\`${t.nombre}\``;
}

/** Expresión SELECT que entrega la columna como texto (o NULL), lista para convertir a literal. */
export function expresionLectura(columna: Columna): string {
  const c = `\`${columna.nombre}\``;
  const base = tipoBase(columna.tipo);
  if (base === 'STRING') return c;
  if (base === 'TIMESTAMP') return `FORMAT_TIMESTAMP('%Y-%m-%dT%H:%M:%E*SZ', ${c}, 'UTC')`;
  if (base === 'BYTES') return `TO_BASE64(${c})`;
  if (base.startsWith('ARRAY')) return c; // el cliente lo entrega como arreglo (el emulador no soporta TO_JSON_STRING de arreglos)
  if (base === 'JSON') return `IF(${c} IS NULL, NULL, TO_JSON_STRING(${c}))`;
  return `CAST(${c} AS STRING)`;
}

/** Convierte el texto leído con `expresionLectura` en un literal GoogleSQL del tipo de la columna. */
export function literal(tipo: string, texto: string | null): string {
  if (texto === null || texto === undefined) return 'NULL';
  const base = tipoBase(tipo);
  switch (base) {
    case 'STRING':
      return literalString(texto);
    case 'INT64':
      return texto;
    case 'FLOAT64':
    case 'FLOAT32':
      return /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(texto) ? texto : `CAST(${literalString(texto)} AS ${base})`;
    case 'NUMERIC':
      return `NUMERIC ${literalString(texto)}`;
    case 'BOOL':
      return texto.toLowerCase() === 'true' ? 'TRUE' : 'FALSE';
    case 'TIMESTAMP':
      return `TIMESTAMP ${literalString(texto)}`;
    case 'DATE':
      return `DATE ${literalString(texto)}`;
    case 'JSON':
      return `JSON ${literalString(texto)}`;
    case 'BYTES':
      return `FROM_BASE64(${literalString(texto)})`;
    default:
      if (base.startsWith('ARRAY')) {
        const elemento = tipo.slice(tipo.indexOf('<') + 1, tipo.lastIndexOf('>'));
        const valores = JSON.parse(texto) as Array<string | number | boolean | null>;
        const partes = valores.map((v) => {
          if (v === null) return 'NULL';
          const b = tipoBase(elemento);
          if (b === 'STRING') return literalString(String(v));
          if (b === 'INT64') return String(v);
          if (b === 'BOOL') return v ? 'TRUE' : 'FALSE';
          if (b === 'FLOAT64') return String(v);
          throw new Error(`Tipo de arreglo no soportado: ${tipo}`);
        });
        return `[${partes.join(', ')}]`;
      }
      throw new Error(`Tipo no soportado: ${tipo}`);
  }
}

/** Genera las sentencias INSERT (máx. 200 filas cada una) para una tabla. Una fila por línea. */
export function sentenciasInsert(tabla: Tabla, filas: Array<Array<string | null>>): string[] {
  const columnas = tabla.columnas.map((c) => `\`${c.nombre}\``).join(', ');
  const resultado: string[] = [];
  for (let i = 0; i < filas.length; i += MAX_FILAS_POR_SENTENCIA) {
    const lote = filas.slice(i, i + MAX_FILAS_POR_SENTENCIA);
    const valores = lote.map((fila) => `(${fila.map((v, k) => literal(tabla.columnas[k]!.tipo, v)).join(', ')})`);
    resultado.push(`INSERT INTO ${identificador(tabla)} (${columnas}) VALUES\n${valores.join(',\n')};`);
  }
  return resultado;
}

/** Lee tablas, columnas (sin generadas), claves primarias y padres desde information_schema. */
export async function leerEsquema(base: { run: Database['run'] }): Promise<Tabla[]> {
  const lista = SCHEMAS.map((s) => `'${s}'`).join(', ');
  const [tablas] = await base.run({
    sql: `SELECT table_schema, table_name, parent_table_name FROM information_schema.tables
          WHERE table_type = 'BASE TABLE' AND table_schema IN (${lista})`,
    json: true,
  });
  const [columnas] = await base.run({
    sql: `SELECT table_schema, table_name, column_name, spanner_type, is_generated, ordinal_position
          FROM information_schema.columns WHERE table_schema IN (${lista}) ORDER BY ordinal_position`,
    json: true,
  });
  const [claves] = await base.run({
    sql: `SELECT table_schema, table_name, column_name, ordinal_position FROM information_schema.index_columns
          WHERE index_name = 'PRIMARY_KEY' AND table_schema IN (${lista}) ORDER BY ordinal_position`,
    json: true,
  });
  type F = Record<string, string | null>;
  const resultado: Tabla[] = (tablas as F[]).map((t) => ({
    schema: t['table_schema']!,
    nombre: t['table_name']!,
    padre: t['parent_table_name'] ?? null,
    columnas: (columnas as F[])
      .filter((c) => c['table_schema'] === t['table_schema'] && c['table_name'] === t['table_name'])
      .filter((c) => c['is_generated'] !== 'ALWAYS')
      .map((c) => ({ nombre: c['column_name']!, tipo: c['spanner_type']! })),
    clave: (claves as F[])
      .filter((c) => c['table_schema'] === t['table_schema'] && c['table_name'] === t['table_name'])
      .map((c) => c['column_name']!),
  }));
  // `presencia` es estado efímero (quién está conectado ahora): no se exporta.
  return ordenar(resultado.filter((t) => !(t.schema === SCHEMA_CONFIG && TABLAS_EFIMERAS.includes(t.nombre))));
}

/** Orden estable: `mantenedor_config` primero, luego por nombre; los padres interleaved siempre antes que sus hijos. */
export function ordenar(tablas: Tabla[]): Tabla[] {
  const orden = [...tablas].sort(
    (a, b) =>
      SCHEMAS.indexOf(a.schema as (typeof SCHEMAS)[number]) - SCHEMAS.indexOf(b.schema as (typeof SCHEMAS)[number]) ||
      a.nombre.localeCompare(b.nombre),
  );
  const salida: Tabla[] = [];
  const pendientes = [...orden];
  while (pendientes.length > 0) {
    const i = pendientes.findIndex(
      (t) => t.padre === null || salida.some((s) => s.schema === t.schema && s.nombre === t.padre),
    );
    if (i < 0) throw new Error('Jerarquía interleaved con padres inexistentes');
    salida.push(pendientes.splice(i, 1)[0]!);
  }
  return salida;
}

function encabezado(titulo: string, extra: string[]): string {
  return [
    `-- ${titulo}`,
    '-- Proyecto: originacion-mantenedor (Banco BICE).',
    '-- Dialecto: GoogleSQL. Se pega en Spanner Studio (consola de GCP) sobre la base indicada en docs/despliegue-manual.md.',
    `-- Generado: ${new Date().toISOString()}`,
    ...extra.map((l) => `-- ${l}`),
    '',
    '',
  ].join('\n');
}

/** Divide sentencias en partes de a lo más `maximo` bytes (sin cortar una sentencia). */
export function dividirEnPartes(sentenciasSql: string[], maximo: number): string[][] {
  const partes: string[][] = [[]];
  let tamano = 0;
  for (const s of sentenciasSql) {
    const bytes = Buffer.byteLength(s) + 2;
    if (tamano + bytes > maximo && partes[partes.length - 1]!.length > 0) {
      partes.push([]);
      tamano = 0;
    }
    partes[partes.length - 1]!.push(s);
    tamano += bytes;
  }
  return partes;
}

function escribirDatos(prefijo: string, titulo: string, extra: string[], sqls: string[]): string[] {
  const partes = dividirEnPartes(sqls, MAX_BYTES_POR_ARCHIVO - 2_000);
  const archivos: string[] = [];
  partes.forEach((parte, i) => {
    const nombre = partes.length === 1 ? `${prefijo}.sql` : `${prefijo}-parte-${i + 1}.sql`;
    const cabecera = encabezado(partes.length === 1 ? titulo : `${titulo} (parte ${i + 1} de ${partes.length})`, [
      ...extra,
      ...(partes.length > 1 ? ['Ejecutar las partes en orden numérico, una a la vez.'] : []),
    ]);
    writeFileSync(join(carpetaSalida, nombre), `${cabecera}${parte.join('\n\n')}\n`);
    archivos.push(nombre);
  });
  return archivos;
}

async function main(): Promise<void> {
  const config = leerConfiguracion();
  const spanner = crearCliente(config);
  try {
    const base = spanner.instance(config.instancia).database(config.base);
    mkdirSync(carpetaSalida, { recursive: true });
    for (const f of readdirSync(carpetaSalida)) if (/^0[123]-.*\.sql$/.test(f)) rmSync(join(carpetaSalida, f));

    // 01 DDL
    const migraciones = readdirSync(carpetaMigraciones)
      .filter((n) => /^V\d+__.+\.sql$/.test(n))
      .sort();
    const ddl = migraciones.flatMap((m) =>
      sentencias(readFileSync(join(carpetaMigraciones, m), 'utf-8')).map((s) => `${s};`),
    );
    writeFileSync(
      join(carpetaSalida, '01-ddl.sql'),
      `${encabezado('01 - Esquema (DDL): tablas, índices y vista', [
        'Pegar en Spanner Studio sobre una base GoogleSQL VACÍA y ejecutar.',
        `Migraciones incluidas: ${migraciones.map((m) => m.replace(/\.sql$/, '')).join(', ')}`,
      ])}${ddl.join('\n\n')}\n`,
    );
    log(`01-ddl.sql: ${ddl.length} sentencias (${migraciones.length} migraciones).`);

    // 02 / 03 datos
    const esquema = await leerEsquema(base);
    const principales: string[] = [];
    const demo: string[] = [];
    const [snapshot] = await base.getSnapshot();
    try {
      for (const tabla of esquema) {
        const orden = tabla.clave.map((c) => `\`${c}\``).join(', ');
        const select = tabla.columnas.map((c, i) => `${expresionLectura(c)} AS c${i}`).join(', ');
        const [filas] = await snapshot.run({
          sql: `SELECT ${select} FROM ${identificador(tabla)}${orden ? ` ORDER BY ${orden}` : ''}`,
          json: true,
        });
        const matriz = (filas as Array<Record<string, string | null>>).map((f) =>
          tabla.columnas.map((_, i) => {
            const v: unknown = f[`c${i}`] ?? null;
            return Array.isArray(v) ? JSON.stringify(v) : (v as string | null);
          }),
        );
        if (matriz.length === 0) continue;
        const destino =
          tabla.schema === SCHEMA_CONFIG && (TABLAS_DEMO as readonly string[]).includes(tabla.nombre)
            ? demo
            : principales;
        if (tabla.schema === SCHEMA_CONFIG && tabla.nombre === 'usuario') {
          const partes = separarUsuarios(tabla, matriz);
          if (partes.principales.length > 0) principales.push(...sentenciasInsert(tabla, partes.principales));
          if (partes.demo.length > 0) demo.push(...sentenciasInsert(tabla, partes.demo));
          log(`usuario: ${partes.principales.length} filas (02) y ${partes.demo.length} (demo, 03)`);
          continue;
        }
        destino.push(...sentenciasInsert(tabla, matriz));
        log(`${nombreCompleto(tabla)}: ${matriz.length} filas${destino === demo ? ' (demo)' : ''}`);
      }
    } finally {
      snapshot.end();
    }
    const a02 = escribirDatos(
      '02-datos',
      '02 - Datos (definiciones, usuarios iniciales, schemas de BICE y propuesta)',
      ['Ejecutar DESPUÉS de 01-ddl.sql.'],
      principales,
    );
    const a03 = demo.length
      ? escribirDatos(
          '03-datos-demo',
          '03 - Datos de demo y usuarios @demo.local (opcional)',
          ['Ejecutar DESPUÉS de 02. Solo si se quieren datos de demostración (incluye los usuarios @demo.local).'],
          demo,
        )
      : [];
    log(`Archivos en ${carpetaSalida}: 01-ddl.sql, ${[...a02, ...a03].join(', ')}`);
    await base.close();
  } finally {
    spanner.close();
  }
}

if (process.argv[1] && import.meta.filename === resolve(process.argv[1])) {
  main().catch((error: unknown) => {
    log(`Falló la exportación: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
