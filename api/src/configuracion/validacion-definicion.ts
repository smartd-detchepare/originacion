import {
  DataPorTipo,
  fechaMaxDetencion,
  limitesMonto,
  limitesSlider,
  validarLimites,
  type DataItem,
  type ItemConfig,
  type LimitesBarra,
} from '@originacion/contracts';

/** Error de validación de un campo; `ruta` es relativa al `data` del cambio (`data.value`). */
export interface ErrorCampo {
  ruta: string;
  mensaje: string;
}

const EPS = 1e-9;

/** ¿`v` está en `[min, max]` y es `min` más un número entero de `step`? */
function enRangoYPaso(v: number, min: number, max: number, step: number): boolean {
  if (v < min || v > max) return false;
  const k = (v - min) / step;
  return Math.abs(k - Math.round(k)) < EPS * Math.max(1, Math.abs(k));
}

function errorRango(ruta: string, min: number, max: number, step: number): ErrorCampo {
  return { ruta, mensaje: `Debe estar entre ${min} y ${max}, en pasos de ${step}` };
}

/** Errores de los límites (`min`, `max`) de una barra, con la ruta de cada campo. */
function erroresLimites(limites: LimitesBarra, rutaMin: string, rutaMax: string): ErrorCampo[] {
  return validarLimites(limites).map((e) => ({ ruta: e.campo === 'min' ? rutaMin : rutaMax, mensaje: e.mensaje }));
}

/** Valida un valor contra los límites efectivos (si los límites son válidos) y el paso. */
function erroresValor(ruta: string, valor: number, limites: LimitesBarra, limitesValidos: boolean): ErrorCampo[] {
  if (!limitesValidos) return [];
  const { min, max, step } = limites;
  return enRangoYPaso(valor, min, max, step) ? [] : [errorRango(ruta, min, max, step)];
}

/** Errores de las columnas elegidas: repetidas o ajenas a la regla. */
function erroresColumnas(columnas: readonly string[], codigos: readonly string[]): ErrorCampo[] {
  const errores: ErrorCampo[] = [];
  if (new Set(columnas).size !== columnas.length) {
    errores.push({ ruta: 'data.columnas', mensaje: 'Hay columnas repetidas' });
  }
  if (columnas.some((c) => !codigos.includes(c))) {
    errores.push({ ruta: 'data.columnas', mensaje: 'Hay columnas que no pertenecen a esta regla' });
  }
  return errores;
}

/**
 * Valida el `data` de un cambio contra el tipo y la `definicion` del ítem guardado (rangos, pasos, buckets,
 * `desde ≤ hasta`, estado del proceso). Los mensajes no incluyen el valor recibido.
 * `hoy` es la fecha `AAAA-MM-DD` de negocio (para `proceso.hasta`).
 */
