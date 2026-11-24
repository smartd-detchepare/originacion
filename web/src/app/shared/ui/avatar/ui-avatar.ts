import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type TamanoAvatar = 'md' | 'sm' | 'mini';

const COLORES = [
  'var(--color-primary-60)',
  'var(--color-secondary-70)', // contraste AA con iniciales blancas (secondary-60 daba 4,17:1)
  'var(--color-warning-80)',
  'var(--color-error-60)',
  'var(--color-primary-80)',
];

/** Iniciales de un nombre (máximo dos letras, en mayúsculas). */
export function iniciales(nombre: string): string {
  return nombre
    .split(' ')
    .filter((p) => p.length > 0)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

/** Color estable para un nombre (la paleta del prototipo). */
export function colorAvatar(nombre: string): string {
  const suma = [...nombre].reduce((a, c) => a + c.charCodeAt(0), 0);
  return COLORES[suma % COLORES.length] ?? COLORES[0] ?? '';
}

/** Avatar con iniciales (`.avatar` y `.mini-av` del prototipo). `md` usa el color de acento; `mini` el color del usuario. */
@Component({
  selector: 'ui-avatar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span
    class="avatar"
    [class]="tamano()"
    [style.background]="fondo()"
    [attr.aria-label]="conEtiqueta() ? nombre() : null"
    [attr.aria-hidden]="conEtiqueta() ? null : 'true'"
    >{{ texto() }}</span
  >`,
  host: { class: 'inline-flex flex-none' },
})
export class UiAvatar {
  readonly nombre = input.required<string>();
  readonly tamano = input<TamanoAvatar>('md');
  /** Color de fondo; por omisión, el de acento (md y sm) o el derivado del nombre (mini). */
  readonly color = input<string | null>(null);
  /** Si es verdadero, el lector de pantalla lee el nombre completo; si no, el avatar se oculta (decorativo). */
  readonly conEtiqueta = input(false);

  protected readonly texto = computed(() => iniciales(this.nombre()));
  protected readonly fondo = computed(
    () => this.color() ?? (this.tamano() === 'mini' ? colorAvatar(this.nombre()) : null),
  );
}
