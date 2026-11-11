/**
 * Avisa a Teams (o al outbox local) de un guardado. Un guardado = un lote = una tarjeta: sirve igual para cambios de
 * configuración, proceso y excepciones, porque todos quedan en `lote_cambio` y `auditoria`.
 *
 * Es una clase abstracta (y no una `interface`) para poder usarla como token de inyección.
 *
 * Contrato: se llama DESPUÉS del commit y sin esperar (`void notificador.notificarLote(id)`). Nunca lanza ni rechaza:
 * un fallo de notificación no puede bloquear ni revertir un guardado.
 */
export abstract class Notificador {
  abstract notificarLote(loteId: string): Promise<void>;
}
