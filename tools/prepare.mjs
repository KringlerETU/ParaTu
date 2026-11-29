import { copyFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { ITERATIONS, ROOT, SENTINEL_TEXT, loadPassword, seal } from './crypto.mjs';

const SOURCE = path.join(ROOT, 'photos-original');
const AUDIO = path.join(ROOT, 'audio', 'musica.mp3');
const DEST = path.join(ROOT, 'dist');
const SEALED = path.join(ROOT, 'sealed');
const FROM_SEALED = process.argv.includes('--from-sealed');
const MEDIA_EXTENSIONS = /\.(jpe?g|png|webp|mp4)$/i;

/** Modo CI: reconstruye dist/ desde los .enc ya cifrados, sin originales ni contraseña. */
async function reconstruirDesdeSellado() {
  const manifest = JSON.parse(await readFile(path.join(SEALED, 'manifest.json'), 'utf8'));
  const cifrados = [
    ...manifest.files.map((f) => f.file),
    manifest.texts.file,
    manifest.audio.file,
    manifest.sentinel.file
  ];

  for (const archivo of cifrados) {
    await copyFile(path.join(SEALED, archivo), path.join(DEST, archivo));
  }
  await writeFile(path.join(DEST, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  await writeFile(path.join(DEST, '.nojekyll'), '');
  for (const nombre of ['index.html', 'styles.css', 'app.js', 'favicon.ico']) {
    await copyFile(path.join(ROOT, nombre), path.join(DEST, nombre));
  }

  console.log(`OK: dist/ reconstruido desde sealed/ (${manifest.files.length} elementos, ${cifrados.length} archivos cifrados).`);
}

function fechaDe(nombre) {
  const m = nombre.match(/(\d{4})(\d{2})(\d{2})[_-](\d{2})(\d{2})(\d{2})/);
  if (!m) return '';
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`;
}

/** Lee el DateTime guardado en el EXIF del JPG. Devuelve '' si no hay o no se puede leer. */
async function fechaExif(ruta) {
  try {
    const { exif } = await sharp(ruta).metadata();
    const m = exif?.toString('latin1').match(/(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`;
  } catch {
    // Si falla la lectura, se usa la hora del nombre de archivo.
  }
  return '';
}

async function main() {
  const password = FROM_SEALED ? null : loadPassword();

  await rm(DEST, { recursive: true, force: true });
  await mkdir(path.join(DEST, 'media'), { recursive: true });

  if (FROM_SEALED) {
    await reconstruirDesdeSellado();
    return;
  }

  const nombres = (await readdir(SOURCE)).filter((n) => MEDIA_EXTENSIONS.test(n));
  if (!nombres.length) throw new Error('No hay imágenes ni vídeos en photos-original/.');

  // La hora manda, no el orden alfabético de los nombres: así PANO_091118
  // (la primera foto del día) no acaba al final por ir después de IMG_.
  const piezas = await Promise.all(
    nombres.map(async (nombre) => {
      const esVideo = /\.mp4$/i.test(nombre);
      const fecha = esVideo
        ? fechaDe(nombre)
        : (await fechaExif(path.join(SOURCE, nombre))) || fechaDe(nombre);
      return { nombre, esVideo, fecha };
    })
  );
  piezas.sort((a, b) => (a.fecha || '9999').localeCompare(b.fecha || '9999') || a.nombre.localeCompare(b.nombre));

  const contenido = JSON.parse(await readFile(path.join(ROOT, 'src', 'content.json'), 'utf8'));
  const manifest = {
    version: 1,
    iterations: ITERATIONS,
    files: [],
    texts: null,
    audio: null,
    sentinel: null
  };
  const textos = { title: contenido.title, intro: contenido.intro, stages: [] };

  let cursor = 0;
  let total = 0;

  for (const etapa of contenido.stages) {
    const items = [];

    for (let i = 0; i < etapa.count && cursor < piezas.length; i += 1, cursor += 1) {
      const { nombre, esVideo, fecha } = piezas[cursor];
      const id = String(cursor).padStart(2, '0');
      const ruta = path.join(SOURCE, nombre);
      const archivo = `media/${id}.enc`;

      // rotate() aplica y descarta la orientación EXIF; toBuffer() no conserva metadatos.
      const bytes = esVideo
        ? await readFile(ruta)
        : await sharp(ruta)
            .rotate()
            .resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
            .webp({ quality: 82 })
            .toBuffer();

      const sellado = seal(bytes, password, archivo);
      await writeFile(path.join(DEST, archivo), sellado.blob);
      total += sellado.blob.length;

      manifest.files.push({
        id,
        orden: cursor + 1,
        fecha,
        type: esVideo ? 'video' : 'image',
        mime: esVideo ? 'video/mp4' : 'image/webp',
        file: archivo,
        salt: sellado.salt,
        iv: sellado.iv
      });
      items.push({
        id,
        orden: cursor + 1,
        fecha,
        type: esVideo ? 'video' : 'image',
        alt: esVideo
          ? `Vídeo del paseo del ${fecha.slice(0, 10) || 'día'}`
          : `Foto ${cursor + 1} del paseo, ${etapa.title.toLowerCase()}${fecha ? `, ${fecha.slice(0, 10)}` : ''}`
      });
    }

    textos.stages.push({ title: etapa.title, caption: etapa.caption, items });
  }

  if (cursor !== piezas.length) {
    console.warn(`Aviso: ${piezas.length - cursor} archivo(s) no cupieron en las etapas de content.json.`);
  }

  const textosSellados = seal(Buffer.from(JSON.stringify(textos), 'utf8'), password, 'texts.enc');
  await writeFile(path.join(DEST, 'texts.enc'), textosSellados.blob);
  manifest.texts = { file: 'texts.enc', salt: textosSellados.salt, iv: textosSellados.iv };

  // La canción viaja cifrada como otro .enc. No se publica el MP3 en claro ni se
  // incrusta ningún reproductor de vídeo: el cliente solo crea un Blob de audio.
  const audioBytes = await readFile(AUDIO);
  const audioSellado = seal(audioBytes, password, 'media/audio.enc');
  await writeFile(path.join(DEST, 'media/audio.enc'), audioSellado.blob);
  total += audioSellado.blob.length;
  manifest.audio = {
    file: 'media/audio.enc',
    mime: 'audio/mpeg',
    salt: audioSellado.salt,
    iv: audioSellado.iv
  };

  // Sentinela: un texto fijo cifrado. No se guarda ningún hash de la contraseña.
  const centinela = seal(Buffer.from(SENTINEL_TEXT, 'utf8'), password, 'sentinel.enc');
  await writeFile(path.join(DEST, 'sentinel.enc'), centinela.blob);
  manifest.sentinel = { file: 'sentinel.enc', salt: centinela.salt, iv: centinela.iv };

  await writeFile(path.join(DEST, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  await writeFile(path.join(DEST, '.nojekyll'), '');
  for (const nombre of ['index.html', 'styles.css', 'app.js', 'favicon.ico']) {
    await copyFile(path.join(ROOT, nombre), path.join(DEST, nombre));
  }

  // Copia de seguridad cifrada para el build en CI: los originales nunca se suben.
  await rm(SEALED, { recursive: true, force: true });
  await mkdir(path.join(SEALED, 'media'), { recursive: true });
  const cifrados = [
    ...manifest.files.map((f) => f.file),
    manifest.texts.file,
    manifest.audio.file,
    manifest.sentinel.file
  ];
  for (const archivo of cifrados) {
    await copyFile(path.join(DEST, archivo), path.join(SEALED, archivo));
  }
  await copyFile(path.join(DEST, 'manifest.json'), path.join(SEALED, 'manifest.json'));

  const mb = (total / 1024 / 1024).toFixed(1);
  console.log(`OK: ${manifest.files.length} elementos cifrados en ${textos.stages.length} etapas (${mb} MB).`);
  console.log('Salida: dist/ (index.html, styles.css, app.js, favicon.ico, manifest.json, texts.enc, sentinel.enc, media/*.enc, media/audio.enc) y sealed/ (solo .enc + manifest.json).');
}

main().catch((error) => {
  console.error(`ERROR: ${error.message}`);
  process.exitCode = 1;
});
