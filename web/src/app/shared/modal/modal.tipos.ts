import type { Signal, Type } from '@angular/core';

export interface OpcionesModal {
  titulo: string;
  /** Texto del cuerpo. Admite marcas simples como `<b>`; el resto se sanea. */
  texto?: string;
  /** Lista de detalle (cada ítem admite marcas simples como `<b>`). */
  items?: readonly string[];
  /** Componente que se muestra bajo el texto y la lista (por ejemplo, los chips de "Reglas aplicadas"). */
  contenido?: Type<unknown>;
  /** Entradas (`input()`) del componente `contenido`; así el llamador comparte con él señales para leer lo que el usuario elige. */
  entradas?: Readonly<Record<string, unknown>>;
  /** Texto corto a la izquierda de los botones (por ejemplo, un conteo). Es una señal para que se actualice mientras el modal está abierto. */
  pie?: Signal<string>;
  /** Texto del botón de confirmación. Por omisión, "Confirmar". */
  okEtiqueta?: string;
  /** Botón de confirmación en rojo (acciones destructivas). */
  peligro?: boolean;
  /** Muestra el campo "Comentario para auditoría (opcional)". Por omisión, sí. */
  comentario?: boolean;
  /** Muestra el botón Cancelar. Por omisión, sí. */
  cancelar?: boolean;
  /**
   * Se llama al pulsar el botón de confirmación: si devuelve `false` el modal sigue abierto (el contenido muestra el
   * error de validación). Sin esta opción, confirmar siempre cierra.
   */
  alConfirmar?: () => boolean;
  /** Ancho de 860 px en lugar de 580 px. */
  ancho?: boolean;
}

export interface ResultadoModal {
  comentario: string;
}
