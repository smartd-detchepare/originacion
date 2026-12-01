import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import type { DataItem, ItemConfig } from '@originacion/contracts';
import {
  AuthFake,
  PROVIDERS_AUTH_FAKE,
  USUARIO_ADMIN,
  USUARIO_EDITOR,
  USUARIO_LECTOR,
} from '../../../core/auth/auth.testing';
import { R_CASTIGO, R_EDAD, R_PEP, R_VIGENCIA } from '../restricciones.testing';
import { R_RENTA } from '../../../state/configuracion.testing';
import { textoVisible } from '../../../shared/texto-prueba';
import { TarjetaRegla } from './tarjeta-regla';

describe('TarjetaRegla', () => {
  async function crear(item: ItemConfig, data: DataItem = item.data, deshabilitado = false) {
    const fixture = TestBed.createComponent(TarjetaRegla);
    fixture.componentRef.setInput('item', item);
    fixture.componentRef.setInput('data', data);
    fixture.componentRef.setInput('deshabilitado', deshabilitado);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const emitidos: DataItem[] = [];
    fixture.componentInstance.cambio.subscribe((d) => emitidos.push(d));
    return { fixture, el, emitidos };
  }

  const filas = (el: HTMLElement) =>
    Array.from(el.querySelectorAll('.info-pop dl > div')).map((f) => [
      f.querySelector('dt')?.textContent?.trim(),
      textoVisible(f.querySelector('dd')),
    ]);

  it('muestra título, descripción, info técnica y el control del tipo', async () => {
    const { el } = await crear(R_VIGENCIA);
    expect(el.querySelector('.card-title')?.textContent).toBe('Vigencia de renta ingresada');
    expect(el.querySelector('.card-desc')?.textContent).toContain('Si no hay renta ingresada');
    expect(filas(el)).toEqual([
      ['Campo en base de datos', 'PAU_FEC_ING'],
      ['Aplica a', 'Solo prospectos'],
      ['Motivo de exclusión', 'Renta menor a mercado objetivo'],
      ['Tipo de control', 'Slide'],
      ['Última modificación', 'v3 · Ana Rojas · 10-07 10:00'],
    ]);
    expect(el.querySelector('app-control-slider')).not.toBeNull();
    expect(el.querySelector('.tag')).toBeNull();
  });

  it('con varios códigos usa "Campos en base de datos"; el tipo window sin monto dice "Ventana"', async () => {
    const { el } = await crear(R_CASTIGO);
    expect(filas(el)[0]).toEqual(['Campos en base de datos', 'CMF_SDO_CAS_DIR_1 CAST_CMF_2_6']);
    expect(filas(el)[3]).toEqual(['Tipo de control', 'Ventana + monto']);
    expect(el.querySelector('app-control-window')).not.toBeNull();
  });

  it('la tarjeta de ventana oculta la ventana de observación y ofrece las columnas; desmarcar emite `columnas`', async () => {
    const { el, emitidos } = await crear(R_CASTIGO);
    expect(textoVisible(el)).not.toContain('Ventana de observación');
    expect(textoVisible(el)).toContain('Columnas que revisa');
    const casillas = Array.from(el.querySelectorAll<HTMLInputElement>('.card-body input[type="checkbox"]'));
    expect(casillas.map((c) => c.checked)).toEqual([true, true]);
    casillas[0]?.click();
    expect(emitidos.at(-1)).toEqual({ on: true, meses: 6, monto: 0, columnas: ['CAST_CMF_2_6'] });
  });

  it('muestra la etiqueta "Por confirmar" solo en las reglas pendientes', async () => {
    const pendiente = await crear(R_PEP);
    expect(pendiente.el.querySelector('.tag.pend')?.textContent?.trim()).toBe('Por confirmar');
    const confirmada = await crear(R_RENTA);
    expect(confirmada.el.querySelector('.tag.pend')).toBeNull();
  });

  it('muestra "No se publica al proceso" con su explicación solo si la restricción no tiene traducción', async () => {
    const sin = await crear(R_VIGENCIA);
    expect(sin.el.querySelector('ui-tag[title]')).toBeNull();
    sin.fixture.componentRef.setInput('sinTraduccion', true);
    await sin.fixture.whenStable();
    const aviso = sin.el.querySelector('ui-tag[title]');
    expect(aviso?.textContent?.trim()).toBe('No se publica al proceso');
    expect(aviso?.getAttribute('title')).toContain('El proceso no aplica esta restricción');
  });

  it('elige el control por tipo: flag y range', async () => {
    expect((await crear(R_PEP)).el.querySelector('app-control-flag')).not.toBeNull();
    expect((await crear(R_EDAD)).el.querySelector('app-control-range')).not.toBeNull();
  });

  it('el switch emite el ítem con `on` cambiado y la tarjeta apagada deja el control inerte', async () => {
    const { fixture, el, emitidos } = await crear(R_PEP);
    const sw = el.querySelector('input[role="switch"]') as HTMLInputElement;
    expect(sw.getAttribute('aria-label')).toBe('Activar Persona expuesta políticamente (PEP)');
    expect(el.querySelector('.card')?.classList.contains('on')).toBe(false);
    expect(el.querySelector('.card-body')?.hasAttribute('inert')).toBe(true);
    sw.click();
    expect(emitidos.at(-1)).toEqual({ on: true, value: true });

    fixture.componentRef.setInput('data', { on: true, value: true });
    await fixture.whenStable();
    expect(el.querySelector('.card')?.classList.contains('on')).toBe(true);
    expect(el.querySelector('.card-body')?.hasAttribute('inert')).toBe(false);
  });

  it('editar el control emite el valor completo del ítem', async () => {
    const { el, emitidos } = await crear(R_PEP, { on: true, value: true });
    (el.querySelectorAll('app-control-flag button')[1] as HTMLButtonElement).click();
    expect(emitidos.at(-1)).toEqual({ on: true, value: false });
  });

  it('marca la tarjeta con cambios sin guardar y deshabilita todo para el Lector', async () => {
    const { fixture, el } = await crear(R_PEP, R_PEP.data, true);
    expect((el.querySelector('input[role="switch"]') as HTMLInputElement).disabled).toBe(true);
    expect(el.querySelector('.card')?.classList.contains('dirty')).toBe(false);
    fixture.componentRef.setInput('sucio', true);
    await fixture.whenStable();
    expect(el.querySelector('.card')?.classList.contains('dirty')).toBe(true);
  });

  it('con un cambio remoto marca la tarjeta en conflicto, muestra la nota y "Usar la suya" emite', async () => {
    const { fixture, el } = await crear(R_PEP);
    expect(el.querySelector('.card')?.classList.contains('conflict')).toBe(false);
    expect(el.querySelector('.remote-msg')).toBeNull();
    fixture.componentRef.setInput('remoto', { porNombre: 'Luis Pérez', version: 4, texto: 'Excluye si: No' });
    await fixture.whenStable();
    expect(el.querySelector('.card')?.classList.contains('conflict')).toBe(true);
    expect(textoVisible(el.querySelector('.remote-msg'))).toContain('Luis Pérez guardó este campo (v4)');
    const usados: number[] = [];
    fixture.componentInstance.usarRemoto.subscribe(() => usados.push(1));
    el.querySelector<HTMLButtonElement>('.remote-msg button')?.click();
    expect(usados).toHaveLength(1);
  });

  it('destella cuando sube el contador del ítem', async () => {
    const { fixture, el } = await crear(R_PEP);
    expect(el.querySelector('.card')?.classList.contains('flash')).toBe(false);
    fixture.componentRef.setInput('destello', 1);
    await fixture.whenStable();
    expect(el.querySelector('.card')?.classList.contains('flash')).toBe(true);
  });

  describe('Editar límites según el rol', () => {
    const conRol = async (usuario: typeof USUARIO_ADMIN, item: ItemConfig) => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [provideHttpClient(), ...PROVIDERS_AUTH_FAKE] });
      TestBed.inject(AuthFake).fijarUsuario(usuario);
      return crear(item);
    };
    const boton = (el: HTMLElement) =>
      Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Editar límites');

    it('el Admin lo ve en el deslizador y en la ventana con monto', async () => {
      expect(boton((await conRol(USUARIO_ADMIN, R_RENTA)).el)).toBeDefined();
    });
    it('el Admin lo ve en la ventana con monto', async () => {
      expect(boton((await conRol(USUARIO_ADMIN, R_CASTIGO)).el)).toBeDefined();
    });
    it('el Editor no lo ve', async () => {
      expect(boton((await conRol(USUARIO_EDITOR, R_RENTA)).el)).toBeUndefined();
      expect(boton((await conRol(USUARIO_EDITOR, R_CASTIGO)).el)).toBeUndefined();
    });
    it('el Lector no lo ve', async () => {
      expect(boton((await conRol(USUARIO_LECTOR, R_RENTA)).el)).toBeUndefined();
      expect(boton((await conRol(USUARIO_LECTOR, R_CASTIGO)).el)).toBeUndefined();
    });
  });
});
