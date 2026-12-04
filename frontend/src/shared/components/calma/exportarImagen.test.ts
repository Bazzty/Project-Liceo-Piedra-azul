import { describe, expect, it, vi } from 'vitest';
import { CARACTERES_MAXIMOS, exportarWebp, LADO_MAXIMO, tamanoReducido } from '@/shared/components/calma/exportarImagen';

describe('tamanoReducido', () => {
  it('reduce a 1024 de lado mayor manteniendo la proporción, y nunca agranda', () => {
    expect(tamanoReducido(2048, 1024)).toEqual({ ancho: LADO_MAXIMO, alto: 512 });
    expect(tamanoReducido(900, 1800)).toEqual({ ancho: 512, alto: LADO_MAXIMO });
    expect(tamanoReducido(300, 200)).toEqual({ ancho: 300, alto: 200 });
  });
});

const lienzoFalso = (largos: (calidad: number, ancho: number) => number, tipo = 'image/webp') => {
  const copias: { width: number; height: number }[] = [];
  const crear = () => {
    const copia = {
      width: 0,
      height: 0,
      getContext: () => ({ fillRect: vi.fn(), drawImage: vi.fn(), fillStyle: '' }),
      toDataURL: vi.fn((_t: string, calidad: number) => `data:${tipo};base64,` + 'A'.repeat(largos(calidad, copia.width))),
    };
    copias.push(copia);
    return copia as unknown as HTMLCanvasElement;
  };
  return { crear, copias };
};

describe('exportarWebp', () => {
  const origen = { width: 2000, height: 1000 } as unknown as HTMLCanvasElement;

  it('si cabe a la primera, devuelve un data URL webp de 1024 px', () => {
    const { crear, copias } = lienzoFalso(() => 1000);
    const url = exportarWebp(origen, '#fff', crear);
    expect(url?.startsWith('data:image/webp;base64,')).toBe(true);
    expect(copias[0]).toMatchObject({ width: 1024, height: 512 });
  });

  it('baja la calidad y luego el tamaño hasta que cabe en 400 000 caracteres', () => {
    const { crear, copias } = lienzoFalso((calidad, ancho) => (calidad >= 0.5 || ancho > 700 ? 500_000 : 100_000));
    const url = exportarWebp(origen, '#fff', crear);
    expect(url).not.toBeNull();
    expect(url!.length).toBeLessThanOrEqual(CARACTERES_MAXIMOS);
    expect(copias.length).toBeGreaterThan(1);
    expect(copias[copias.length - 1].width).toBeLessThanOrEqual(640);
  });

  it('si el navegador no crea webp, usa png achicando hasta que quepa', () => {
    const { crear, copias } = lienzoFalso((_c, ancho) => (ancho > 700 ? 500_000 : 100_000), 'image/png');
    const url = exportarWebp(origen, '#fff', crear);
    expect(url?.startsWith('data:image/png;base64,')).toBe(true);
    expect(copias[copias.length - 1].width).toBeLessThanOrEqual(640);
  });

  it('si nunca cabe (ni en png), devuelve null', () => {
    expect(exportarWebp(origen, '#fff', lienzoFalso(() => 900_000, 'image/png').crear)).toBeNull();
    expect(exportarWebp(origen, '#fff', lienzoFalso(() => 900_000).crear)).toBeNull();
  });
});
