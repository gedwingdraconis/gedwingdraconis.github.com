#!/usr/bin/env python3
"""Genera las vistas previas (JPG) de los certificados y el manifest privado.

Los PDF y las imágenes NUNCA se copian al sitio web público: se guardan en
PRIVATE_ROOT (fuera del DocumentRoot) y se sirven mediante cursos/imagen.php
con URLs firmadas y temporales.

Uso:
    python3 actualizar_certificados.py

Para usar otra carpeta de PDFs:
    CERTIFICADOS_DIR="/ruta/a/mis/certificados" python3 actualizar_certificados.py
"""

import hashlib
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import unicodedata

from PIL import Image

try:
    RESAMPLE = Image.Resampling.LANCZOS
except AttributeError:  # Pillow < 9.1
    RESAMPLE = Image.LANCZOS

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
SOURCE_DIR = os.environ.get(
    "CERTIFICADOS_DIR",
    "/home/rzambrano/Documentos/certificados codigo facilito",
)
PRIVATE_ROOT = os.environ.get("CERTIFICADOS_PRIVADOS", "/var/www/certificados_privados")
PUBLIC_ROOT = os.path.join(BASE_DIR, "cursos")
INSTITUTION_SLUG = "codigo-facilito"
INSTITUTION_NAME = "Código Facilito"
PREVIEW_DIR = os.path.join(PRIVATE_ROOT, "previews")
THUMB_DIR = os.path.join(PRIVATE_ROOT, "thumbs")
PRIVATE_MANIFEST = os.path.join(PRIVATE_ROOT, "manifest.json")
SECRET_PATH = os.path.join(PRIVATE_ROOT, ".secret")
PREVIEW_MAX_WIDTH = 1600
THUMB_MAX_WIDTH = 320
JPEG_QUALITY = 88


def slugify(value):
    value = unicodedata.normalize("NFKD", value)
    value = "".join(c for c in value if not unicodedata.combining(c))
    value = value.lower()
    value = re.sub(r"[^a-z0-9]+", "-", value).strip("-")
    return value or "certificado"


def short_hash(value):
    return hashlib.md5(value.encode("utf-8")).hexdigest()[:8]


def convert_pdf(pdf_path, preview_path):
    tmp_dir = tempfile.mkdtemp(prefix="cert-")
    try:
        base = os.path.join(tmp_dir, "page")
        subprocess.run(
            ["pdftoppm", "-jpeg", "-r", "150", "-f", "1", "-l", "1", "-singlefile", pdf_path, base],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
        )
        tmp_jpg = base + ".jpg"
        if not os.path.exists(tmp_jpg):
            raise RuntimeError("pdftoppm no generó la imagen")

        with Image.open(tmp_jpg) as img:
            img = img.convert("RGB")
            if img.width > PREVIEW_MAX_WIDTH:
                ratio = PREVIEW_MAX_WIDTH / img.width
                img = img.resize((PREVIEW_MAX_WIDTH, int(img.height * ratio)), RESAMPLE)
            img.save(preview_path, "JPEG", quality=JPEG_QUALITY, optimize=True)
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


def make_thumb(preview_path, thumb_path):
    with Image.open(preview_path) as img:
        img = img.convert("RGB")
        if img.width > THUMB_MAX_WIDTH:
            ratio = THUMB_MAX_WIDTH / img.width
            img = img.resize((THUMB_MAX_WIDTH, int(img.height * ratio)), RESAMPLE)
        img.save(thumb_path, "JPEG", quality=80, optimize=True)


def is_outdated(pdf_path, out_path):
    if not os.path.exists(out_path):
        return True
    return os.path.getmtime(pdf_path) > os.path.getmtime(out_path)


def ensure_secret():
    if not os.path.exists(SECRET_PATH):
        with open(SECRET_PATH, "w", encoding="utf-8") as handle:
            handle.write(secrets.token_hex(32))
        os.chmod(SECRET_PATH, 0o644)
    return open(SECRET_PATH, encoding="utf-8").read().strip()


