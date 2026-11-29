import type { CategoriaProducto } from '../models/producto';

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

function inferirCategoria(tags: unknown, baseUrl: string): CategoriaProducto {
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

async function descargarImagenDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>(resolve => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function buscarProductoPorCodigo(codigo: string): Promise<InfoCatalogo | null> {
  const limpio = codigo.trim();
  if (!limpio) return null;

  for (const base of ENDPOINTS) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 4500);
      const res = await fetch(
        `${base}/${encodeURIComponent(limpio)}.json?fields=product_name,product_name_es,brands,quantity,categories_tags,image_front_small_url,image_front_url`,
        { signal: ctrl.signal }
      );
      clearTimeout(timer);

      if (!res.ok) continue;
      const data = await res.json();
      if (data.status !== 1 || !data.product) continue;

      const p = data.product;
      const baseNombre: string = (p.product_name_es || p.product_name || '').trim();
      if (!baseNombre) continue;

      const marca: string = (p.brands || '').split(',')[0]?.trim() || '';
      const contenido: string = (p.quantity || '').trim();

      const partes = [baseNombre];
      if (marca && !baseNombre.toLowerCase().includes(marca.toLowerCase())) partes.push(marca);
      if (contenido && !baseNombre.toLowerCase().includes(contenido.toLowerCase())) partes.push(contenido);

      const nombre = partes.join(' ').slice(0, 80);
      const categoria = inferirCategoria(p.categories_tags, base);
      const imgUrl: string | undefined = p.image_front_small_url || p.image_front_url;
      const fotoDataUrl = imgUrl ? await descargarImagenDataUrl(imgUrl) : null;

      return { nombre, categoria, fotoDataUrl };
    } catch {
      // Siguiente catálogo
    }
  }

  return null;
}