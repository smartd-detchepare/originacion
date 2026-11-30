import { Routes } from '@angular/router';
import { authGuard, loginDevGuard, soloAdmin } from './core/auth/auth.guard';
import { excepcionesHabilitadas, usuariosHabilitados } from './core/shell/features';

export const routes: Routes = [
  {
    path: 'login-dev',
    canActivate: [loginDevGuard],
    loadComponent: () => import('./features/auth/login-dev/login-dev').then((m) => m.LoginDev),
  },
  {
    path: 'sesion-cerrada',
    loadComponent: () => import('./features/auth/sesion-cerrada/sesion-cerrada').then((m) => m.SesionCerrada),
  },
  {
    // Shell de la aplicación: exige sesión.
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./core/shell/shell').then((m) => m.ShellComponent),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'restricciones' },
      {
        path: 'restricciones',
        data: { view: 'restricciones' },
        loadComponent: () => import('./features/restricciones/restricciones').then((m) => m.Restricciones),
      },
      {
        path: 'novedades',
        data: { view: 'novedades' },
        loadComponent: () => import('./features/novedades/novedades').then((m) => m.Novedades),
      },
      {
        path: 'parametros',
        data: { view: 'parametros' },
        loadComponent: () => import('./features/parametros/parametros').then((m) => m.Parametros),
      },
      {
        path: 'excepciones',
        data: { view: 'excepciones' },
        canMatch: [excepcionesHabilitadas],
        loadComponent: () => import('./features/excepciones/excepciones').then((m) => m.Excepciones),
      },
      {
        path: 'actividad',
        data: { view: 'monitoreo' },
        loadComponent: () => import('./features/actividad/actividad').then((m) => m.Actividad),
      },
      {
        path: 'variables',
        data: { view: 'variables' },
        canMatch: [soloAdmin],
        loadComponent: () => import('./features/variables/variables').then((m) => m.Variables),
      },
      {
        path: 'usuarios',
        data: { view: 'usuarios' },
        canMatch: [soloAdmin, usuariosHabilitados],
        loadComponent: () => import('./features/usuarios/usuarios').then((m) => m.Usuarios),
      },
      { path: '**', redirectTo: 'restricciones' },
    ],
  },
];
