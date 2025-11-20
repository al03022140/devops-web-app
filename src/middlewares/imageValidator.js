/**
 * Middleware y funciones para validación de imágenes
 */

// Tipos MIME permitidos para imágenes
const ALLOWED_IMAGE_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/svg+xml'
];

// Tamaño máximo por imagen: 5MB
const MAX_IMAGE_SIZE = 5 * 1024 * 1024; // 5MB en bytes

// Tamaño mínimo aceptado por imagen, configurable vía env
const DEFAULT_MIN_IMAGE_SIZE = 32; // bytes
const MIN_IMAGE_SIZE = Math.max(
  0,
  Number.parseInt(process.env.MIN_IMAGE_SIZE_BYTES ?? DEFAULT_MIN_IMAGE_SIZE, 10) || DEFAULT_MIN_IMAGE_SIZE
);

// Tamaño máximo total de todas las imágenes en una petición: 10MB
const MAX_TOTAL_SIZE = 10 * 1024 * 1024; // 10MB en bytes

/**
 * Valida si un tipo MIME es permitido
 */
export function isAllowedImageType(mimeType) {
  return ALLOWED_IMAGE_TYPES.includes(String(mimeType).toLowerCase());
}

/**
 * Extrae el buffer de una cadena base64 (con o sin prefijo data:)
 */
export function extractBase64Buffer(base64String) {
  const base64Data = String(base64String).includes(',') 
    ? String(base64String).split(',')[1] 
    : String(base64String);
  
  return Buffer.from(base64Data, 'base64');
}

/**
 * Valida el tamaño de un buffer de imagen
 */
export function validateImageSize(buffer) {
  const size = buffer.length;
  
  if (size > MAX_IMAGE_SIZE) {
    return {
      valid: false,
      error: `La imagen excede el tamaño máximo permitido de ${MAX_IMAGE_SIZE / 1024 / 1024}MB`
    };
  }
  
  if (size < MIN_IMAGE_SIZE) {
    return {
      valid: false,
      error: `La imagen es demasiado pequeña (mínimo ${MIN_IMAGE_SIZE} bytes)`
    };
  }
  
  return { valid: true };
}

/**
 * Valida la firma/magic bytes de una imagen para verificar su tipo real
 * Esto previene que alguien suba un archivo malicioso con extensión .jpg
 */
export function validateImageSignature(buffer, declaredMimeType) {
  if (buffer.length < 12) {
    return { valid: false, error: 'Archivo demasiado pequeño' };
  }

  const signatures = {
    'image/jpeg': [[0xFF, 0xD8, 0xFF]],
    'image/jpg': [[0xFF, 0xD8, 0xFF]],
    'image/png': [[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]],
    'image/gif': [[0x47, 0x49, 0x46, 0x38, 0x37, 0x61], [0x47, 0x49, 0x46, 0x38, 0x39, 0x61]],
    'image/webp': [[0x52, 0x49, 0x46, 0x46]], // También necesita WEBP en bytes 8-11
    'image/svg+xml': [[0x3C, 0x3F, 0x78, 0x6D, 0x6C], [0x3C, 0x73, 0x76, 0x67]] // <?xml o <svg
  };

  const possibleSignatures = signatures[declaredMimeType];
  if (!possibleSignatures) {
    // Si no tenemos firma para validar, al menos verificamos que sea un tipo permitido
    return { valid: isAllowedImageType(declaredMimeType) };
  }

  // Verificar si los primeros bytes coinciden con alguna firma válida
  const matches = possibleSignatures.some(signature => {
    return signature.every((byte, index) => buffer[index] === byte);
  });

  if (!matches) {
    return {
      valid: false,
      error: `El archivo no corresponde al tipo declarado (${declaredMimeType})`
    };
  }

  return { valid: true };
}

/**
 * Valida una imagen completa (tipo, tamaño, firma)
 */
export function validateImage(imageData) {
  const { nombre_archivo, tipo_mime, datos_base64 } = imageData;

  // Validar campos requeridos
  if (!nombre_archivo || !tipo_mime || !datos_base64) {
    return {
      valid: false,
      error: 'Campos requeridos: nombre_archivo, tipo_mime, datos_base64'
    };
  }

  // Validar tipo MIME
  if (!isAllowedImageType(tipo_mime)) {
    return {
      valid: false,
      error: `Tipo de imagen no permitido. Tipos válidos: ${ALLOWED_IMAGE_TYPES.join(', ')}`
    };
  }

  // Extraer buffer
  let buffer;
  try {
    buffer = extractBase64Buffer(datos_base64);
  } catch (error) {
    return {
      valid: false,
      error: 'Formato base64 inválido'
    };
  }

  // Validar tamaño
  const sizeValidation = validateImageSize(buffer);
  if (!sizeValidation.valid) {
    return sizeValidation;
  }

  // Validar firma/magic bytes
  const signatureValidation = validateImageSignature(buffer, tipo_mime);
  if (!signatureValidation.valid) {
    return signatureValidation;
  }

  return {
    valid: true,
    buffer,
    size: buffer.length,
    mimeType: tipo_mime,
    filename: nombre_archivo
  };
}

/**
 * Valida un array de imágenes
 */
export function validateImages(images) {
  if (!Array.isArray(images) || images.length === 0) {
    return {
      valid: false,
      error: 'Se requiere al menos una imagen'
    };
  }

  const results = [];
  let totalSize = 0;

  for (let i = 0; i < images.length; i++) {
    const validation = validateImage(images[i]);
    
    if (!validation.valid) {
      return {
        valid: false,
        error: `Imagen ${i + 1} (${images[i].nombre_archivo || 'sin nombre'}): ${validation.error}`
      };
    }

    totalSize += validation.size;
    results.push(validation);
  }

  // Validar tamaño total
  if (totalSize > MAX_TOTAL_SIZE) {
    return {
      valid: false,
      error: `El tamaño total de las imágenes excede el máximo permitido de ${MAX_TOTAL_SIZE / 1024 / 1024}MB`
    };
  }

  return {
    valid: true,
    validatedImages: results,
    totalSize
  };
}

/**
 * Middleware Express para validar imágenes en el body
 */
export function imageValidationMiddleware(req, res, next) {
  const { imagenes } = req.body;
  
  if (!imagenes) {
    return res.status(400).json({ error: 'Se requiere el campo imagenes' });
  }

  const validation = validateImages(imagenes);
  
  if (!validation.valid) {
    return res.status(400).json({ error: validation.error });
  }

  // Adjuntar resultados validados al request para uso posterior
  req.validatedImages = validation.validatedImages;
  req.totalImageSize = validation.totalSize;

  next();
}
