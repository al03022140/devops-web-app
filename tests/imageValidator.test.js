import { describe, test, expect } from '@jest/globals';
import { validateImage } from '../src/middlewares/imageValidator.js';

// PNG transparente 1x1 en base64
const TINY_PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGNgYAAAAAMAAWgmWQ0AAAAASUVORK5CYII=';

describe('imageValidator', () => {
  test('acepta una imagen válida muy pequeña', () => {
    const result = validateImage({
      nombre_archivo: 'tiny.png',
      tipo_mime: 'image/png',
      datos_base64: `data:image/png;base64,${TINY_PNG_BASE64}`
    });

    expect(result.valid).toBe(true);
    expect(result.size).toBeGreaterThan(0);
  });
});
