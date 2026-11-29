import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { ROOT, SENTINEL_TEXT, loadPassword, unseal } from './crypto.mjs';

const DEST = path.join(ROOT, 'dist');
const PERMITIDOS = new Set(['manifest.json', 'index.html', 'styles.css', 'app.js', 'favicon.ico', '.nojekyll']);
const SOLO_ESTRUCTURA = process.argv.includes('--structure');

async function listar(carpeta) {
  const salida = [];
  for (const entrada of await readdir(carpeta, { withFileTypes: true })) {
    const ruta = path.join(carpeta, entrada.name);
    if (entrada.isDirectory()) salida.push(...(await listar(ruta)));
    else salida.push(ruta);
  }
  return salida;
}

function verificarEstructura(archivos, manifest) {
  const visibles = archivos.filter((f) => path.extname(f) !== '.enc' && !PERMITIDOS.has(path.basename(f)));
  if (visibles.length) throw new Error(`Archivos no cifrados en dist/: ${visibles.map((f) => path.basename(f)).join(', ')}`);

  const fechas = manifest.files.map((f) => f.fecha);
  const cronologico = [...fechas].sort();
  if (fechas.some((fecha, i) => fecha !== cronologico[i])) {
    throw new Error('El manifest no está ordenado por fecha.');
  }
  console.log(`OK: orden cronológico verificado (${fechas[0]} → ${fechas.at(-1)}).`);

  const rutas = [
    ...manifest.files.map((f) => f.file),
    manifest.texts.file,
    manifest.audio.file,
    manifest.sentinel.file
  ];
  const faltan = rutas.filter((ruta) => !archivos.includes(path.join(DEST, ruta)));
  if (faltan.length) throw new Error(`Faltan archivos cifrados en dist/: ${faltan.join(', ')}`);

  console.log(`OK: estructura verificada (${manifest.files.length} elementos, ${rutas.length} archivos cifrados presentes).`);
  console.log(`OK: ${archivos.length} archivos en dist/; solo .enc + manifest.json + index.html + styles.css + app.js + favicon.ico + .nojekyll.`);
}

async function main() {
  const archivos = await listar(DEST);
  const manifest = JSON.parse(await readFile(path.join(DEST, 'manifest.json'), 'utf8'));

  verificarEstructura(archivos, manifest);
  if (SOLO_ESTRUCTURA) return;

  const password = loadPassword();

  const centinela = unseal(
    await readFile(path.join(DEST, manifest.sentinel.file)),
    manifest.sentinel.salt,
    manifest.sentinel.iv,
    manifest.sentinel.file,
    password
  );
  if (centinela.toString('utf8') !== SENTINEL_TEXT) throw new Error('El sentinela no validó la contraseña.');

  const textos = JSON.parse(
    unseal(
      await readFile(path.join(DEST, manifest.texts.file)),
      manifest.texts.salt,
      manifest.texts.iv,
      manifest.texts.file,
      password
    ).toString('utf8')
  );

  for (const entrada of manifest.files) {
    const claro = unseal(
      await readFile(path.join(DEST, entrada.file)),
      entrada.salt,
      entrada.iv,
      entrada.file,
      password
    );
    if (entrada.mime === 'image/webp') {
      if (claro.toString('ascii', 0, 4) !== 'RIFF' || claro.toString('ascii', 8, 12) !== 'WEBP') {
        throw new Error(`${entrada.file} no es WebP válido.`);
      }
      let offset = 12;
      while (offset + 8 <= claro.length) {
        const tipo = claro.toString('ascii', offset, offset + 4);
        if (tipo === 'EXIF' || tipo === 'XMP ') throw new Error(`${entrada.file} conserva metadatos ${tipo}.`);
        const tamano = claro.readUInt32LE(offset + 4);
        offset += 8 + tamano + (tamano % 2);
      }
    }
  }

  const audio = manifest.audio;
  if (!audio) throw new Error('El manifest no incluye la canción cifrada.');
  const audioClaro = unseal(
    await readFile(path.join(DEST, audio.file)),
    audio.salt,
    audio.iv,
    audio.file,
    password
  );
  const esMp3 = audioClaro.toString('ascii', 0, 3) === 'ID3' ||
    (audioClaro[0] === 0xff && (audioClaro[1] & 0xe0) === 0xe0);
  if (!esMp3) throw new Error(`${audio.file} no es audio MP3 válido.`);
  console.log(`OK: canción cifrada y descifrada (${(audioClaro.length / 1048576).toFixed(1)} MB, audio/mpeg).`);

  console.log(`OK: ${manifest.files.length} elementos descifrados, ${textos.stages.length} etapas, sentinela válido.`);
}

main().catch((error) => {
  console.error(`FALLO: ${error.message}`);
  process.exitCode = 1;
});
