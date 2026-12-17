# -*- coding: utf-8 -*-
"""Генератор иконки «Диа»: знак «ветвление схемы» с буквами d • i • a на блоках.
Запуск: python tools/make-icon.py
Создаёт renderer/icon.png (256), assets/icon.ico (16..256) и tools/icon-preview.png.
"""
import io
import os
import struct
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
S = 1024  # мастер-размер


def gradient_tile():
    """Фон: скруглённый квадрат с градиентом фиолетовый → голубой."""
    y, x = np.mgrid[0:S, 0:S].astype(np.float32)
    t = np.clip((x + y) / (2 * S - 2), 0, 1)
    # лёгкая S-образная кривая для мягкого перехода
    t = t * t * (3 - 2 * t)
    # Глубокие оттенки, чтобы белый знак давал контраст ≥ 3:1 по всей плитке
    c1 = np.array([124, 77, 255], dtype=np.float32)   # #7c4dff — фиолетовый
    c2 = np.array([24, 132, 232], dtype=np.float32)   # #1884e8 — синий
    rgb = c1[None, None, :] * (1 - t[..., None]) + c2[None, None, :] * t[..., None]

    # мягкий блик в верхнем левом углу
    dist = np.sqrt((x - S * 0.18) ** 2 + (y - S * 0.12) ** 2) / (S * 0.75)
    glow = np.clip(1 - dist, 0, 1) ** 2 * 0.16
    rgb = rgb + (255 - rgb) * glow[..., None]

    # лёгкое затемнение к низу для объёма
    shade = np.clip((y / S - 0.55), 0, 1) * 0.16
    rgb = rgb * (1 - shade[..., None])

    img = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), 'RGB').convert('RGBA')

    # маска скруглённого квадрата
    inset, radius = 14, 228
    mask = Image.new('L', (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle([inset, inset, S - inset, S - inset], radius=radius, fill=255)
    img.putalpha(mask)

    # тонкая светлая кромка
    edge = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(edge).rounded_rectangle([inset + 5, inset + 5, S - inset - 5, S - inset - 5], radius=radius - 5,
                                           outline=(255, 255, 255, 46), width=5)
    img = Image.alpha_composite(img, edge)
    return img


def glyph_layer():
    """Белый знак: верхний блок ветвится на два нижних (Y-схема)."""
    layer = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    white = (255, 255, 255, 255)

    # Сетка кратна 64 px (= 1 px при 16×16), чтобы знак оставался чётким в малых размерах.
    # Соединители: толщина 112 (1,75 px при 16×16), скруглённые концы и стыки.
    lw = 112

    def seg(x1, y1, x2, y2):
        d.line([(x1, y1), (x2, y2)], fill=white, width=lw)
        r = lw / 2
        for (cx, cy) in ((x1, y1), (x2, y2)):
            d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=white)

    top_cx = 512
    branch_y = 512
    left_cx, right_cx = 320, 704
    seg(top_cx, 300, top_cx, branch_y)
    seg(left_cx, branch_y, right_cx, branch_y)
    seg(left_cx, branch_y, left_cx, 660)
    seg(right_cx, branch_y, right_cx, 660)

    # блоки: верхний — капсула, нижние — скруглённые квадраты
    d.rounded_rectangle([384, 128, 640, 320], radius=72, fill=white)   # верхний 256×192
    d.rounded_rectangle([192, 640, 448, 832], radius=76, fill=white)   # левый 256×192
    d.rounded_rectangle([576, 640, 832, 832], radius=76, fill=white)   # правый 256×192

    # Буквы d • i • a — по одной на каждом блоке, вырезаны из белого знака,
    # поэтому сквозь них виден градиент плитки (как трафарет).
    font_path = None
    for cand in (
        r'C:\Windows\Fonts\seguibl.ttf',
        r'C:\Windows\Fonts\segoeuib.ttf',
        r'C:\Windows\Fontsriblk.ttf',
        r'C:\Windows\Fontsrialbd.ttf',
        '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    ):
        if os.path.exists(cand):
            font_path = cand
            break
    if not font_path:
        raise RuntimeError('Не найден жирный шрифт без засечек для букв иконки')
    boxes = [((384, 128, 640, 320), 'd'), ((192, 640, 448, 832), 'i'), ((576, 640, 832, 832), 'a')]
    # Подбираем кегль так, чтобы самая высокая буква занимала ~158 px из 192 px блока (крупные буквы).
    probe = ImageFont.truetype(font_path, 200)
    probe_h = max(probe.getbbox(ch)[3] - probe.getbbox(ch)[1] for _, ch in boxes)
    size = max(72, int(round(200 * 158 / float(probe_h))))
    font = ImageFont.truetype(font_path, size)
    cut = Image.new('L', (S, S), 0)
    cd = ImageDraw.Draw(cut)
    placed = {}
    for box, ch in boxes:
        bb = font.getbbox(ch)
        w, h = bb[2] - bb[0], bb[3] - bb[1]
        cx, cy = (box[0] + box[2]) / 2.0, (box[1] + box[3]) / 2.0
        x = int(round(cx - w / 2.0 - bb[0]))
        y = int(round(cy - h / 2.0 - bb[1]))
        cd.text((x, y), ch, font=font, fill=255)
        placed[ch] = (x + bb[0], y + bb[1], w, h)
    print('icon letters: font', os.path.basename(font_path), 'size', size, 'boxes', placed)
    r, g, b, a = layer.split()
    layer = Image.merge('RGBA', (r, g, b, ImageChops.multiply(a, ImageChops.invert(cut))))

    return layer


def build_master():
    tile = gradient_tile()
    glyph = glyph_layer()

    # мягкая тень под знаком
    shadow = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    alpha = glyph.split()[3].filter(ImageFilter.GaussianBlur(22))
    shadow.paste((8, 12, 40, 120), (0, 14), alpha)
    out = Image.alpha_composite(tile, shadow)
    out = Image.alpha_composite(out, glyph)
    return out


def resize(img, size):
    return img.resize((size, size), Image.LANCZOS)


def bmp_frame_bytes(img):
    """Кадр ICO в классическом BMP-DIB: BITMAPINFOHEADER + BGRA снизу вверх + AND-маска."""
    w, h = img.size
    px = np.asarray(img.convert('RGBA'))
    xor = px[::-1, :, [2, 1, 0, 3]].astype(np.uint8).tobytes()
    row_bytes = ((w + 31) // 32) * 4
    mask = bytearray()
    for row in px[::-1, :, 3]:
        bits = np.zeros(row_bytes * 8, dtype=np.uint8)
        bits[:w] = (row < 128).astype(np.uint8)
        mask += np.packbits(bits).tobytes()
    header = struct.pack('<IiiHHIIiiII', 40, w, h * 2, 1, 32, 0, 0, 0, 0, 0, 0)
    return header + xor + bytes(mask)


def png_bytes(img):
    buf = io.BytesIO()
    img.save(buf, 'PNG')
    return buf.getvalue()


def save_ico(path, frames):
    """Собирает стандартный ICO: кадры до 128 px — BMP-DIB, 256 px — PNG (как принято в Windows)."""
    entries = []
    blobs = []
    offset = 6 + 16 * len(frames)
    for size, img in frames:
        blob = png_bytes(img) if size >= 256 else bmp_frame_bytes(img)
        entries.append((size, len(blob), offset))
        blobs.append(blob)
        offset += len(blob)
    out = bytearray(struct.pack('<HHH', 0, 1, len(entries)))
    for size, length, off in entries:
        d = 0 if size >= 256 else size
        out += struct.pack('<BBBBHHII', d, d, 0, 0, 1, 32, length, off)
    for blob in blobs:
        out += blob
    with open(path, 'wb') as f:
        f.write(out)


def main():
    master = build_master()
    png_path = os.path.join(ROOT, 'renderer', 'icon.png')
    ico_path = os.path.join(ROOT, 'assets', 'icon.ico')
    os.makedirs(os.path.dirname(png_path), exist_ok=True)
    os.makedirs(os.path.dirname(ico_path), exist_ok=True)

    icon256 = resize(master, 256)
    icon256.save(png_path, 'PNG')
    master.save(os.path.join(ROOT, 'tools', 'icon-master.png'), 'PNG')

    sizes = [16, 24, 32, 48, 64, 128, 256]
    frames = [(s, resize(master, s)) for s in sizes]
    save_ico(ico_path, frames)
    # копия под другим именем: ярлыки Windows кэшируют иконки по пути файла,
    # поэтому смена содержимого icon.ico не обновляет старый значок на рабочем столе
    short_path = os.path.join(ROOT, 'assets', 'icon-app.ico')
    save_ico(short_path, frames)

    # превью для проверки: тёмный и светлый фон, разные размеры
    prev = Image.new('RGB', (980, 520), (11, 16, 32))
    d = ImageDraw.Draw(prev)
    d.rectangle([480, 0, 980, 520], fill=(238, 242, 251))
    big = resize(master, 240)
    prev.paste(big, (36, 36), big)
    prev.paste(resize(master, 96), (300, 60), resize(master, 96))
    prev.paste(resize(master, 48), (320, 190), resize(master, 48))
    prev.paste(resize(master, 32), (384, 198), resize(master, 32))
    prev.paste(resize(master, 24), (432, 202), resize(master, 24))
    prev.paste(resize(master, 16), (470 - 8, 206), resize(master, 16))
    y = 360
    x = 60
    for s in ['Заголовок', '16', '32', '256']:
        pass
    # строка «в интерфейсе»: 20, 24, 32, 48, 64, 96
    xx = 40
    for s in (20, 24, 32, 48, 64, 96):
        im = resize(master, s)
        prev.paste(im, (xx, 400), im)
        xx += s + 18
    xx = 520
    for s in (16, 24, 32, 48, 64, 96, 128):
        im = resize(master, s)
        prev.paste(im, (xx, 390), im)
        xx += s + 16
    prev.save(os.path.join(ROOT, 'tools', 'icon-preview.png'), 'PNG')
    print('OK: icon.png, icon.ico, icon-app.ico, icon-preview.png')


if __name__ == '__main__':
    main()
