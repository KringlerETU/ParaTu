# Para tu ♥

> **Un recuerdo** — un diario de un solo día, contado en cinco etapas y veintiséis instantes.

Es una página pequeña, sin redes sociales ni rastreadores. Se abre con una contraseña y se recorre como un diario: una línea vertical, tarjetas que se alternan, fotos que aparecen según vas bajando y una canción que acompaña el camino. Todo lo que se ve —textos, fotos, vídeo y música— viaja cifrado.

**Publicada en:** https://kringleretu.github.io/ParaTu/  
**Commit de publicación:** `44f6395`

---

## El viaje

El orden no viene por el nombre de los archivos, sino por la hora real guardada en los metadatos de cada foto (`2026-11-21`, de `09:11:18` a `17:17:24`). Así, la primera foto del paseo está al principio.

| Etapa | Momento | Piezas |
|---|---|---:|
| **Un comienzo sobre el agua** | 09:11 – 09:57 | 4 |
| **Las primeritas paradas** | 10:24 – 10:56 | 8 |
| **Una visita a La Granja** | 11:20 – 11:54 | 2 |
| **Entre puentes y cascadas** | 12:52 – 12:55 (incluye el vídeo) | 8 |
| **El final de un día perfecto** | 13:56 – 17:17 | 4 |

Los textos viven en `src/content.json`. Las `count` siempre suman 26; si cambias un título, el `alt` de las fotos se regenera solo.

---

## Cómo se siente

- Una **puerta de acceso** de un solo campo. Si la contraseña falla, el mensaje es siempre el mismo: no da pistas.
- La **línea temporal** se abre con las primeras imágenes; el resto se descifra al entrar en pantalla.
- Las fotos son **WebP** (máx. 1600 px, calidad 82), sin EXIF ni GPS.
- El **vídeo y la música** se cifran tal cual; no se convirtieron.
- El botón de sonido es un **SVG dibujado**, pequeño y fijo arriba a la derecha: alterna entre altavoz con ondas y altavoz tachado.
- Se ve bien en móvil, tableta y escritorio; la línea se mueve al lateral en pantallas estrechas.
- Cero peticiones externas: ni fuentes, ni iconos, ni analítica.

---

## Privacidad, en corto

Nada legible sale del repositorio:

- **PBKDF2-HMAC-SHA256** con 310.000 iteraciones deriva la clave.
- **AES-256-GCM** cifra cada archivo con su propio IV aleatorio de 12 bytes y un salt nuevo por build.
- El nombre del archivo se usa como *additional data*, así que no se puede cambiar de sitio sin romper el cifrado.
- Los **textos también van cifrados** (`texts.enc`); el `manifest.json` solo guarda orden, fecha, `alt`, salt e IV.
- Un **sentinela cifrado** valida la contraseña antes de pedir cualquier foto.
- La clave vive solo en memoria; el desbloqueo se guarda en `sessionStorage` y muere al cerrar la pestaña. Nada en `localStorage`.
- Las Blob URLs se liberan al salir de pantalla y al cerrar la página.
- El limitador de 5 intentos / 30 s es **de interfaz**, no una defensa de seguridad.

Riesgo honesto: quien descargue los `.enc` puede probar contraseñas offline. PBKDF2 encarece ese intento, pero no lo impide.

---

## Estructura

| Ruta | Qué es | Se publica |
|---|---|---|
| `src/` | HTML, CSS, JS y textos en claro | No |
| `tools/` | Build, cifrado y verificación (Node + `sharp`) | No |
| `sealed/` | Los `.enc` ya cifrados + `manifest.json` | Sí (como fuente del CI) |
| `dist/` | Salida generada: estáticos + `.enc` + `.nojekyll` | Sí (a `gh-pages`) |
| `photos-original/`, `audio/` | Originales locales | No |
| `env.local`, `env.example` | Contraseña / plantilla | No / sí la plantilla vacía |
| `.node/`, `.gitportable/`, `node_modules/` | Herramientas portátiles | No |
| `public/` | Versión anterior, conservada pero ignorada | No |

---

## Trabajar en local

Necesitas el Node portátil incluido en `.node/` y Python para el servidor estático.

```powershell
cd D:\web_page
npm run build          # genera sealed/ y dist/
npm run test:sec       # descifra y verifica todo
npm run dev            # http://localhost:5501
```

La contraseña **nunca está en el código**. Crea `env.local` (ignorado por Git) con una línea:

```text
SURPRISE_PASSWORD=<tu-contraseña>
```

O exporta la variable solo en la sesión de terminal:

```powershell
$env:SURPRISE_PASSWORD = '<tu-contraseña>'
npm run build
Remove-Item Env:\SURPRISE_PASSWORD
```

En CI no hace falta la contraseña: `prepare.mjs --from-sealed` reconstruye `dist/` copiando los `.enc` de `sealed/`. El workflow ejecuta además `verify_dist.mjs --structure`, que revisa la forma sin descifrar nada.

> Abrir `index.html` con doble clic no funciona: usa siempre `npm run dev`.

---

## Publicación

GitHub Actions publica **solo `dist/`** en la rama `gh-pages` con `.nojekyll`, mediante `peaceiris/actions-gh-pages`. En GitHub: **Settings → Pages → Deploy from a branch → `gh-pages` / `(root)`**.

Los originales, `env.local`, las claves y `node_modules/` están en `.gitignore`. No se hace commit, push ni deploy sin confirmación explícita.

---

## Frase final

> Después de tantas actividades, caminatas, risas y aventuras, tocaba regresar a casa.  
> Nos recibió un cielo precioso que parecía la despedida perfecta para un día inolvidable.  
> **Para tu, siempre. ♥**
