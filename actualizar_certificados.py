#!/usr/bin/env python3
"""Genera las imágenes de los certificados: copia privada y copia pública.

- Privado: /var/www/certificados_privados (fuera del sitio) para servir con
  cursos/imagen.php mediante URLs firmadas y temporales.
- Público: cursos/codigo-facilito + cursos/manifest.json para GitHub Pages.
  En el servidor local, un .htaccess bloquea el acceso directo a la copia
  pública; el sitio local usa siempre las URLs firmadas por PHP.

Uso:
    python3 actualizar_certificados.py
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

PUBLIC_INST_DIR = os.path.join(PUBLIC_ROOT, INSTITUTION_SLUG)
PUBLIC_THUMB_DIR = os.path.join(PUBLIC_INST_DIR, "thumbs")
PUBLIC_MANIFEST = os.path.join(PUBLIC_ROOT, "manifest.json")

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


def is_outdated(source, target):
    if not os.path.exists(target):
        return True
    return os.path.getmtime(source) > os.path.getmtime(target)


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


def write_if_changed(path, content):
    current = None
    if os.path.exists(path):
        with open(path, encoding="utf-8") as handle:
            current = handle.read()
    if current != content:
        with open(path, "w", encoding="utf-8") as handle:
            handle.write(content)


def ensure_htaccess():
    deny = (
        "<IfModule mod_authz_core.c>\n"
        "    Require all denied\n"
        "</IfModule>\n"
        "<IfModule !mod_authz_core.c>\n"
        "    Order deny,allow\n"
        "    Deny from all\n"
        "</IfModule>\n"
    )
    write_if_changed(os.path.join(PUBLIC_INST_DIR, ".htaccess"), deny)
    write_if_changed(
        os.path.join(PUBLIC_ROOT, ".htaccess"),
        '<Files "manifest.json">\n' + deny + "</Files>\n",
    )


def cleanup_stale(folders, expected):
    for folder in folders:
        if not os.path.isdir(folder):
            continue
        for file_name in os.listdir(folder):
            path = os.path.join(folder, file_name)
            if not os.path.isfile(path):
                continue
            if file_name.lower().endswith(".jpg") and file_name not in expected:
                os.remove(path)


def sync_public(preview_path, thumb_path, out_name):
    public_preview = os.path.join(PUBLIC_INST_DIR, out_name)
    public_thumb = os.path.join(PUBLIC_THUMB_DIR, out_name)
    if is_outdated(preview_path, public_preview):
        shutil.copy2(preview_path, public_preview)
    if is_outdated(thumb_path, public_thumb):
        shutil.copy2(thumb_path, public_thumb)


def build():
    if not os.path.isdir(SOURCE_DIR):
        print(f"ERROR: no existe la carpeta de PDFs: {SOURCE_DIR}", file=sys.stderr)
        return 1

    for folder in (PREVIEW_DIR, THUMB_DIR, PUBLIC_INST_DIR, PUBLIC_THUMB_DIR):
        os.makedirs(folder, exist_ok=True)
        chmod_public(folder, 0o755)
    chmod_public(PRIVATE_ROOT, 0o755)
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

        sync_public(preview_path, thumb_path, out_name)
        entries.append(
            {
                "fileName": name,
                "title": title,
                "preview": out_name,
                "thumb": out_name,
            }
        )

    cleanup_stale((PREVIEW_DIR, THUMB_DIR, PUBLIC_INST_DIR, PUBLIC_THUMB_DIR), expected)

    with open(PRIVATE_MANIFEST, "w", encoding="utf-8") as handle:
        json.dump([{"institution": INSTITUTION_NAME, "files": entries}], handle, ensure_ascii=False, indent=2)
        handle.write("\n")
    chmod_public(PRIVATE_MANIFEST, 0o644)

    public_entries = [
        {
            "fileName": entry["fileName"],
            "title": entry["title"],
            "type": "image/jpeg",
            "url": f"cursos/{INSTITUTION_SLUG}/{entry['preview']}",
            "thumb": f"cursos/{INSTITUTION_SLUG}/thumbs/{entry['thumb']}",
        }
        for entry in entries
    ]
    with open(PUBLIC_MANIFEST, "w", encoding="utf-8") as handle:
        json.dump([{"institution": INSTITUTION_NAME, "files": public_entries}], handle, ensure_ascii=False, indent=2)
        handle.write("\n")
    chmod_public(PUBLIC_MANIFEST, 0o644)

    for folder in (PREVIEW_DIR, THUMB_DIR, PUBLIC_INST_DIR, PUBLIC_THUMB_DIR):
        if not os.path.isdir(folder):
            continue
        for file_name in os.listdir(folder):
            path = os.path.join(folder, file_name)
            if os.path.isfile(path):
                chmod_public(path, 0o644)

    ensure_htaccess()

    print(f"Listo: {len(entries)} certificado(s) procesado(s).")
    print(f"Privado (PHP local): {PRIVATE_ROOT}")
    print(f"Público (GitHub Pages): {PUBLIC_INST_DIR} + {PUBLIC_MANIFEST}")
    return 0


if __name__ == "__main__":
    raise SystemExit(build())
