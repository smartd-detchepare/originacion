import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthFake, PROVIDERS_AUTH_FAKE, USUARIO_EDITOR } from '../../auth/auth.testing';
import { respuestaConRestricciones } from '../../../features/restricciones/restricciones.testing';
import { ConfiguracionApi } from '../../../state/configuracion.api';
import { ConfiguracionStore } from '../../../state/configuracion.store';
import { PROCESO, conVersion } from '../../../state/configuracion.testing';
import { textoVisible } from '../../../shared/texto-prueba';
import { KpisCabecera } from './kpis-cabecera';

describe('KpisCabecera', () => {
  const api = { leer: vi.fn(), cambios: vi.fn(), guardar: vi.fn() };
  let store: ConfiguracionStore;

  async function crear() {
    const fixture = TestBed.createComponent(KpisCabecera);
    await fixture.whenStable();
    const kpis = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.celda')).map((k) => ({
      etiqueta: k.querySelector('.etq')?.textContent?.trim(),
      numero: k.querySelector('.num')?.firstChild?.textContent?.trim(),
      de: k.querySelector('.de')?.textContent?.trim(),
      pie: textoVisible(k.querySelector('.pie')),
      barra: (k.querySelector('.barra span') as HTMLElement | null)?.style.width ?? null,
      icono: k.querySelector('svg.ico')?.getAttribute('class') ?? '',
      punto: k.querySelector('.pie .punto')?.className ?? null,
    }));
    return { fixture, kpis };
  }

  beforeEach(async () => {
    api.leer.mockReset().mockResolvedValue(respuestaConRestricciones());
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideRouter([]),
        ...PROVIDERS_AUTH_FAKE,
        { provide: ConfiguracionApi, useValue: api },
      ],
    });
    TestBed.inject(AuthFake).fijarUsuario(USUARIO_EDITOR);
    store = TestBed.inject(ConfiguracionStore);
  });

  it('sin datos muestra ceros y guiones', async () => {
    const { kpis } = await crear();
    expect(kpis.map((k) => k.etiqueta)).toEqual([
      'Restricciones activas',
      'Novedades activas',
      'Ejecución de hoy',
      'Última modificación',
    ]);
    expect(kpis[0]).toMatchObject({ numero: '0', de: 'de 0 reglas', pie: '0% activas · 0 por confirmar', barra: '0%' });
    expect(kpis[2]).toMatchObject({ numero: '—', pie: '' });
    expect(kpis[3]).toMatchObject({ numero: '—' });
  });

  it('con datos: restricciones, novedades, ejecución de hoy y última modificación', async () => {
    await store.cargar();
    const { kpis } = await crear();
    // 5 reglas, 2 activas (renta mínima y castigo), 2 por confirmar (moroso y normalización)
    expect(kpis[0]).toMatchObject({
      numero: '2',
      de: 'de 5 reglas',
      pie: '40% activas · 2 por confirmar',
      barra: '40%',
    });
    // 2 variables, 1 activa con umbral
    expect(kpis[1]).toMatchObject({
      numero: '1',
      de: 'de 2 variables',
      pie: '50% activas · 1 con umbral',
      barra: '50%',
    });
    // miércoles 15-07, `p_full` vigente
    expect(kpis[2]).toMatchObject({
      numero: 'Novedades clientes · FULL',
      de: 'Diaria · solo clientes',
      pie: 'Próxima mensual: vie 24-07',
    });
    expect(kpis[2]?.icono).toContain('ok');
    expect(kpis[2]?.punto).toContain('ok');
    // el ítem más reciente es el proceso (11-07 09:30 UTC = 05:30 en Santiago)
    expect(kpis[3]).toMatchObject({ numero: '11-07 05:30', de: '11-07 05:30', pie: 'AR por Ana Rojas' });
    expect(kpis[3]?.numero).toBe(kpis[3]?.de);
  });

  it('proceso detenido: "Detenida" en rojo', async () => {
    api.leer.mockResolvedValue({
      ...respuestaConRestricciones(),
      items: respuestaConRestricciones().items.map((i) =>
        i.id === 'proceso' ? conVersion(PROCESO, 4, { activo: false, hasta: null }) : i,
      ),
    });
    await store.cargar();
    const { kpis } = await crear();
    expect(kpis[2]).toMatchObject({
      numero: 'Detenida',
      de: 'Indefinidamente (hasta reactivarlo)',
      pie: 'Sin nuevas ofertas ni actualización del tablón',
    });
    expect(kpis[2]?.icono).toContain('stop');
    expect(kpis[2]?.punto).toContain('stop');
  });

  it('los KPI de restricciones reflejan el borrador al editar', async () => {
    await store.cargar();
    const { fixture } = await crear();
    store.aplicar('r_norm', { on: true, value: true });
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('.num')?.firstChild?.textContent?.trim()).toBe('3');
  });
});
