import sharp from 'sharp';

const [inputPath, outputPath] = process.argv.slice(2);

if (!inputPath || !outputPath) {
  console.error('Usage: node scripts/remove-chroma-key.mjs <input> <output>');
  process.exit(1);
}

const { data, info } = await sharp(inputPath, { failOn: 'error' })
  .ensureAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true });

for (let offset = 0; offset < data.length; offset += info.channels) {
  const red = data[offset];
  const green = data[offset + 1];
  const blue = data[offset + 2];
  const alpha = data[offset + 3];
  const greenDominance = green - Math.max(red, blue);

  if (green < 105 || greenDominance < 16) continue;

  const dominanceWeight = Math.min(1, Math.max(0, (greenDominance - 16) / 92));
  const brightnessWeight = Math.min(1, Math.max(0, (green - 105) / 118));
  const keyStrength = dominanceWeight * brightnessWeight;
  data[offset + 3] = Math.round(alpha * (1 - keyStrength));

  if (keyStrength > 0) {
    data[offset + 1] = Math.min(green, Math.round(Math.max(red, blue) + 8));
  }
}

await sharp(data, { raw: info })
  .png({ compressionLevel: 9, adaptiveFiltering: true })
  .toFile(outputPath);
