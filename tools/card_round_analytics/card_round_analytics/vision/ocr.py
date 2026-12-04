from __future__ import annotations
from dataclasses import dataclass
from PIL import Image, ImageOps, ImageEnhance

@dataclass
class OCRResult:
    text: str
    confidence: float


def read_text(image: Image.Image, language: str = "eng", config: str = "--psm 6") -> OCRResult:
    try:
        import pytesseract
        from pytesseract import Output
    except ImportError as exc:
        raise RuntimeError("OCR requires pytesseract and the Tesseract executable") from exc
    prepared = ImageOps.grayscale(image)
    prepared = ImageEnhance.Contrast(prepared).enhance(1.7)
    data = pytesseract.image_to_data(prepared, lang=language, config=config, output_type=Output.DICT)
    words, scores = [], []
    for word, raw in zip(data["text"], data["conf"]):
        word = word.strip()
        try: score = float(raw)
        except (TypeError, ValueError): continue
        if word and score >= 0:
            words.append(word); scores.append(score)
    return OCRResult(" ".join(words), sum(scores)/len(scores) if scores else 0.0)
