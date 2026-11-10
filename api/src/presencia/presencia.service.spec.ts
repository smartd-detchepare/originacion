import type { Usuario } from '@originacion/contracts';
import { describe, expect, it } from 'vitest';
import { Reloj } from '../common/reloj.js';
import type { SpannerService, Tx } from '../spanner/index.js';
import type { FilaPresencia, PresenciaRepository } from './presencia.repository.js';
import { PresenciaService } from './presencia.service.js';

class RelojFalso extends Reloj {
  constructor(private hora: Date) {
    super();
  }
  ahora(): Date {
    return new Date(this.hora.getTime());
  }
  fijar(hora: Date): void {
    this.hora = hora;
  }
}

const ANA: Usuario = { correo: 'ana@demo.local', nombre: 'Ana Rojas', iniciales: 'AR', rol: 'Lector' };
const HORA = new Date('2026-11-10T15:00:00.000Z');

function crear(filas: FilaPresencia[] = []) {
  const llamadas: { metodo: string; args: unknown[] }[] = [];
  const tx = {} as Tx;
  const spanner = {
    runInTransaction: <T>(fn: (t: Tx) => Promise<T>) => fn(tx),
    consultar: () => Promise.resolve(filas),
  } as unknown as SpannerService;
  const repo = {
    latir: (_tx: Tx, latido: unknown) => {
      llamadas.push({ metodo: 'latir', args: [latido] });
      return Promise.resolve();
    },
    borrar: (_tx: Tx, usuario: string) => {
      llamadas.push({ metodo: 'borrar', args: [usuario] });
      return Promise.resolve();
    },
    conectados: (_lector: unknown, desde: Date) => {
      llamadas.push({ metodo: 'conectados', args: [desde] });
      return Promise.resolve(filas);
    },
  } as unknown as PresenciaRepository;
  const reloj = new RelojFalso(HORA);
  return { servicio: new PresenciaService(spanner, repo, reloj), reloj, llamadas };
}

describe('PresenciaService', () => {
  it('el latido usa la hora del reloj inyectado', async () => {
    const { servicio, llamadas } = crear();
    await servicio.latir(ANA);
    expect(llamadas).toEqual([
      { metodo: 'latir', args: [{ usuario: 'ana@demo.local', usuarioNombre: 'Ana Rojas', vistoEn: HORA }] },
    ]);
  });

  it('salir borra al usuario del token', async () => {
    const { servicio, llamadas } = crear();
    await servicio.salir(ANA);
    expect(llamadas).toEqual([{ metodo: 'borrar', args: ['ana@demo.local'] }]);
  });

  it('conectados consulta desde 75 s antes del reloj y devuelve la forma del contrato', async () => {
    const { servicio, llamadas } = crear([
      { usuario: 'ana@demo.local', usuarioNombre: 'Ana Rojas', vistoEn: new Date('2026-11-10T14:59:30.000Z') },
    ]);
    const respuesta = await servicio.conectados();
    expect(llamadas).toEqual([{ metodo: 'conectados', args: [new Date('2026-11-10T14:58:45.000Z')] }]);
    expect(respuesta).toEqual([
      { usuario: 'ana@demo.local', usuarioNombre: 'Ana Rojas', vistoEn: '2026-11-10T14:59:30.000Z' },
    ]);
  });
});
