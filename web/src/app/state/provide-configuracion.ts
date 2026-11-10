import { Provider, inject } from '@angular/core';
import { CAMBIOS_PENDIENTES } from '../core/auth/cambios-pendientes';
import { ConfiguracionStore } from './configuracion.store';

/** Reemplaza el `CAMBIOS_PENDIENTES` por defecto con el total de ítems sucios del store (para el aviso de cerrar sesión). */
export function provideConfiguracion(): Provider[] {
  return [
    {
      provide: CAMBIOS_PENDIENTES,
      useFactory: () => {
        const store = inject(ConfiguracionStore);
        return () => store.dirtyIds().length;
      },
    },
  ];
}
