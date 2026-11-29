# Deploy a GitHub Pages

El repositorio **no contiene** fotos originales, audio original, `.env.local`, claves ni `node_modules`.
Contiene `sealed/`, una copia cifrada (`.enc` + `manifest.json`) de lo que se publica. El Action
reconstruye `dist/` desde `sealed/` y publica **solo** `dist/` en la rama `gh-pages`.

No hace falta crear ningún secret con la contraseña: el build en CI solo copia archivos ya cifrados.
Para regenerar `sealed/` tras cambiar fotos o textos, ejecuta en local:

```
Remove-Item Env:\SURPRISE_PASSWORD -ErrorAction SilentlyContinue
npm run build
npm run test:sec
```

## Pasos en GitHub

1. Crea un repo nuevo: **New repository** → nombre (`<repo>`) → **Public** → **Create repository**.
   No añadas README, `.gitignore` ni licencia; este proyecto ya los tiene.
2. Tras autorizar el commit/push, en local:
   ```
   git remote add origin https://github.com/<usuario>/<repo>.git
   git add -A
   git commit -m "Preparar deploy a GitHub Pages"
   git push -u origin main
   ```
   El push dispara el Action `.github/workflows/deploy.yml`.
3. En el repo: **Settings → Pages → Build and deployment**.
   - **Source:** `Deploy from a branch`
   - **Branch:** `gh-pages` / `(root)`
   - **Save**
4. Espera a que el job `Build y publicar en gh-pages` termine en la pestaña **Actions**.
5. URL final: `https://<usuario>.github.io/<repo>/`

Si el repo queda con inicialización por defecto en otra rama, renómbrala a `main` o ajusta el
`branches: [main]` del workflow antes del push.

## Verificación posterior (con la URL ya publicada)

- Abrir en modo incógnito y desde otra red/dispositivo: debe aparecer la puerta, no las fotos.
- Contraseña incorrecta: mensaje genérico, sin peticiones a `/media/`.
- URL de una foto original, p. ej. `/photos-original/...`: debe devolver 404.
- `git ls-files`: sin originales, sin `.env.local`, sin claves, sin `node_modules`.
- El repo público solo tiene binarios cifrados (`.enc`) y archivos web estáticos.
