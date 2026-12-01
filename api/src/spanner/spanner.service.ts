import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { Spanner, type Database, type Transaction } from '@google-cloud/spanner';
import type { Type } from '@google-cloud/spanner/build/src/codec.js';
import { SPANNER_CONFIG, type SpannerConfig } from './spanner.config.js';

/** Parámetros nombrados de una sentencia (`@nombre`). Los valores viajan siempre como parámetros, nunca interpolados. */
export type Parametros = Record<string, unknown>;

/**
 * Tipos explícitos de parámetros para valores `null`, INT64 que no deben viajar como FLOAT64 o JSON: un nombre
 * (`'int64'`, `'string'`, `'json'`...) o un `Type` de la librería, p. ej. `{ type: 'array', child: { type: 'string' } }`
 * para `ARRAY<STRING>` (necesario con arreglos vacíos).
 */
export type TiposParametros = Record<string, string | Type>;

export type Fila = Record<string, unknown>;

/**
 * Transacción de lectura/escritura que reciben los repositories dentro de `runInTransaction`.
 * No expone `commit`: confirma solo `runInTransaction` cuando `fn` termina; si `fn` lanza, hace rollback.
 */
export interface Tx {
  /** Lee filas (`SELECT`) dentro de la transacción. */
  consultar<T extends Fila = Fila>(sql: string, params?: Parametros, tipos?: TiposParametros): Promise<T[]>;
  /** Ejecuta un DML (`INSERT`/`UPDATE`/`DELETE`) y devuelve las filas afectadas. */
  ejecutar(sql: string, params?: Parametros, tipos?: TiposParametros): Promise<number>;
  /** Ejecuta varios DML en una sola llamada (`batchUpdate`) y devuelve las filas afectadas de cada uno. */
  ejecutarLote(sentencias: readonly Sentencia[]): Promise<number[]>;
}

export interface Sentencia {
  sql: string;
  params?: Parametros;
  tipos?: TiposParametros;
}

/** Cliente de Spanner de la app: una sola instancia, cerrada al apagar. */
@Injectable()
export class SpannerService implements OnApplicationShutdown {
  private readonly spanner: Spanner;
  readonly database: Database;
  private cerrado = false;

  constructor(@Inject(SPANNER_CONFIG) config: SpannerConfig) {
    // El cliente de Spanner decide emulador/real leyendo esta variable del entorno al construirse.
    if (config.emulador !== '') process.env['SPANNER_EMULATOR_HOST'] = config.emulador;
    this.spanner = new Spanner({ projectId: config.proyecto });
    this.database = this.spanner.instance(config.instancia).database(config.base);
  }

  /** `SELECT` fuera de transacción (lectura de un solo uso). */
  async consultar<T extends Fila = Fila>(sql: string, params?: Parametros, tipos?: TiposParametros): Promise<T[]> {
    const [filas] = await this.database.run({ sql, params, types: tipos, json: true });
    return filas as T[];
  }

  /**
   * Ejecuta `fn` en una transacción de lectura/escritura. `runTransactionAsync` reintenta solo ante aborts
   * (se vuelve a invocar `fn` con una `tx` nueva: `fn` no debe tener efectos fuera de la transacción).
   * Si `fn` termina sin error se hace commit; si lanza, se hace rollback y se relanza el error.
   */
  async runInTransaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.database.runTransactionAsync(async (transaction) => {
      try {
        const resultado = await fn(envolver(transaction));
        await transaction.commit();
        return resultado;
      } catch (error) {
        await transaction.rollback().catch(() => undefined); // el error original es el que importa
        throw error;
      }
    });
  }

  /** Varias lecturas coherentes entre sí (snapshot de solo lectura, sin bloqueos ni escritura). */
  async leerEnSnapshot<T>(fn: (lector: Pick<Tx, 'consultar'>) => Promise<T>): Promise<T> {
    const [snapshot] = await this.database.getSnapshot();
    try {
      return await fn({
        async consultar<F extends Fila = Fila>(sql: string, params?: Parametros, tipos?: TiposParametros) {
          const [filas] = await snapshot.run({ sql, params, types: tipos, json: true });
          return filas as F[];
        },
      });
    } finally {
      snapshot.end();
    }
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.cerrado) return;
    this.cerrado = true;
    await this.database.close();
    this.spanner.close();
  }
}

function envolver(transaction: Transaction): Tx {
  return {
    async consultar<T extends Fila = Fila>(sql: string, params?: Parametros, tipos?: TiposParametros) {
      const [filas] = await transaction.run({ sql, params, types: tipos, json: true });
      return filas as T[];
    },
    async ejecutar(sql, params, tipos) {
      const [filasAfectadas] = await transaction.runUpdate({ sql, params, types: tipos });
      return filasAfectadas;
    },
    async ejecutarLote(sentencias) {
      if (sentencias.length === 0) return [];
      // Si una sentencia falla, la librería rechaza la promesa con su `code` (un ABORTED se reintenta).
      const [conteos] = await transaction.batchUpdate(
        sentencias.map((s) => ({ sql: s.sql, params: s.params, types: s.tipos })),
      );
      return conteos;
    },
  };
}
