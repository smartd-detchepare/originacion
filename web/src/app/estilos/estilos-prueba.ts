// TEMPORAL: se elimina en T3.3
import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'app-estilos-prueba',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './estilos-prueba.html',
  styleUrl: './estilos-prueba.scss',
})
export class EstilosPrueba {
  protected readonly colores = [
    'primary-90',
    'primary-80',
    'primary-70',
    'primary-60',
    'primary-50',
    'primary-40',
    'primary-30',
    'primary-20',
    'primary-10',
    'secondary-90',
    'secondary-70',
    'secondary-60',
    'secondary-50',
    'secondary-40',
    'secondary-20',
    'secondary-10',
    'light-gray-50',
    'light-gray-40',
    'light-gray-30',
    'light-gray-20',
    'light-gray-10',
    'dark-gray-100',
    'dark-gray-90',
    'dark-gray-80',
    'error-70',
    'error-60',
    'error-50',
    'error-20',
    'error-10',
    'warning-90',
    'warning-80',
    'warning-50',
    'warning-30',
    'warning-20',
    'warning-10',
  ];
  protected readonly pesos = [400, 500, 600, 700, 800];
}
