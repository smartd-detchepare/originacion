import { FILTROS } from './definiciones.ts';

/**
 * Catálogo inicial de variables (T7.1): una ficha por cada novedad de `FILTROS` (125). El catálogo es independiente
 * de los filtros: desde aquí se copia una vez y los filtros siguen leyendo sus definiciones del seed/código.
 * `id` = id de la novedad (determinista: el seed es idempotente), `codigo` = su primer campo del tablón,
 * `diccionario` = su grupo, `descripcion` = el detalle de la definición (o vacío).
 */
export interface VariableSemilla {
  id: string;
  codigo: string;
  nombre: string;
  diccionario: 'BANCO' | 'CMF' | 'ESTRATEGIA' | 'COMERCIAL' | 'RENTA';
  tipo: 'literal' | 'rango';
  descripcion: string;
  activa: boolean;
}

const DICCIONARIOS = ['BANCO', 'CMF', 'ESTRATEGIA', 'COMERCIAL', 'RENTA'] as const;

export const VARIABLES: VariableSemilla[] = FILTROS.filter((f) => f.etapa === 'NOVEDAD').map((f) => {
  const diccionario = DICCIONARIOS.find((d) => d === f.grupo);
  const codigo = f.codigos[0];
  if (diccionario === undefined || codigo === undefined || (f.tipo !== 'literal' && f.tipo !== 'rango')) {
    throw new Error(`La novedad ${f.id} no se puede convertir en variable`);
  }
  const detalle = f.definicion['detalle'];
  return {
    id: f.id,
    codigo,
    nombre: f.nombre,
    diccionario,
    tipo: f.tipo,
    descripcion: typeof detalle === 'string' ? detalle : '',
    activa: true,
  };
});
