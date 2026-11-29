/**
 * Cliente del diario cifrado (nivel B).
 * - Una sola puerta: deriva la clave con PBKDF2-SHA256 y valida un sentinela cifrado.
 * - Las fotos se descifran solo al entrar en viewport; los Blob URLs se liberan al salir.
 * - Estado únicamente en sessionStorage: al cerrar la pestaña se re-bloquea.
 */
(() => {
  'use strict';

  const SENTINEL_TEXT = 'ABIERTO';
  const gate = document.getElementById('gate');
  const form = document.getElementById('gate-form');
  const input = document.getElementById('pass');
  const errorBox = document.getElementById('gate-error');
  const hint = document.getElementById('gate-hint');
  const timeline = document.getElementById('timeline');
  const musicButton = document.getElementById('audio-toggle');
  const audio = document.getElementById('musica');
  const submitButton = form.querySelector('button[type="submit"]');
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();

  const state = {
    manifest: null,
    password: '',
    keys: new Map(),
    cipherCache: new Map(),
    urls: new Map(),
    audioUrl: null,
    wanted: new Set(),
    attempts: 0,
    blockedUntil: 0,
    observer: null
  };

  function showError(texto) {
    errorBox.textContent = texto;
    errorBox.hidden = false;
  }

  function clearError() {
    errorBox.hidden = true;
    errorBox.textContent = '';
  }

  function fromBase64(valor) {
    const texto = atob(valor);
    const bytes = new Uint8Array(texto.length);
    for (let i = 0; i < texto.length; i += 1) bytes[i] = texto.charCodeAt(i);
    return bytes;
  }

  async function derivarClave(entrada) {
    const cacheKey = `${entrada.salt}|${entrada.iv}`;
    if (state.keys.has(cacheKey)) return state.keys.get(cacheKey);

    const material = await crypto.subtle.importKey('raw', encoder.encode(state.password), 'PBKDF2', false, ['deriveKey']);
    const clave = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: fromBase64(entrada.salt), iterations: state.manifest.iterations, hash: 'SHA-256' },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );
    state.keys.set(cacheKey, clave);
    return clave;
  }

  async function descifrar(entrada, buffer) {
    const clave = await derivarClave(entrada);
    // El blob viene como ciphertext || tag(16), el formato que Web Crypto espera.
    return crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: fromBase64(entrada.iv),
        additionalData: encoder.encode(entrada.file),
        tagLength: 128
      },
      clave,
      buffer
    );
  }

  async function leer(entrada) {
    const respuesta = await fetch(entrada.file, { cache: 'no-store' });
    if (!respuesta.ok) throw new Error('fetch');
    return respuesta.arrayBuffer();
  }

  // Antes de cualquier petición de imagen: solo se descarga el sentinela.
  async function validarSentinela() {
    const centinela = state.manifest.sentinel;
    const texto = decoder.decode(await descifrar(centinela, await leer(centinela)));
    return texto === SENTINEL_TEXT;
  }

  function render(stages) {
    timeline.replaceChildren();
    state.observer = new IntersectionObserver(
      (entradas) => {
        for (const entrada of entradas) {
          if (entrada.isIntersecting) {
            state.wanted.add(entrada.target.dataset.id);
            activar(entrada.target);
          } else {
            state.wanted.delete(entrada.target.dataset.id);
            liberar(entrada.target);
          }
        }
      },
      { rootMargin: '220px 0px', threshold: 0.01 }
    );

    stages.forEach((etapa, indice) => {
      const articulo = document.createElement('article');
      articulo.className = `stage stage--${indice % 2 === 0 ? 'left' : 'right'}`;

      const marca = document.createElement('div');
      marca.className = 'stage-marker';
      marca.setAttribute('aria-hidden', 'true');
      marca.textContent = String(indice + 1).padStart(2, '0');

      const tarjeta = document.createElement('div');
      tarjeta.className = 'tarjeta';

      const rejilla = document.createElement('div');
      rejilla.className = 'tarjeta-imagen';

      const titulo = document.createElement('h3');
      titulo.textContent = etapa.title;

      const caption = document.createElement('p');
      caption.textContent = etapa.caption;

      for (const pieza of etapa.items) {
        const elemento = document.createElement(pieza.type === 'video' ? 'video' : 'img');
        elemento.className = 'media';
        elemento.dataset.id = pieza.id;
        if (pieza.type === 'video') {
          elemento.controls = true;
          elemento.preload = 'none';
          elemento.setAttribute('aria-label', pieza.alt || 'Vídeo del paseo');
        } else {
          elemento.alt = pieza.alt || '';
        }
        rejilla.appendChild(elemento);
        state.observer.observe(elemento);
      }

      tarjeta.append(rejilla, titulo, caption);
      articulo.append(marca, tarjeta);
      timeline.appendChild(articulo);
    });
  }

  async function activar(elemento) {
    const id = elemento.dataset.id;
    if (state.urls.has(id)) return;
    const entrada = state.manifest.files.find((f) => f.id === id);
    if (!entrada) return;

    try {
      let cifrado = state.cipherCache.get(id);
      if (!cifrado) {
        cifrado = await leer(entrada);
        state.cipherCache.set(id, cifrado);
      }
      const claro = await descifrar(entrada, cifrado);
      if (!state.wanted.has(id)) return;

      const url = URL.createObjectURL(new Blob([claro], { type: entrada.mime }));
      state.urls.set(id, url);
      elemento.src = url;
      if (elemento.tagName === 'VIDEO') elemento.load();
    } catch (_) {
      elemento.classList.add('media--error');
    }
  }

  function liberar(elemento) {
    const id = elemento.dataset.id;
    const url = state.urls.get(id);
    if (url) {
      URL.revokeObjectURL(url);
      state.urls.delete(id);
    }
    if (elemento.tagName === 'VIDEO') {
      elemento.pause();
      elemento.removeAttribute('src');
      elemento.load();
    } else {
      elemento.removeAttribute('src');
    }
  }

  function actualizarBotonMusica() {
    const apagada = audio.muted || audio.paused;
    musicButton.classList.toggle('is-muted', apagada);
    const etiqueta = apagada ? 'Activar música' : 'Silenciar música';
    musicButton.setAttribute('aria-label', etiqueta);
    musicButton.title = etiqueta;
  }

  async function prepararMusica() {
    const entrada = state.manifest.audio;
    if (!entrada || !audio || !musicButton) return;
    let lista = false;
    try {
      const claro = await descifrar(entrada, await leer(entrada));
      state.audioUrl = URL.createObjectURL(new Blob([claro], { type: entrada.mime || 'audio/mpeg' }));
      audio.src = state.audioUrl;
      audio.loop = true;
      audio.muted = false;
      audio.volume = 0.75;
      musicButton.hidden = false;
      lista = true;
      actualizarBotonMusica();
      // El clic en "Abrir" da la activación del usuario que el autoplay exige.
      await audio.play();
    } catch (_) {
      // Si el navegador bloquea el autoplay, el botón sirve para activarla.
      if (!lista) musicButton.hidden = true;
    } finally {
      if (lista) actualizarBotonMusica();
    }
  }

  async function abrirDiario() {
    sessionStorage.setItem('surprise:unlocked', '1');
    gate.hidden = true;
    clearError();

    try {
      const textosEntrada = state.manifest.texts;
      const claro = await descifrar(textosEntrada, await leer(textosEntrada));
      const datos = JSON.parse(decoder.decode(claro));
      document.title = datos.title;
      const titulo = document.querySelector('.cabecera h1');
      if (titulo) titulo.textContent = datos.title;
      const intro = document.querySelector('.intro');
      if (intro) intro.textContent = datos.intro;
      render(datos.stages);
      await prepararMusica();
    } catch (_) {
      gate.hidden = false;
      showError('No se pudo cargar el contenido. Inténtalo de nuevo.');
    }
  }

  function guardarIntentos() {
    sessionStorage.setItem('surprise:attempts', String(state.attempts));
    sessionStorage.setItem('surprise:blockedUntil', String(state.blockedUntil));
  }

  async function alEnviar(evento) {
    evento.preventDefault();
    clearError();

    // Throttle de UI: solo fricción para errores humanos. NO es seguridad: recargar
    // reinicia el contador y un atacante no depende de esta interfaz.
    if (Date.now() < state.blockedUntil) {
      showError('Demasiados intentos. Espera un momento.');
      return;
    }

    const password = input.value;
    input.value = '';
    if (!password) return;

    submitButton.disabled = true;
    state.password = password;
    // Cada envío puede traer una contraseña distinta: la caché de claves es válida solo
    // para la contraseña actual. Sin esto, un intento fallido envenenaría el siguiente.
    state.keys.clear();

    try {
      if (!(await validarSentinela())) throw new Error('sentinela');
      state.attempts = 0;
      state.blockedUntil = 0;
      guardarIntentos();
      await abrirDiario();
    } catch (_) {
      state.password = '';
      state.attempts += 1;
      if (state.attempts >= 5) state.blockedUntil = Date.now() + 30000;
      guardarIntentos();
      // Mensaje genérico a propósito: no distingue contraseña incorrecta de error de red.
      showError('No se pudo abrir. Inténtalo de nuevo.');
    } finally {
      submitButton.disabled = false;
    }
  }

  async function iniciar() {
    try {
      const respuesta = await fetch('manifest.json', { cache: 'no-store' });
      if (!respuesta.ok) throw new Error('manifest');
      state.manifest = await respuesta.json();
    } catch (_) {
      showError('No se pudo preparar la página. Inténtalo más tarde.');
      return;
    }

    const intentos = Number(sessionStorage.getItem('surprise:attempts'));
    state.attempts = Number.isFinite(intentos) ? intentos : 0;
    state.blockedUntil = Number(sessionStorage.getItem('surprise:blockedUntil')) || 0;

    if (sessionStorage.getItem('surprise:unlocked') === '1') {
      hint.textContent = 'Escribe la contraseña para continuar.';
    }

    form.addEventListener('submit', alEnviar);

    if (musicButton && audio) {
      musicButton.addEventListener('click', () => {
        audio.muted = !audio.muted;
        if (!audio.muted && audio.paused) audio.play().catch(() => {});
        actualizarBotonMusica();
      });
      window.addEventListener('pagehide', () => {
        if (state.audioUrl) URL.revokeObjectURL(state.audioUrl);
      });
    }
  }

  iniciar();
})();
