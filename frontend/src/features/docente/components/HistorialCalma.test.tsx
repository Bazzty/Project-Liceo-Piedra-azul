import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { CalmaDelServidor } from '@/api/docenteServidor';
import { HistorialCalma } from '@/features/docente/components/HistorialCalma';
import { historialDeCalma } from '@/features/docente/components/calma';

const hace = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
const m = (id: string, dias: number, extra: Partial<CalmaDelServidor> = {}): CalmaDelServidor => ({
  id, ingreso_id: null, lugar: 'liceo', ocurrido_at: hace(dias), animo: null, segundos: 75, actividades: ['respirar-flor'], emocion: null, origen: null, ...extra,
});

const datos = [
  m('1', 1, { emocion: 'enojado', origen: 'lectura', animo: 'mejor' }),
  m('2', 3, { emocion: 'enojado', origen: 'lectura', animo: 'igual', actividades: ['sonidos', 'dibujar'] }),
  m('3', 5, { emocion: 'triste', origen: 'tablero', animo: 'mejor' }),
  m('4', 40, { emocion: 'triste', origen: 'menu', animo: 'peor' }),
];

describe('HistorialCalma', () => {
  it('calcula patrones solo con los últimos 30 días', () => {
    const h = historialDeCalma(datos);
    expect(h.total30).toBe(3);
    expect(h.origenFrecuente).toEqual({ nombre: 'Lectura', veces: 2 });
    expect(h.emocionFrecuente).toEqual({ emocion: 'enojado', veces: 2 });
    expect(h.porcentajeMejor).toBe(67);
  });

  it('muestra emoción, origen, salida, actividades y duración', () => {
    render(<HistorialCalma calma={datos} nombre="Ana" />);
    expect(screen.getByText(/3 veces en los últimos 30 días/)).toBeInTheDocument();
    expect(screen.getByText('67%')).toBeInTheDocument();
    expect(screen.getAllByText(/desde Lectura/)).toHaveLength(2);
    expect(screen.getAllByText(/Entró enojado/)).toHaveLength(2);
    expect(screen.getByText('Sonidos suaves, Dibujar')).toBeInTheDocument();
    expect(screen.getAllByText('Respirar con la flor').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/1 min 15 s/).length).toBe(3);
  });

  it('tolera registros antiguos sin emoción ni origen', () => {
    render(<HistorialCalma calma={[m('x', 2)]} nombre="Ana" />);
    expect(screen.getByText(/No dijo cómo se sentía/)).toBeInTheDocument();
    expect(screen.queryByText(/salió mejor/)).not.toBeInTheDocument();
  });

  it('dice cuando no hay momentos', () => {
    render(<HistorialCalma calma={[]} nombre="Ana" />);
    expect(screen.getByText(/no ha usado la zona de calma/)).toBeInTheDocument();
  });
});
