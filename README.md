# Un recuerdo

Página sorpresa con línea temporal vertical, estilo diario de viaje y **cifrado real en el cliente** (nivel B).

## Contenido

- `Photos-1-001.zip`: ZIP original (25 JPG + 1 MP4). No se publica.
- `photos-original/`: archivos extraídos. No se publican.
- `src/`: fuente legible (textos sin cifrar). No se publica.
- `tools/`: build y verificación en Python 3.12 (`cryptography`, `Pillow`). No se publica.
- `public/`: **únicamente** lo que se sube a GitHub Pages.

## Requisitos

```powershell
py -m pip install cryptography Pillow
```

## Textos

Edita `src\content.json`. Los textos actuales están marcados como **PROVISIONALES**.
El campo `count` reparte las 26 piezas en orden cronológico y debe sumar 26.

## Build

La contraseña **no se guarda en ningún archivo**. Se pide por prompt oculto, o se pasa como variable de entorno durante la ejecución:

```powershell
cd D:\web_page
py tools\build.py
```

Si prefieres pasarla sin que se muestre:

```powershell
$env:BUILD_PASSPHRASE = 'escribe-aqui-la-contraseña'
py tools\build.py
py tools\verify.py
Remove-Item Env:BUILD_PASSPHRASE
```

Usa una contraseña larga (mínimo 12 caracteres; mejor 4 palabras). **Compártela con la persona invitada por otro medio** (por ejemplo, escrita en una nota).

## Ver en local

No funciona abriendo el HTML con doble clic (`file://`). Usa un servidor estático:

```powershell
py -m http.server 5500 --directory public
```

Abre `http://localhost:5500`.

## Publicar

Cuando tengas cuenta de GitHub: inicializa el repo **dentro de `public\`** y publica desde `main`, carpeta `/ (root)`. Así `src\`, `photos-original\`, el ZIP y los textos en claro nunca salen de tu equipo. No se hace commit, push ni deploy sin confirmación explícita.

## Qué es público

`index.html`, `styles.css`, `app.js` (sin secretos), `config.json` (salt e iteraciones: no son secretos), `content.bin` y `media/00.bin … media/25.bin` (ciphertext AES-256-GCM).

Nota: el MP4 se cifra tal cual; no se le limpian metadatos internos porque no hay `ffmpeg` instalado. Si eso te preocupa, dime y lo revisamos antes de publicar.
