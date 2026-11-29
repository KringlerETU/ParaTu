(() => {
  'use strict';

  const $ = (selector) => document.querySelector(selector);
  const gate = $('#gate');
  const form = $('#gate-form');
  const passInput = $('#pass');
  const errorEl = $('#gate-error');
  const noteEl = $('#gate-note');
  const story = $('#story');
  const timeline = $('#timeline');
  const button = form.querySelector('button');
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  let key = null;
  let config = null;
  let nearObserver = null;
  const objectUrls = new Map();

  if (location.protocol === 'file:') {
    noteEl.hidden = false;
    noteEl.textContent = 'Ábrelo desde http://localhost (no con doble clic): el cifrado necesita un contexto seguro.';
    button.disabled = true;
  }

  function fromBase64(value) {
    return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
  }

  async function deriveKey(passphrase) {
    const material = await crypto.subtle.importKey(
      'raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey']
    );
    return crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: fromBase64(config.salt),
        iterations: config.iterations,
        hash: 'SHA-256'
      },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );
  }

  function decrypt(bytes, aad) {
    const iv = bytes.slice(0, 12);
    const ciphertext = bytes.slice(12);
    return crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: encoder.encode(aad) },
      key,
      ciphertext
    );
  }

  async function getBinary(path) {
    const response = await fetch(path, { cache: 'no-store' });
    if (!response.ok) throw new Error('No se pudo leer ' + path);
    return new Uint8Array(await response.arrayBuffer());
  }

  function render(documentData) {
    $('#story-title').textContent = documentData.title;
    $('#story-intro').textContent = documentData.intro;

    documentData.stages.forEach((stage, index) => {
      const section = document.createElement('section');
      section.className = 'stage reveal';

      const marker = document.createElement('div');
      marker.className = 'stage-marker';
      marker.textContent = String(index + 1).padStart(2, '0');

      const body = document.createElement('div');
      body.className = 'stage-body';

      const heading = document.createElement('h2');
      heading.className = 'stage-title';
      heading.textContent = stage.title;

      const caption = document.createElement('p');
      caption.className = 'stage-caption';
      caption.textContent = stage.caption;

      const items = document.createElement('div');
      items.className = 'items';

      stage.items.forEach((item) => {
        const figure = document.createElement('figure');
        figure.className = 'item reveal';

        const media = document.createElement(item.type === 'video' ? 'video' : 'img');
        media.className = 'media';
        media.dataset.id = item.id;
        media.dataset.type = item.type;
        if (item.type === 'video') {
          media.controls = true;
          media.playsInline = true;
          media.preload = 'none';
        } else {
          media.decoding = 'async';
          media.alt = 'Foto ' + String(Number(item.id) + 1).padStart(2, '0');
        }

        const label = document.createElement('figcaption');
        label.className = 'caption-num';
        label.textContent = item.type === 'video'
          ? 'Un momento en vídeo'
          : 'Foto ' + String(Number(item.id) + 1).padStart(2, '0');

        figure.append(media, label);
        items.append(figure);
      });

      body.append(heading, caption, items);
      section.append(marker, body);
      timeline.append(section);
    });

    startObservers();
  }

  async function loadMedia(element) {
    const id = element.dataset.id;
    if (objectUrls.has(id) || element.dataset.loading === '1') return;
    element.dataset.loading = '1';
    try {
      const plain = await decrypt(await getBinary('media/' + id + '.bin'), 'media/' + id + '.bin');
      const type = element.dataset.type === 'video' ? 'video/mp4' : 'image/webp';
      const url = URL.createObjectURL(new Blob([plain], { type }));
      objectUrls.set(id, url);
      element.src = url;
      element.classList.add('loaded');
    } catch (error) {
      element.classList.add('failed');
      if (element.tagName === 'IMG') element.alt = 'No se pudo abrir esta imagen';
    } finally {
      delete element.dataset.loading;
    }
  }

  function unloadMedia(element) {
    const id = element.dataset.id;
    const url = objectUrls.get(id);
    if (!url) return;
    URL.revokeObjectURL(url);
    objectUrls.delete(id);
    element.removeAttribute('src');
    element.classList.remove('loaded');
    if (element.tagName === 'VIDEO') element.load();
    if (nearObserver) nearObserver.observe(element);
  }

  function startObservers() {
    const medias = Array.from(document.querySelectorAll('.media'));

    nearObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          loadMedia(entry.target);
          nearObserver.unobserve(entry.target);
        }
      });
    }, { rootMargin: '400px 0px' });

    const farObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) unloadMedia(entry.target);
      });
    }, { rootMargin: '1200px 0px' });

    const revealObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          revealObserver.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -8% 0px' });

    medias.forEach((element) => {
      nearObserver.observe(element);
      farObserver.observe(element);
    });
    document.querySelectorAll('.reveal').forEach((element) => revealObserver.observe(element));
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorEl.textContent = '';
    const passphrase = passInput.value;
    if (!passphrase) {
      errorEl.textContent = 'Escribe la contraseña.';
      return;
    }

    button.disabled = true;
    button.textContent = 'Abriendo…';
    try {
      if (!config) {
        const response = await fetch('config.json', { cache: 'no-store' });
        if (!response.ok) throw new Error('config');
        config = await response.json();
      }
      key = await deriveKey(passphrase);
      const bytes = await getBinary('content.bin');
      const manifest = JSON.parse(decoder.decode(await decrypt(bytes, 'content.bin')));
      if (manifest.format !== 'diario-v1') throw new Error('formato');

      render(manifest);
      gate.hidden = true;
      story.hidden = false;
      window.scrollTo(0, 0);
    } catch (error) {
      key = null;
      errorEl.textContent = 'Contraseña incorrecta o archivos modificados.';
      passInput.value = '';
      passInput.focus();
    } finally {
      button.disabled = false;
      button.textContent = 'Abrir';
    }
  });

  window.addEventListener('pagehide', () => {
    objectUrls.forEach((url) => URL.revokeObjectURL(url));
    objectUrls.clear();
    key = null;
  });
})();
