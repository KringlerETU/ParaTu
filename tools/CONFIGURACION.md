# Configurar la contraseña (sin mostrarla)

La contraseña nunca se escribe en el código, en `package.json` ni en el chat. El build la lee de `SURPRISE_PASSWORD`.

## Opción A: archivo local ignorado por git

1. En PowerShell, dentro de `D:\web_page`, copia la plantilla al nombre que prefieras (el build acepta ambos):

   ```powershell
   Copy-Item env.example .env.local
   # o también: Copy-Item env.example env.local
   ```

2. Abre el archivo copiado con un editor y escribe tu contraseña a la derecha del signo `=`:

   ```text
   SURPRISE_PASSWORD=tu-contraseña-aquí
   ```

3. Cierra el editor. Tanto `.env.local` como `env.local` están en `.gitignore`, así que no se versionan. No hace falta escribirla en ningún comando ni enviarla por chat.

## Opción B: solo en la sesión de la terminal

```powershell
$env:SURPRISE_PASSWORD = Read-Host -AsSecureString -Prompt 'Contraseña'
$env:SURPRISE_PASSWORD = [System.Net.NetworkCredential]::new('', $env:SURPRISE_PASSWORD).Password
```

Esa variable vive solo en esa ventana de PowerShell. Se pierde al cerrarla. Si no está definida, el build intenta leer `.env.local` y, si no existe, `env.local`.

## Comandos del build

```powershell
.\.node\runtime\npm.cmd run build
.\.node\runtime\npm.cmd run test:sec
.\.node\runtime\npm.cmd run dev
```

Si la contraseña no está configurada, el build falla con un mensaje que NO muestra ningún valor.

## La canción

Coloca el MP3 en `D:\web_page\audio\musica.mp3` (carpeta ignorada por git). El build lo cifra como `dist/media/audio.enc`; no se publica el original en claro y el reproductor de vídeo no existe: solo un `<audio>` sin controles y un botón dibujado para silenciar/activar.
