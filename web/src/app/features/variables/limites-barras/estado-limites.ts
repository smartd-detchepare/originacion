import { computed, signal } from '@angular/core';
import { validarLimites, type ExtremosBarra, type LimitesBarra } from '@originacion/contracts';

/** Texto de un campo numérico a número (`NaN` si está vacío). */
const numero = (txt: string): number => (txt.trim() === '' ? Number.NaN : Number(txt));

/**
 * Estado del modal «Límites de …»: lo escrito en Mínimo y Máximo, sus errores (`validarLimites`) y el aviso general.
 * Lo comparten el modal (que lo muestra) y la pantalla (que lo lee en `alConfirmar`).
 */
export class EstadoLimites {
  readonly minTxt = signal('');
  readonly maxTxt = signal('');
  /** Problema que impide guardar y no es de un campo (por ejemplo, «No hay cambios que guardar»). */
  readonly general = signal<string | null>(null);

  readonly errores = computed(() => {
    const errores = validarLimites({
      min: numero(this.minTxt()),
      max: numero(this.maxTxt()),
      step: this.actuales.step,
    });
    return {
      min: errores.find((e) => e.campo === 'min')?.mensaje ?? null,
      max: errores.find((e) => e.campo === 'max')?.mensaje ?? null,
    };
  });

  /**
   * @param actuales límites vigentes de la barra (parten escritos en los campos).
   * @param formato formato de la barra (`$`, `%`, unidad) para la ayuda bajo cada campo.
   */
  constructor(
    readonly actuales: LimitesBarra,
    readonly formato: (valor: number) => string,
  ) {
    this.minTxt.set(String(actuales.min));
    this.maxTxt.set(String(actuales.max));
  }

  /** Los límites escritos; solo tienen sentido si `errores()` está vacío. */
  valores(): ExtremosBarra {
    return { min: numero(this.minTxt()), max: numero(this.maxTxt()) };
  }

  hayErrores(): boolean {
    const { min, max } = this.errores();
    return min !== null || max !== null;
  }

  /** ¿Los límites escritos son los vigentes? */
  sinCambios(): boolean {
    const { min, max } = this.valores();
    return min === this.actuales.min && max === this.actuales.max;
  }

  /** Ayuda de un campo: el número formateado, o `null` si todavía no es un número. */
  ayuda(txt: string): string | null {
    const n = numero(txt);
    return Number.isFinite(n) ? this.formato(n) : null;
  }
}