export function validarContraDefinicion(item: ItemConfig, data: DataItem, hoy: string): ErrorCampo[] {
  // `range` es restricción (con `on`) o parámetro de horas (sin `on`): la sección dice cuál.
  const llevaOn = 'on' in data;
  // El esquema ya pide al menos una columna; se avisa aquí con un mensaje propio antes de la forma genérica.
  if (
    (item.tipo === 'window' || item.tipo === 'flag') &&
    'columnas' in data &&
    Array.isArray(data.columnas) &&
    data.columnas.length === 0
  ) {
    return [{ ruta: 'data.columnas', mensaje: 'Debe haber al menos una columna activa' }];
  }
  const forma = DataPorTipo[item.tipo].safeParse(data).success;
  if (!forma || (item.tipo === 'range' && llevaOn !== (item.seccion === 'restricciones'))) {
    return [{ ruta: 'data', mensaje: `Los datos no corresponden a un ítem de tipo ${item.tipo}` }];
  }

  const errores: ErrorCampo[] = [];
  const d = data as Record<string, unknown>; // la forma ya se validó arriba con el esquema estricto del tipo

  switch (item.tipo) {
    case 'window': {
      const { buckets, hasMonto } = item.definicion;
      const meses = d['meses'] as number;
      if (buckets.length === 0) {
        if (meses !== 0)
          errores.push({ ruta: 'data.meses', mensaje: 'Filtro de corte semanal: los meses deben ser 0' });
      } else if (!buckets.includes(meses)) {
        errores.push({ ruta: 'data.meses', mensaje: `Los meses deben ser uno de: ${buckets.join(', ')}` });
      }
      if (hasMonto === true && d['monto'] === undefined) {
        errores.push({ ruta: 'data.monto', mensaje: 'Falta el monto' });
      }
      if (hasMonto === true) {
        const limites = limitesMonto({ data: d as { montoMin?: number; montoMax?: number } });
        // Sin límites en la data, los del monto por defecto se dan por buenos y no se revisan.
        const traeLimites = d['montoMin'] !== undefined || d['montoMax'] !== undefined;
        const errLimites = traeLimites ? erroresLimites(limites, 'data.montoMin', 'data.montoMax') : [];
        errores.push(...errLimites);
        if (typeof d['monto'] === 'number') {
          errores.push(...erroresValor('data.monto', d['monto'], limites, errLimites.length === 0));
        }
      } else if (d['montoMin'] !== undefined || d['montoMax'] !== undefined) {
        const ruta = d['montoMin'] !== undefined ? 'data.montoMin' : 'data.montoMax';
        errores.push({ ruta, mensaje: 'Esta regla no tiene barra de monto' });
      }
      const columnas = d['columnas'] as string[] | undefined;
      // La lista vacía ya se rechazó arriba, antes de la forma.
      if (columnas !== undefined) errores.push(...erroresColumnas(columnas, item.codigos));
      // Sin `hasMonto` el `monto` que venga se conserva tal cual (el seed lo guarda así y el cliente lo reenvía).
      break;
    }
    case 'slider': {
      const limites = limitesSlider({ definicion: item.definicion, data: d as { min?: number; max?: number } });
      // Sin `min`/`max` en la data, los límites de la definición se dan por buenos y no se revisan.
      const traeLimites = d['min'] !== undefined || d['max'] !== undefined;
      const errLimites = traeLimites ? erroresLimites(limites, 'data.min', 'data.max') : [];
      errores.push(
        ...errLimites,
        ...erroresValor('data.value', d['value'] as number, limites, errLimites.length === 0),
      );
      break;
    }
    case 'range': {
      const { min, max, step } = item.definicion;
      const [desde, hasta] = d['value'] as [number, number];
      if (!enRangoYPaso(desde, min, max, step)) errores.push(errorRango('data.value.0', min, max, step));
      if (!enRangoYPaso(hasta, min, max, step)) errores.push(errorRango('data.value.1', min, max, step));
      // `desde ≤ hasta` solo en restricciones; el parámetro de horas no lo exige.
      if (llevaOn && desde > hasta)
        errores.push({ ruta: 'data.value', mensaje: 'El inicio no puede ser mayor que el fin' });
      break;
    }
    case 'proceso': {
      const activo = d['activo'] as boolean;
      const hasta = d['hasta'] as string | null;
      if (activo && hasta !== null) {
        errores.push({ ruta: 'data.hasta', mensaje: 'Con el proceso activo no corresponde una fecha de reactivación' });
      } else if (!activo && hasta === null) {
        errores.push({ ruta: 'data.hasta', mensaje: 'Indica hasta qué fecha se detiene (máximo 7 días)' });
      } else if (!activo && hasta !== null && hasta < hoy) {
        errores.push({ ruta: 'data.hasta', mensaje: 'La fecha no puede ser anterior a hoy' });
      } else if (!activo && hasta !== null && hasta > fechaMaxDetencion(hoy)) {
        errores.push({ ruta: 'data.hasta', mensaje: 'La detención admite hasta 7 días' });
      }
      break;
    }
    case 'flag': {
      const columnas = d['columnas'] as string[] | undefined;
      if (columnas !== undefined) {
        // La lista vacía ya se rechazó arriba, antes de la forma.
        if (item.definicion.elegirColumnas !== true) {
          errores.push({ ruta: 'data.columnas', mensaje: 'Esta regla no permite elegir columnas' });
        }
        errores.push(...erroresColumnas(columnas, item.codigos));
      }
      break;
    }
    // rango, literal, date y lockwin no tienen límites en la definición: basta la forma (horas 0–23, fecha válida).
    default:
      break;
  }
  return errores;
}
