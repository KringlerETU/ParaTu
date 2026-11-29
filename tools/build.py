#!/usr/bin/env python3
"""Optimiza las fotos, cifra todo y escribe public/. Nunca imprime la contraseña.

Uso:
  $env:BUILD_PASSPHRASE = '...'   # opcional; si no, se pide por prompt oculto
  py tools/build.py
"""
import base64
import getpass
import json
import os
import re
from io import BytesIO
from pathlib import Path

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
ORIGINAL = ROOT / "photos-original"
OUT = ROOT / "public"
ITERATIONS = 600_000
MAX_SIDE = 1600
WEBP_QUALITY = 82
EXTENSIONS = {".jpg", ".jpeg", ".mp4"}


def timestamp(name):
    match = re.search(r"(20\d{6})_(\d{6})", name)
    if not match:
        raise SystemExit(f"Nombre de archivo no reconocido: {name}")
    suffix = "_1" if "_1." in name else ""
    return match.group(1) + match.group(2) + suffix


def read_passphrase():
    value = os.environ.get("BUILD_PASSPHRASE") or getpass.getpass(
        "Contraseña para cifrar (no se guarda ni se muestra): "
    )
    if len(value) < 12:
        raise SystemExit("La contraseña debe tener al menos 12 caracteres.")
    return value.encode("utf-8")


def main():
    secret = read_passphrase()
    salt = os.urandom(16)
    key = PBKDF2HMAC(
        algorithm=hashes.SHA256(), length=32, salt=salt, iterations=ITERATIONS
    ).derive(secret)
    aes = AESGCM(key)

    content = json.loads((SRC / "content.json").read_text(encoding="utf-8"))
    stages = content["stages"]
    expected = sum(int(stage["count"]) for stage in stages)

    files = sorted(
        (p for p in ORIGINAL.iterdir() if p.is_file() and p.suffix.lower() in EXTENSIONS),
        key=lambda p: (timestamp(p.name), p.name),
    )
    if len(files) != expected:
        raise SystemExit(
            f"content.json reparte {expected} piezas, pero hay {len(files)} archivos"
        )

    (OUT / "media").mkdir(parents=True, exist_ok=True)

    manifest_stages = []
    index = 0
    for stage in stages:
        items = []
        for _ in range(int(stage["count"])):
            source = files[index]
            media_id = f"{index:02d}"
            if source.suffix.lower() in {".jpg", ".jpeg"}:
                with Image.open(source) as image:
                    image = ImageOps.exif_transpose(image).convert("RGB")
                    image.thumbnail((MAX_SIDE, MAX_SIDE), Image.Resampling.LANCZOS)
                    buffer = BytesIO()
                    image.save(buffer, format="WEBP", quality=WEBP_QUALITY, method=6)
                    data = buffer.getvalue()
                kind = "image"
            else:
                data = source.read_bytes()
                kind = "video"

            aad = f"media/{media_id}.bin".encode("utf-8")
            iv = os.urandom(12)
            (OUT / "media" / f"{media_id}.bin").write_bytes(iv + aes.encrypt(iv, data, aad))
            items.append({"id": media_id, "type": kind})
            index += 1

        manifest_stages.append(
            {"title": stage["title"], "caption": stage["caption"], "items": items}
        )

    manifest = {
        "format": "diario-v1",
        "title": content["title"],
        "intro": content["intro"],
        "stages": manifest_stages,
    }
    raw = json.dumps(manifest, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    iv = os.urandom(12)
    (OUT / "content.bin").write_bytes(iv + aes.encrypt(iv, raw, b"content.bin"))

    (OUT / "config.json").write_text(
        json.dumps(
            {
                "v": 1,
                "salt": base64.b64encode(salt).decode("ascii"),
                "iterations": ITERATIONS,
                "count": index,
            },
            indent=2,
        ),
        encoding="utf-8",
    )

    for name in ("index.html", "styles.css", "app.js"):
        (OUT / name).write_bytes((SRC / name).read_bytes())

    total = sum(path.stat().st_size for path in OUT.rglob("*") if path.is_file())
    print(f"OK: {index} elementos cifrados en {len(stages)} etapas.")
    print(f"Tamano total de public/: {total / 1024 / 1024:.1f} MB")
    print("Para verlo: py -m http.server 5500 --directory public")


if __name__ == "__main__":
    main()
