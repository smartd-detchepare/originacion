import { Routes } from '@angular/router';
import { excepcionesHabilitadas } from './core/shell/features';

export const routes: Routes = [
  // Las implementa T3.4.
  {
    path: 'login-dev',
    loadComponent: () => import('./features/auth/login-dev/login-dev').then((m) => m.LoginDevPlaceholder),
  },
  {
    path: 'sesion-cerrada',
    loadComponent: () =>
      import('./features/auth/sesion-cerrada/sesion-cerrada').then((m) => m.SesionCerradaPlaceholder),
  },
  {
    // Shell de la aplicación; T3.4 le agrega el guard de autenticación.
    path: '',
    loadComponent: () => import('./core/shell/shell').then((m) => m.ShellComponent),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'restricciones' },
      {
        path: 'restricciones',
        data: { view: 'restricciones' },
        loadComponent: () => import('./features/restricciones/restricciones').then((m) => m.RestriccionesPlaceholder),
      },
      {
        path: 'novedades',
        data: { view: 'novedades' },
        loadComponent: () => import('./features/novedades/novedades').then((m) => m.NovedadesPlaceholder),
      },
      {
        path: 'parametros',
        data: { view: 'parametros' },
        loadComponent: () => import('./features/parametros/parametros').then((m) => m.ParametrosPlaceholder),
      },
      {
        path: 'excepciones',
        data: { view: 'excepciones' },
        canMatch: [excepcionesHabilitadas],
        loadComponent: () => import('./features/excepciones/excepciones').then((m) => m.ExcepcionesPlaceholder),
      },
      {
        path: 'actividad',
        data: { view: 'monitoreo' },
        loadComponent: () => import('./features/actividad/actividad').then((m) => m.ActividadPlaceholder),
      },
      { path: '**', redirectTo: 'restricciones' },
    ],
  },
];
