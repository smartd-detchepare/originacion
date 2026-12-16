import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Dialog } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import type { DataItem, ItemConfig } from '@originacion/contracts';
import {
  AuthFake,
  PROVIDERS_AUTH_FAKE,
  USUARIO_ADMIN,
  USUARIO_EDITOR,
  USUARIO_LECTOR,
} from '../../../core/auth/auth.testing';
import { R_CASTIGO, R_NORM, R_SEMANAL } from '../restricciones.testing';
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

  const engranajeDe = (el: HTMLElement) => el.querySelector<HTMLButtonElement>('.btn-columnas');

  const filas = (el: HTMLElement) =>
    Array.from(el.querySelectorAll('.info-pop dl > div')).map((f) => [
      f.querySelector('dt')?.textContent?.trim(),
      textoVisible(f.querySelector('dd')).replace(/&lt;/g, '<').replace(/&gt;/g, '>'),
    ]);

  it('muestra título, descripción, info técnica y el control del tipo', async () => {
    const { el } = await crear(R_RENTA);
    expect(el.querySelector('.card-title')?.textContent).toBe('Renta mínima prospecto');
    expect(el.querySelector('.card-desc')?.textContent).toContain('Si no hay dato de renta, no se excluye');
    expect(filas(el)).toEqual([
      ['Campo en base de datos', 'RTA_FINAL_MONTO'],
      ['Aplica a', 'Solo prospectos'],
      ['Motivo de exclusión', 'Renta menor a mercado objetivo'],
      ['Condición de exclusión', 'Excluye si RTA_FINAL_MONTO < $2.200.000'],
      ['Tipo de control', 'Slide'],
      ['Última modificación', 'v3 · Ana Rojas · 10-07 10:00'],
    ]);
    expect(el.querySelector('app-control-slider')).not.toBeNull();
    expect(el.querySelector('.tag')).toBeNull();
  });

  it('con varios códigos usa "Campos en base de datos"; el tipo window sin monto dice "Ventana"', async () => {
    const { el } = await crear(R_CASTIGO);
    expect(filas(el)[0]).toEqual(['Campos en base de datos', 'CMF_SDO_CAS_DIR_1 (activa) CAST_CMF_2_6 (activa)']);
    expect(filas(el)[4]).toEqual(['Tipo de control', 'Ventana + monto']);
    expect(filas(el)[3]).toEqual(['Condición de exclusión', 'Excluye si CMF_SDO_CAS_DIR_1 > $0 o CAST_CMF_2_6 > $0']);
    expect(el.querySelector('app-control-window')).not.toBeNull();
  });

  describe('columnas de una regla de ventana', () => {
    const engranaje = (el: HTMLElement) =>
      el.querySelector<HTMLButtonElement>('button[aria-label^="Configurar columnas"]');
    const modal = () => document.querySelector('ui-modal');
    const casillas = () => Array.from(document.querySelectorAll<HTMLInputElement>('ui-modal input[type="checkbox"]'));
    const boton = (texto: string) =>
      Array.from(document.querySelectorAll<HTMLButtonElement>('ui-modal button')).find(
        (b) => b.textContent?.trim() === texto,
      );
    async function abrir(el: HTMLElement) {
      engranaje(el)?.click();
      await vi.waitFor(() => {
        TestBed.tick();
        expect(casillas().length).toBeGreaterThan(0);
      });
    }
    async function cerrado() {
      await vi.waitFor(() => {
        TestBed.tick();
        expect(modal()).toBeNull();
      });
    }

    afterEach(() => TestBed.inject(Dialog).closeAll());

    it('la ventana de observación está oculta y las casillas ya no están en la tarjeta', async () => {
      const { el } = await crear(R_CASTIGO);
      expect(textoVisible(el)).not.toContain('Ventana de observación');
      expect(textoVisible(el)).not.toContain('Columnas que revisa');
      expect(el.querySelector('.card-body input[type="checkbox"]')).toBeNull();
    });

    it('el engranaje va a la izquierda del switch, con su nombre accesible', async () => {
      const { el } = await crear(R_CASTIGO);
      const boton = engranaje(el);
      expect(boton?.getAttribute('aria-label')).toBe('Configurar columnas de Castigo directo CMF');
      expect(boton?.title).toBe('Configurar columnas');
      expect(boton?.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
      expect(boton?.nextElementSibling?.tagName).toBe('UI-SWITCH');
      expect(boton?.disabled).toBe(false);
    });

    it('solo aparece en reglas de ventana con 2 o más columnas', async () => {
      expect(engranaje((await crear(R_RENTA)).el)).toBeNull();
      expect(engranaje((await crear(R_NORM)).el)).toBeNull();
      expect(engranaje((await crear({ ...R_CASTIGO, codigos: ['CMF_SDO_CAS_DIR_1'] })).el)).toBeNull();
    });

    describe('solo switch con columnas elegibles', () => {
      const eligible = {
        ...R_NORM,
        definicion: { ...R_NORM.definicion, elegirColumnas: true },
        data: { on: true, value: true },
      } as ItemConfig;

      it('el engranaje aparece solo con `elegirColumnas` y 2 o más columnas', async () => {
        expect(engranaje((await crear(eligible)).el)).not.toBeNull();
        expect(engranaje((await crear(R_NORM)).el)).toBeNull();
        expect(engranaje((await crear({ ...eligible, codigos: ['NORM_INT_1_3'] } as ItemConfig)).el)).toBeNull();
        expect(engranaje((await crear(R_SEMANAL)).el)).toBeNull();
      });

      it('queda deshabilitado con la regla apagada', async () => {
        expect(engranaje((await crear(eligible, { on: false, value: true })).el)?.disabled).toBe(true);
      });

      it('desmarcar una columna y «Aplicar» emite `columnas` en el orden de la regla', async () => {
        const { el, emitidos } = await crear(eligible);
        await abrir(el);
        expect(textoVisible(modal())).toContain('2 de 2 columnas activas');
        casillas()[0]?.click();
        TestBed.tick();
        expect(textoVisible(modal())).toContain('1 de 2 columnas activas');
        boton('Aplicar')?.click();
        await cerrado();
        expect(emitidos).toEqual([{ on: true, value: true, columnas: ['NORM_INT_4_6'] }]);
      });

      it('la última casilla marcada no se desmarca y sin cambios no emite', async () => {
        const { el, emitidos } = await crear(eligible, { on: true, value: true, columnas: ['NORM_INT_4_6'] });
        await abrir(el);
        expect(casillas().map((c) => c.disabled)).toEqual([false, true]);
        boton('Aplicar')?.click();
        await cerrado();
        expect(emitidos).toEqual([]);
      });

      it('el popover marca las activas y la condición muestra solo esas columnas', async () => {
        const { el } = await crear(eligible, { on: true, value: true, columnas: ['NORM_INT_4_6'] });
        expect(filas(el)).toContainEqual(['Condición de exclusión', 'Excluye si NORM_INT_4_6 = 1']);
        const codigos = Array.from(el.querySelectorAll('.info-pop code'));
        expect(codigos.map((c) => c.classList.contains('apagado'))).toEqual([true, false]);
      });
    });

    it('queda deshabilitado con la pantalla en solo lectura o con la regla apagada', async () => {
      expect(engranaje((await crear(R_CASTIGO, R_CASTIGO.data, true)).el)?.disabled).toBe(true);
      expect(engranaje((await crear(R_CASTIGO, { on: false, meses: 6, monto: 0 })).el)?.disabled).toBe(true);
    });

    it('abrir, desmarcar una columna y «Aplicar» emite `columnas` en el orden de la regla', async () => {
      const { el, emitidos } = await crear(R_CASTIGO);
      await abrir(el);
      expect(document.querySelector('ui-modal h3')?.textContent).toBe('Columnas que revisa');
      expect(textoVisible(modal())).toContain('Castigo directo CMF');
      expect(textoVisible(modal())).toContain('2 de 2 columnas activas');
      expect(document.querySelector('ui-modal textarea')).toBeNull();
      casillas()[0]?.click();
      TestBed.tick();
      expect(textoVisible(modal())).toContain('1 de 2 columnas activas');
      boton('Aplicar')?.click();
      await cerrado();
      expect(emitidos).toEqual([{ on: true, meses: 6, monto: 0, columnas: ['CAST_CMF_2_6'] }]);
    });

    it('cancelar no emite', async () => {
      const { el, emitidos } = await crear(R_CASTIGO);
      await abrir(el);
      casillas()[0]?.click();
      boton('Cancelar')?.click();
      await cerrado();
      expect(emitidos).toEqual([]);
    });

    it('aplicar sin cambios no emite', async () => {
      const { el, emitidos } = await crear(R_CASTIGO);
      await abrir(el);
      boton('Aplicar')?.click();
      await cerrado();
      expect(emitidos).toEqual([]);
    });

    it('parte de la data en edición y la última columna marcada no se puede desmarcar', async () => {
      const { el, emitidos } = await crear(R_CASTIGO, { on: true, meses: 6, monto: 0, columnas: ['CAST_CMF_2_6'] });
      await abrir(el);
      expect(casillas().map((c) => c.checked)).toEqual([false, true]);
      expect(casillas().map((c) => c.disabled)).toEqual([false, true]);
      expect(casillas()[1]?.closest('label')?.title).toBe('Debe quedar al menos una columna');
      casillas()[1]?.click();
      boton('Aplicar')?.click();
      await cerrado();
      expect(emitidos).toEqual([]);
    });

    it('pide las descripciones una sola vez aunque se abra el modal dos veces, y las muestra', async () => {
      TestBed.configureTestingModule({
        providers: [provideHttpClient(), provideHttpClientTesting(), ...PROVIDERS_AUTH_FAKE],
      });
      const http = TestBed.inject(HttpTestingController);
      const { el } = await crear(R_CASTIGO);
      await abrir(el);
      http
        .expectOne('/api/v1/variables/descripciones')
        .flush({ descripciones: { CAST_CMF_2_6: 'Castigo 2 a 6 meses' } });
      await vi.waitFor(() => {
        TestBed.tick();
        expect(textoVisible(modal())).toContain('Castigo 2 a 6 meses');
      });
      boton('Cancelar')?.click();
      await cerrado();
      await abrir(el);
      http.expectNone('/api/v1/variables/descripciones');
      expect(textoVisible(modal())).toContain('Castigo 2 a 6 meses');
    });

    it('el popover «i» marca activas y apagadas según la data en edición', async () => {
      const { el } = await crear(R_CASTIGO, { on: true, meses: 6, monto: 0, columnas: ['CAST_CMF_2_6'] });
      const codigos = Array.from(el.querySelectorAll('.info-pop code'));
      expect(codigos.map((c) => c.classList.contains('apagado'))).toEqual([true, false]);
      expect(codigos.map((c) => c.classList.contains('activo'))).toEqual([false, true]);
    });

    it('en las reglas que no son de ventana el popover no marca códigos', async () => {
      const { el } = await crear(R_RENTA);
      expect(el.querySelector('.info-pop code.activo, .info-pop code.apagado, .info-pop .sr-only')).toBeNull();
    });
  });

  it('muestra la etiqueta "Por confirmar" solo en las reglas pendientes', async () => {
    const pendiente = await crear(R_NORM);
    expect(pendiente.el.querySelector('.tag.pend')?.textContent?.trim()).toBe('Por confirmar');
    const confirmada = await crear(R_RENTA);
    expect(confirmada.el.querySelector('.tag.pend')).toBeNull();
  });

  it('muestra "No se publica al proceso" con su explicación solo si la restricción no tiene traducción', async () => {
    const sin = await crear(R_RENTA);
    expect(sin.el.querySelector('ui-tag[title]')).toBeNull();
    sin.fixture.componentRef.setInput('sinTraduccion', true);
    await sin.fixture.whenStable();
    const aviso = sin.el.querySelector('ui-tag[title]');
    expect(aviso?.textContent?.trim()).toBe('No se publica al proceso');
    expect(aviso?.getAttribute('title')).toContain('El proceso no aplica esta restricción');
  });

  it('elige el control por tipo; el solo switch no lleva control, barra ni engranaje', async () => {
    expect((await crear(R_RENTA)).el.querySelector('app-control-slider')).not.toBeNull();
    const norm = await crear(R_NORM);
    expect(norm.el.querySelector('.card-body')).toBeNull();
    expect(norm.el.querySelector('app-control-slider, app-control-window, app-control-range')).toBeNull();
    expect(engranajeDe(norm.el)).toBeNull();
    expect(norm.el.querySelector('input[role="switch"]')).not.toBeNull();
  });

  it('solo switch: la información técnica muestra la condición unida por «o»', async () => {
    const { el } = await crear(R_NORM);
    expect(filas(el)).toContainEqual(['Condición de exclusión', 'Excluye si NORM_INT_1_3 = 1 o NORM_INT_4_6 = 1']);
    expect(filas(el)).toContainEqual(['Tipo de control', 'Solo switch']);
    expect(filas((await crear(R_SEMANAL)).el)).toContainEqual([
      'Condición de exclusión',
      'Excluye si CMF_SDO_CAS_DIR > 0',
    ]);
  });

  it('una tarjeta de solo switch muestra su descripción no técnica', async () => {
    const castigos: ItemConfig = {
      id: 'r_cast_int',
      seccion: 'restricciones',
      grupo: 'interno',
      nombre: 'Castigos internos',
      codigos: ['CAST_INT_1', 'CAST_INT_2_6'],
      orden: 7,
      tipo: 'flag',
      definicion: {
        aplica: 'Ambos',
        motivo: 'Mal comportamiento de pago',
        excluye: { operador: '>', valor: 0 },
        desc: 'Excluye a quien tiene deudas castigadas en BICE en los últimos 5 años.',
      },
      data: { on: true, value: true },
      por: R_NORM.por,
      porNombre: R_NORM.porNombre,
      en: R_NORM.en,
      version: R_NORM.version,
    };
    const { el } = await crear(castigos);
    expect(el.querySelector('.card-desc')?.textContent).toContain('deudas castigadas en BICE en los últimos 5 años');
  });

  it('solo las semanales tienen la fila «Condición adicional» en el popover', async () => {
    expect(filas((await crear(R_SEMANAL)).el)).toContainEqual([
      'Condición adicional',
      'Solo si CMF_FECHA_PROCESO > CMF_FECHA_PROCESO_1 + 1 mes (el corte semanal es más nuevo que el mensual)',
    ]);
    expect(filas((await crear(R_NORM)).el).map((f) => f[0])).not.toContain('Condición adicional');
  });

  it('el switch emite el ítem con `on` cambiado y la tarjeta apagada deja el control inerte', async () => {
    const { fixture, el, emitidos } = await crear(R_NORM);
    const sw = el.querySelector('input[role="switch"]') as HTMLInputElement;
    expect(sw.getAttribute('aria-label')).toBe('Activar Normalización');
    expect(el.querySelector('.card')?.classList.contains('on')).toBe(false);
    sw.click();
    expect(emitidos.at(-1)).toEqual({ on: true, value: true });

    fixture.componentRef.setInput('data', { on: true, value: true });
    await fixture.whenStable();
    expect(el.querySelector('.card')?.classList.contains('on')).toBe(true);
  });

  it('la tarjeta apagada deja el control inerte', async () => {
    const { el } = await crear(R_CASTIGO, { on: false, meses: 6, monto: 0 });
    expect(el.querySelector('.card-body')?.hasAttribute('inert')).toBe(true);
  });

  it('editar el control emite el valor completo del ítem', async () => {
    const { el, emitidos } = await crear(R_CASTIGO, { on: true, meses: 6, monto: 0 });
    const slider = el.querySelector<HTMLInputElement>('app-control-window input[type="range"]');
    expect(slider).not.toBeNull();
    slider!.value = '500000';
    slider!.dispatchEvent(new Event('input', { bubbles: true }));
    expect(emitidos.at(-1)).toEqual({ on: true, meses: 6, monto: 500000 });
  });

  it('marca la tarjeta con cambios sin guardar y deshabilita todo para el Lector', async () => {
    const { fixture, el } = await crear(R_NORM, R_NORM.data, true);
    expect((el.querySelector('input[role="switch"]') as HTMLInputElement).disabled).toBe(true);
    expect(el.querySelector('.card')?.classList.contains('dirty')).toBe(false);
    fixture.componentRef.setInput('sucio', true);
    await fixture.whenStable();
    expect(el.querySelector('.card')?.classList.contains('dirty')).toBe(true);
  });

  it('con un cambio remoto marca la tarjeta en conflicto, muestra la nota y "Usar la suya" emite', async () => {
    const { fixture, el } = await crear(R_NORM);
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
    const { fixture, el } = await crear(R_NORM);
    expect(el.querySelector('.card')?.classList.contains('flash')).toBe(false);
    fixture.componentRef.setInput('destello', 1);
    await fixture.whenStable();
    expect(el.querySelector('.card')?.classList.contains('flash')).toBe(true);
  });

  describe('Editar límites', () => {
    const conRol = async (usuario: typeof USUARIO_ADMIN, item: ItemConfig) => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [provideHttpClient(), ...PROVIDERS_AUTH_FAKE] });
      TestBed.inject(AuthFake).fijarUsuario(usuario);
      return crear(item);
    };
    const boton = (el: HTMLElement) =>
      Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Editar límites');

    it('ningún rol lo ve en la tarjeta (se edita en el Catálogo de variables)', async () => {
      for (const usuario of [USUARIO_ADMIN, USUARIO_EDITOR, USUARIO_LECTOR]) {
        expect(boton((await conRol(usuario, R_RENTA)).el)).toBeUndefined();
        expect(boton((await conRol(usuario, R_CASTIGO)).el)).toBeUndefined();
      }
    });
  });
});
