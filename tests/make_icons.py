"""Рисует значки приложения (коробка) без сторонних библиотек."""
import struct
import zlib
from pathlib import Path

BG = (22, 24, 27)
BOX = (65, 196, 118)
LID = (111, 218, 154)

# Прямоугольники в долях стороны: x0, y0, x1, y1, цвет
SHAPES = [
    (0.22, 0.30, 0.78, 0.40, LID),
    (0.26, 0.43, 0.74, 0.76, BOX),
    (0.45, 0.30, 0.55, 0.56, BG),
]


def png(size):
    rows = bytearray()
    for y in range(size):
        rows.append(0)
        fy = (y + 0.5) / size
        for x in range(size):
            fx = (x + 0.5) / size
            color = BG
            for x0, y0, x1, y1, c in SHAPES:
                if x0 <= fx < x1 and y0 <= fy < y1:
                    color = c
            rows.extend(color)

    def chunk(tag, data):
        crc = zlib.crc32(tag + data)
        return (struct.pack('>I', len(data)) + tag + data
                + struct.pack('>I', crc))

    head = struct.pack('>IIBBBBB', size, size, 8, 2, 0, 0, 0)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', head)
            + chunk(b'IDAT', zlib.compress(bytes(rows), 9))
            + chunk(b'IEND', b''))


app = Path(__file__).resolve().parent.parent / 'app'
for side in (180, 192, 512):
    (app / f'icon-{side}.png').write_bytes(png(side))
print('Значки готовы')
