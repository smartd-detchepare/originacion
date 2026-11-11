import { Provider, inject } from '@angular/core';
import { CAMBIOS_PENDIENTES } from '../core/auth/cambios-pendientes';
import { ConfiguracionStore } from './configuracion.store';
import { ExcepcionesStore } from './excepciones.store';

/** Reemplaza el `CAMBIOS_PENDIENTES` por defecto con el total de ítems sucios del store más los RUT de excepciones con cambios (para el aviso de cerrar sesión). */
export function provideConfiguracion(): Provider[] {
  return [
    {
      provide: CAMBIOS_PENDIENTES,
      useFactory: () => {
        const store = inject(ConfiguracionStore);
        const excepciones = inject(ExcepcionesStore);
        return () => store.dirtyIds().length + excepciones.cantidad();
      },
    },
  ];
}
