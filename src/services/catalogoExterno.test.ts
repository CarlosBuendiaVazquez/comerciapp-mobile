import { describe, test, expect, vi, afterEach } from 'vitest';
import fs from 'node:fs';
import { buscarProductoPorCodigo, inferirCategoria } from './catalogoExterno';
import { CATEGORIAS_PRODUCTO } from '../models/producto';

const respuesta = (producto: Record<string, unknown> | null) =>
  new Response(JSON.stringify(producto ? { status: 1, product: producto } : { status: 0 }), { status: 200 });
const comprimir = async () => 'data:image/jpeg;base64,PEQUEÑA';

afterEach(() => vi.unstubAllGlobals());

describe('catálogo externo (Open Food Facts)', () => {
  test('arma nombre con marca y contenido, infiere categoría y comprime la foto', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('openfoodfacts.org/api')) {
        return respuesta({ product_name: 'Coca-Cola', brands: 'Coca-Cola,The Coca-Cola Company', quantity: '600 ml', categories_tags: ['en:beverages', 'en:sodas'], image_front_url: 'https://img/grande.jpg' });
      }
      if (url === 'https://img/grande.jpg') return new Response(new Blob(['x']), { status: 200 });
      return respuesta(null);
    });
    vi.stubGlobal('fetch', fetchMock);
    const r = await buscarProductoPorCodigo('7501055300075', { comprimir });
    expect(r).toEqual({ nombre: 'Coca-Cola 600 ml', categoria: 'Bebidas', fotoDataUrl: 'data:image/jpeg;base64,PEQUEÑA' });
  });

  test('consulta los 3 catálogos al mismo tiempo y gana el de alimentos', async () => {
    const llamadas: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      llamadas.push(url);
      if (url.includes('openbeautyfacts')) return respuesta({ product_name: 'Shampoo' });
      if (url.includes('openfoodfacts')) return respuesta({ product_name: 'Galletas Marías', categories_tags: ['en:biscuits'] });
      return respuesta(null);
    }));
    const r = await buscarProductoPorCodigo('123456', { comprimir });
    expect(llamadas.filter(u => u.includes('/api/v2/product/'))).toHaveLength(3);
    expect(r?.nombre).toBe('Galletas Marías');
    expect(r?.categoria).toBe('Botanas y dulces');
  });

  test('si nadie lo tiene, devuelve null', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => respuesta(null)));
    expect(await buscarProductoPorCodigo('000', { comprimir })).toBeNull();
  });

  test('sin internet no espera: devuelve null de inmediato', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('navigator', { onLine: false });
    expect(await buscarProductoPorCodigo('7501055300075', { comprimir })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('si la foto falla, igual devuelve nombre y categoría', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      url.startsWith('https://img') ? new Response('', { status: 404 }) : url.includes('openfoodfacts') ? respuesta({ product_name: 'Leche', image_front_small_url: 'https://img/x.jpg' }) : respuesta(null)
    ));
    const r = await buscarProductoPorCodigo('1', { comprimir });
    expect(r).toMatchObject({ nombre: 'Leche', fotoDataUrl: null });
  });

  test('las categorías que infiere siempre están en la lista cerrada', () => {
    for (const tags of [['en:beverages'], ['en:cheeses'], ['en:pet-food'], [], ['algo-raro']]) {
      expect(CATEGORIAS_PRODUCTO).toContain(inferirCategoria(tags, 'https://world.openfoodfacts.org/api/v2/product'));
    }
  });
});

test('la lista de categorías de la app y la de la base de datos son la misma', () => {
  const sql = fs.readFileSync('supabase/migrations/20261129130000_categorias.sql', 'utf8');
  const bloque = sql.slice(sql.indexOf('array['), sql.indexOf(']::text[]'));
  const enSql = [...bloque.matchAll(/'([^']+)'/g)].map(m => m[1]);
  expect(enSql).toEqual([...CATEGORIAS_PRODUCTO]);
});
