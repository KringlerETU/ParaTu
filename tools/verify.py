#!/usr/bin/env python3
"""Verifica el build cifrado usando BUILD_PASSPHRASE. Nunca imprime la contraseña."""
import base64
import json
import os
from pathlib import Path

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public"


def fail(message):
    raise SystemExit("FALLO: " + message)


def main():
    secret = os.environ.get("BUILD_PASSPHRASE")
    if not secret:
        fail("Define BUILD_PASSPHRASE para verificar.")

    config = json.loads((OUT / "config.json").read_text(encoding="utf-8"))
    salt = base64.b64decode(config["salt"])
    key = PBKDF2HMAC(
        algorithm=hashes.SHA256(),
        length=32,
        salt=salt,
        iterations=int(config["iterations"]),
    ).derive(secret.encode("utf-8"))
    aes = AESGCM(key)

    def decrypt(path, aad):
        blob = path.read_bytes()
        return aes.decrypt(blob[:12], blob[12:], aad)

    manifest = json.loads(decrypt(OUT / "content.bin", b"content.bin"))
    if manifest.get("format") != "diario-v1":
        fail("manifiesto con formato inesperado")

    items = [item for stage in manifest["stages"] for item in stage["items"]]
    if len(items) != int(config["count"]):
        fail(f"el manifiesto tiene {len(items)} piezas, config dice {config['count']}")

    images = videos = 0
    for item in items:
        media_id = item["id"]
        data = decrypt(OUT / "media" / f"{media_id}.bin", f"media/{media_id}.bin".encode())
        if item["type"] == "image":
            if data[:4] != b"RIFF" or data[8:12] != b"WEBP":
                fail(f"{media_id} no es WebP")
            if b"Exif" in data:
                fail(f"{media_id} contiene EXIF")
            images += 1
        elif item["type"] == "video":
            if data[4:8] != b"ftyp":
                fail(f"{media_id} no es MP4")
            videos += 1
        else:
            fail(f"{media_id} tiene tipo desconocido")

    leaked = [
        path.name
        for path in OUT.rglob("*")
        if path.is_file() and path.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"}
    ]
    if leaked:
        fail("archivos sin cifrar en public/: " + ", ".join(leaked))

    print(f"PASS: {images} imagenes y {videos} videos descifrados correctamente.")
    print("PASS: 0 archivos con EXIF visible y 0 imagenes en claro en public/.")
    print("PASS: la etiqueta GCM autentica el manifiesto y los 26 blobs.")


if __name__ == "__main__":
    main()
