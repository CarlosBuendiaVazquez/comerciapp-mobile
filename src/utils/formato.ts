const rtf = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });

/** "justo ahora", "hace 5 minutos", "ayer"… a partir de un timestamp ISO. */
export const tiempoRelativo = (iso: string, ahora: Date = new Date()): string => {
  const seg = Math.round((new Date(iso).getTime() - ahora.getTime()) / 1000);
  const abs = Math.abs(seg);
  if (abs < 45) return 'justo ahora';
  if (abs < 3600) return rtf.format(Math.round(seg / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(seg / 3600), 'hour');
  return rtf.format(Math.round(seg / 86400), 'day');
};

export const moneda = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });

/** Convierte lo que escribe el usuario ("18.50", "18,5", "$20") en número, o null si está vacío. */
export const leerPrecio = (texto: string): number | null => {
  const limpio = texto.replace(/[$\s]/g, '').replace(',', '.');
  if (limpio === '') return null;
  const n = Number(limpio);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
};
