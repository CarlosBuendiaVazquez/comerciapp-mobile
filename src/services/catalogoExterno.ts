import type { CategoriaProducto } from '../models/producto';
import { comprimirImagen } from '../utils/imagen';

export interface InfoCatalogo {
  nombre: string;
  categoria: CategoriaProducto;
  fotoDataUrl: string | null;
}

const ENDPOINTS = [
  'https://world.openfoodfacts.org/api/v2/product',
  'https://world.openbeautyfacts.org/api/v2/product',
  'https://world.openproductsfacts.org/api/v2/product'
] as const;

/** Espera máxima por catálogo (todos se consultan en paralelo). */
const TIEMPO_MAXIMO_MS = 4500;

const REGLAS_CATEGORIA: Array<{ categoria: CategoriaProducto; palabras: string[] }> = [
  { categoria: 'Bebidas', palabras: ['beverage', 'drink', 'soda', 'water', 'juice', 'coffee', 'tea', 'beer', 'wine', 'bebida', 'refresco', 'agua', 'jugo', 'cafe'] },
  { categoria: 'Lácteos y refrigerados', palabras: ['dair', 'milk', 'cheese', 'yogurt', 'butter', 'cream', 'lacteo', 'leche', 'queso', 'yogur'] },
  { categoria: 'Botanas y dulces', palabras: ['snack', 'chip', 'sweet', 'candy', 'chocolate', 'biscuit', 'cookie', 'cracker', 'ice-cream', 'botana', 'dulce', 'galleta'] },
  { categoria: 'Panadería y tortillería', palabras: ['bread', 'bakery', 'tortilla', 'pastry', 'cake', 'pan', 'panaderia'] },
  { categoria: 'Carnes y embutidos', palabras: ['meat', 'poultry', 'fish', 'seafood', 'ham', 'sausage', 'carne', 'pollo', 'jamon', 'salchicha', 'atun'] },
  { categoria: 'Frutas y verduras', palabras: ['fruit', 'vegetable', 'produce', 'fruta', 'verdura'] },
  { categoria: 'Higiene y cuidado personal', palabras: ['hygiene', 'personal-care', 'shampoo', 'soap', 'toothpaste', 'deodorant', 'cosmetic', 'skin', 'hair', 'higiene', 'champu', 'jabon'] },
  { categoria: 'Limpieza del hogar', palabras: ['cleaning', 'detergent', 'laundry', 'bleach', 'dishwashing', 'limpieza', 'detergente', 'cloro'] },
  { categoria: 'Mascotas', palabras: ['pet', 'dog', 'cat', 'mascota', 'perro', 'gato'] },
  { categoria: 'Papelería y varios', palabras: ['stationery', 'office', 'school', 'battery', 'papeleria'] },
  { categoria: 'Abarrotes', palabras: ['cereal', 'pasta', 'rice', 'sauce', 'oil', 'canned', 'spice', 'sugar', 'flour', 'condiment', 'grocer', 'abarrote', 'arroz', 'frijol', 'aceite', 'salsa'] }
];

export function inferirCategoria(tags: unknown, baseUrl: string): CategoriaProducto {
  if (baseUrl.includes('openbeautyfacts')) return 'Higiene y cuidado personal';

  const lista = Array.isArray(tags) ? tags.map(t => String(t).toLowerCase()) : [];
  const texto = lista.join(' ');

  if (texto) {
    for (const regla of REGLAS_CATEGORIA) {
      if (regla.palabras.some(p => texto.includes(p))) return regla.categoria;
    }
  }
  return 'General';
}

/** Descarga la foto y la reduce igual que las fotos tomadas en la app (máx. 720 px, JPEG 70 %). */
async function descargarImagenDataUrl(url: string, comprimir: (b: Blob) => Promise<string>): Promise<string | null> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIEMPO_MAXIMO_MS);
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    return await comprimir(await res.blob());
  } catch {
    return null; // sin foto no pasa nada: se puede tomar después
  }
}

interface ProductoCatalogo {
  product_name?: string;
  product_name_es?: string;
  brands?: string;
  quantity?: string;
  categories_tags?: unknown;
  image_front_small_url?: string;
  image_front_url?: string;
}

/** Consulta un catálogo; null si no lo tiene o no respondió. */
async function consultar(base: string, codigo: string, signal: AbortSignal): Promise<ProductoCatalogo | null> {
  try {
    const res = await fetch(
      `${base}/${encodeURIComponent(codigo)}.json?fields=product_name,product_name_es,brands,quantity,categories_tags,image_front_small_url,image_front_url`,
      { signal }
    );
    if (!res.ok) return null;
    const data = await res.json();
    if (data.status !== 1 || !data.product) return null;
    const p = data.product as ProductoCatalogo;
    return (p.product_name_es || p.product_name || '').trim() ? p : null;
  } catch {
    return null;
  }
}

/**
 * Busca el código en Open Food Facts, Open Beauty Facts y Open Products Facts.
 * Los tres se consultan al mismo tiempo y con una sola espera máxima; si varios
 * lo tienen, gana el primero de la lista (alimentos > belleza > otros).
 */
export async function buscarProductoPorCodigo(
  codigo: string,
  opciones: { comprimir?: (b: Blob) => Promise<string> } = {}
): Promise<InfoCatalogo | null> {
  const limpio = codigo.trim();
  if (!limpio) return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIEMPO_MAXIMO_MS);
  const resultados = await Promise.all(ENDPOINTS.map(base => consultar(base, limpio, ctrl.signal)));
  clearTimeout(timer);

  const i = resultados.findIndex(r => r !== null);
  if (i < 0) return null;
  const p = resultados[i]!;
  const base = ENDPOINTS[i];

  const baseNombre = (p.product_name_es || p.product_name || '').trim();
  const marca = (p.brands || '').split(',')[0]?.trim() || '';
  const contenido = (p.quantity || '').trim();
  const partes = [baseNombre];
  if (marca && !baseNombre.toLowerCase().includes(marca.toLowerCase())) partes.push(marca);
  if (contenido && !baseNombre.toLowerCase().includes(contenido.toLowerCase())) partes.push(contenido);

  const nombre = partes.join(' ').slice(0, 80);
  const categoria = inferirCategoria(p.categories_tags, base);
  const imgUrl = p.image_front_small_url || p.image_front_url;
  const comprimir = opciones.comprimir ?? (b => comprimirImagen(b));
  const fotoDataUrl = imgUrl ? await descargarImagenDataUrl(imgUrl, comprimir) : null;

  return { nombre, categoria, fotoDataUrl };
}