def chmod_public(path, mode):
    try:
        os.chmod(path, mode)
    except OSError:
        pass


def cleanup_legacy_public():
    """Elimina cualquier imagen/PDF/manifest que haya quedado en el sitio público."""
    legacy = os.path.join(PUBLIC_ROOT, INSTITUTION_SLUG)
    if os.path.isdir(legacy):
        shutil.rmtree(legacy, ignore_errors=True)

    legacy_manifest = os.path.join(PUBLIC_ROOT, "manifest.json")
    if os.path.exists(legacy_manifest):
        os.remove(legacy_manifest)

    if not os.path.isdir(PUBLIC_ROOT):
        return
    for root, _dirs, files in os.walk(PUBLIC_ROOT):
        for name in files:
            if name.lower().endswith((".jpg", ".jpeg", ".png", ".pdf")):
                os.remove(os.path.join(root, name))


def build():
    if not os.path.isdir(SOURCE_DIR):
        print(f"ERROR: no existe la carpeta de PDFs: {SOURCE_DIR}", file=sys.stderr)
        return 1

    os.makedirs(PREVIEW_DIR, exist_ok=True)
    os.makedirs(THUMB_DIR, exist_ok=True)
    chmod_public(PRIVATE_ROOT, 0o755)
    chmod_public(PREVIEW_DIR, 0o755)
    chmod_public(THUMB_DIR, 0o755)
    ensure_secret()

    pdfs = sorted(
        (n for n in os.listdir(SOURCE_DIR) if n.lower().endswith(".pdf")),
        key=str.casefold,
    )

    if not pdfs:
        print("No se encontraron PDFs en la carpeta de origen.")
        return 1

    entries = []
    expected = set()

    for name in pdfs:
        pdf_path = os.path.join(SOURCE_DIR, name)
        title = os.path.splitext(name)[0]
        title = re.sub(r"^certificado\s*-\s*", "", title, flags=re.IGNORECASE).strip()
        out_name = f"{slugify(title)}-{short_hash(name)}.jpg"
        preview_path = os.path.join(PREVIEW_DIR, out_name)
        thumb_path = os.path.join(THUMB_DIR, out_name)
        expected.add(out_name)

        if is_outdated(pdf_path, preview_path):
            print(f"Convirtiendo: {name}")
            convert_pdf(pdf_path, preview_path)
        if is_outdated(pdf_path, thumb_path) or is_outdated(preview_path, thumb_path):
            make_thumb(preview_path, thumb_path)

        entries.append(
            {
                "fileName": name,
                "title": title,
                "preview": out_name,
                "thumb": out_name,
            }
        )

    for folder in (PREVIEW_DIR, THUMB_DIR):
        for file_name in os.listdir(folder):
            path = os.path.join(folder, file_name)
            if not os.path.isfile(path):
                continue
            if file_name.lower().endswith(".jpg") and file_name not in expected:
                os.remove(path)

    with open(PRIVATE_MANIFEST, "w", encoding="utf-8") as handle:
        json.dump([{"institution": INSTITUTION_NAME, "files": entries}], handle, ensure_ascii=False, indent=2)
        handle.write("\n")
    chmod_public(PRIVATE_MANIFEST, 0o644)

    for folder in (PREVIEW_DIR, THUMB_DIR):
        for file_name in os.listdir(folder):
            path = os.path.join(folder, file_name)
            if os.path.isfile(path):
                chmod_public(path, 0o644)

    cleanup_legacy_public()

    print(f"Listo: {len(entries)} certificado(s) procesado(s).")
    print(f"Privado: {PRIVATE_ROOT}")
    print("El sitio público ya no contiene imágenes; se sirven vía PHP.")
    return 0


if __name__ == "__main__":
    raise SystemExit(build())
