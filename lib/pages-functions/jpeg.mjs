const SOF_MARKERS = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
const MAX_WIDTH = 1200;
const MAX_PIXELS = 12_000_000;
const MAX_OUTPUT_BYTES = 500_000;

function asBytes(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  throw new Error("Le fichier JPEG reçu est illisible.");
}

function toArrayBuffer(bytes) {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

/**
 * Capture les diagnostics du décodeur et sérialise son utilisation.
 * Les codecs Emscripten partagent un état WASM par isolate : cette file évite
 * qu'un avertissement d'une requête soit attribué à une autre.
 */
export function createStrictDecoder(decode) {
  let activeDiagnostics = null;
  let decodeQueue = Promise.resolve();

  const printErr = (...values) => {
    if (activeDiagnostics) {
      const message = values.map(value => String(value)).join(" ").trim();
      if (message) activeDiagnostics.push(message);
    }
  };

  const decodeStrict = async (...args) => {
    let release;
    const previous = decodeQueue;
    decodeQueue = new Promise(resolve => { release = resolve; });
    await previous;

    const diagnostics = [];
    activeDiagnostics = diagnostics;
    try {
      const image = await decode(...args);
      if (diagnostics.length) {
        throw new Error("Le décodeur a signalé une corruption ou une troncature du JPEG.");
      }
      return image;
    } finally {
      activeDiagnostics = null;
      release();
    }
  };

  return { decode: decodeStrict, printErr };
}

export function inspectJpeg(input, { allowMetadata = false } = {}) {
  const bytes = asBytes(input);
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    throw new Error("Le fichier reçu n'est pas un JPEG valide.");
  }
  if (bytes[bytes.length - 2] !== 0xff || bytes[bytes.length - 1] !== 0xd9) {
    throw new Error("Le fichier JPEG est incomplet.");
  }

  let offset = 2;
  let dimensions = null;
  let hasMetadata = false;
  let hasStartOfScan = false;

  while (offset < bytes.length - 1) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
    if (offset >= bytes.length) throw new Error("Marqueur JPEG incomplet.");

    const marker = bytes[offset++];
    if (marker === 0xd9) break;
    if (marker === 0xda) {
      if (offset + 2 > bytes.length) throw new Error("En-tête JPEG incomplet.");
      const scanLength = (bytes[offset] << 8) | bytes[offset + 1];
      if (scanLength < 6 || offset + scanLength > bytes.length) {
        throw new Error("Segment de données JPEG invalide.");
      }
      hasStartOfScan = true;
      break;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > bytes.length) throw new Error("En-tête JPEG incomplet.");

    const segmentLength = (bytes[offset] << 8) | bytes[offset + 1];
    if (segmentLength < 2 || offset + segmentLength > bytes.length) {
      throw new Error("Segment JPEG invalide.");
    }
    if ((marker >= 0xe1 && marker <= 0xef) || marker === 0xfe) {
      hasMetadata = true;
    }
    if (SOF_MARKERS.has(marker)) {
      if (segmentLength < 7) throw new Error("Dimensions JPEG invalides.");
      const height = (bytes[offset + 3] << 8) | bytes[offset + 4];
      const width = (bytes[offset + 5] << 8) | bytes[offset + 6];
      if (dimensions) throw new Error("Le JPEG contient plusieurs cadres non pris en charge.");
      dimensions = { width, height };
    }
    offset += segmentLength;
  }

  if (!dimensions || !dimensions.width || !dimensions.height || !hasStartOfScan) {
    throw new Error("Impossible de vérifier la structure complète de cette photo.");
  }
  if (!allowMetadata && hasMetadata) {
    throw new Error("La photo contient encore des métadonnées intégrées.");
  }
  if (dimensions.width > MAX_WIDTH || dimensions.width * dimensions.height > MAX_PIXELS) {
    throw new Error("Les dimensions de la photo dépassent les limites autorisées.");
  }
  return dimensions;
}

/**
 * Décodage intégral puis réencodage JPEG. Les fonctions codec sont injectées
 * afin que ce cœur puisse être testé dans Node sans importer les modules WASM
 * propres au bundler Cloudflare.
 */
export async function normalizeJpeg(input, codec) {
  const bytes = asBytes(input);
  inspectJpeg(bytes, { allowMetadata: true });
  if (!codec || typeof codec.decode !== "function" || typeof codec.encode !== "function") {
    throw new Error("Le service de traitement JPEG n'est pas disponible.");
  }

  let decoded;
  try {
    decoded = await codec.decode(toArrayBuffer(bytes), { preserveOrientation: true });
  } catch {
    throw new Error("Le fichier JPEG est endommagé ou ne peut pas être décodé. Choisissez une autre photo.");
  }

  const width = Number(decoded && decoded.width);
  const height = Number(decoded && decoded.height);
  const pixels = decoded && decoded.data;
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
      width < 1 || height < 1 || width > MAX_WIDTH || width * height > MAX_PIXELS ||
      !pixels || pixels.byteLength !== width * height * 4) {
    throw new Error("Les pixels ou les dimensions décodés de la photo sont invalides.");
  }

  const imageData = { data: pixels, width, height };
  for (const quality of [72, 64, 56, 48]) {
    let encoded;
    try {
      encoded = await codec.encode(imageData, { quality });
    } catch {
      throw new Error("Le réencodage sécurisé de la photo a échoué.");
    }
    const output = asBytes(encoded);
    if (output.byteLength < 1) throw new Error("Le réencodage JPEG a produit un fichier vide.");
    if (output.byteLength >= MAX_OUTPUT_BYTES) continue;

    const outputDimensions = inspectJpeg(output);
    if (outputDimensions.width !== width || outputDimensions.height !== height) {
      throw new Error("Les dimensions du JPEG réencodé ne correspondent pas aux pixels validés.");
    }
    return {
      bytes: new Uint8Array(output),
      width: outputDimensions.width,
      height: outputDimensions.height,
      fileSizeBytes: output.byteLength
    };
  }

  throw new Error("La photo reste trop volumineuse après réencodage sécurisé. Choisissez une autre image.");
}
