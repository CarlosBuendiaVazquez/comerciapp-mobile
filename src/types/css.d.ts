// Permite usar variables CSS de Ionic (ej. '--background') dentro de `style={{}}`
// sin errores de TypeScript. Esto hacía fallar `npm run build` (tsc).
import 'react';

declare module 'react' {
  interface CSSProperties {
    [key: `--${string}`]: string | number | undefined;
  }
}
