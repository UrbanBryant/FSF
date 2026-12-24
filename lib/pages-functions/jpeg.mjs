const SOF_MARKERS = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

export function inspectJpeg(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    throw new Error("Le fichier reçu n'est pas un JPEG valide.");
  }
  if (bytes[bytes.length - 2] !== 0xff || bytes[bytes.length - 1] !== 0xd9) {
    throw new Error("Le fichier JPEG est incomplet.");
  }

  let offset = 2;
  let dimensions = null;
  let hasMetadata = false;
  while (offset < bytes.length - 1) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    while (bytes[offset] === 0xff) offset += 1;
    const marker = bytes[offset++];
    if (marker === 0xd9 || marker === 0xda) break;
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
      dimensions = { width, height };
    }
    offset += segmentLength;
  }

  if (!dimensions || !dimensions.width || !dimensions.height) {
    throw new Error("Impossible de vérifier les dimensions de cette photo.");
  }
  if (hasMetadata) throw new Error("La photo contient encore des métadonnées intégrées. Réessayez après traitement.");
  if (dimensions.width > 1200 || dimensions.width * dimensions.height > 12_000_000) {
    throw new Error("Les dimensions de la photo dépassent les limites autorisées.");
  }
  return dimensions;
}
