export interface OpcionesModal {
  titulo: string;
  /** Texto del cuerpo. Admite marcas simples como `<b>`; el resto se sanea. */
  texto?: string;
  /** Lista de detalle (cada ítem admite marcas simples como `<b>`). */
  items?: readonly string[];
  /** Texto del botón de confirmación. Por omisión, "Confirmar". */
  okEtiqueta?: string;
  /** Botón de confirmación en rojo (acciones destructivas). */
  peligro?: boolean;
  /** Muestra el campo "Comentario para auditoría (opcional)". Por omisión, sí. */
  comentario?: boolean;
  /** Muestra el botón Cancelar. Por omisión, sí. */
  cancelar?: boolean;
  /** Ancho de 860 px en lugar de 580 px. */
  ancho?: boolean;
}

export interface ResultadoModal {
  comentario: string;
}
