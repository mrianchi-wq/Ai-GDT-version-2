from __future__ import annotations
from PIL import Image


def crop_normalized(image: Image.Image, roi: dict) -> Image.Image:
    x, y = float(roi["x"]), float(roi["y"])
    w, h = float(roi["width"]), float(roi["height"])
    if min(x, y, w, h) < 0 or x + w > 1 or y + h > 1 or w == 0 or h == 0:
        raise ValueError(f"Invalid normalized ROI: {roi}")
    W, H = image.size
    return image.crop((round(x*W), round(y*H), round((x+w)*W), round((y+h)*H)))
