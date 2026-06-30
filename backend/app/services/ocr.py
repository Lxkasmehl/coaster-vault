"""EasyOCR-based text extraction."""
import re
from PIL import Image
import numpy as np
from app.config import settings

_reader = None

COUNTRY_KEYWORDS = [
    "germany", "deutschland", "bavaria", "bayern", "austria", "österreich",
    "switzerland", "schweiz", "czech", "tschechien", "belgium", "belgien",
    "netherlands", "niederlande", "poland", "polen", "france", "frankreich",
    "italy", "italien", "usa", "united states", "uk", "england", "ireland",
    "mexico", "japan", "china", "australia",
]

COUNTRY_MAP = {
    "germany": "Germany", "deutschland": "Germany", "bavaria": "Germany", "bayern": "Germany",
    "austria": "Austria", "österreich": "Austria",
    "switzerland": "Switzerland", "schweiz": "Switzerland",
    "czech": "Czech Republic", "tschechien": "Czech Republic",
    "belgium": "Belgium", "belgien": "Belgium",
    "netherlands": "Netherlands", "niederlande": "Netherlands",
    "poland": "Poland", "polen": "Poland",
    "france": "France", "frankreich": "France",
    "italy": "Italy", "italien": "Italy",
    "usa": "USA", "united states": "USA",
    "uk": "UK", "england": "UK",
    "ireland": "Ireland",
    "mexico": "Mexico", "japan": "Japan", "china": "China", "australia": "Australia",
}


def get_reader():
    global _reader
    if _reader is None:
        import easyocr
        _reader = easyocr.Reader(settings.ocr_languages, gpu=False)
    return _reader


def extract_text(image: Image.Image) -> str:
    reader = get_reader()
    img_array = np.array(image.convert("RGB"))
    results = reader.readtext(img_array, detail=0, paragraph=False)
    return " ".join(results)


def extract_brewery_name(raw_text: str) -> str | None:
    if not raw_text.strip():
        return None
    # Find the longest sequence of capitalized words (brewery names tend to be capitalized)
    tokens = raw_text.split()
    best_candidate = ""
    current = []
    for token in tokens:
        cleaned = re.sub(r"[^a-zA-ZäöüÄÖÜß\-]", "", token)
        if cleaned and (cleaned[0].isupper() or cleaned[0].isdigit()):
            current.append(cleaned)
        else:
            if len(" ".join(current)) > len(best_candidate):
                best_candidate = " ".join(current)
            current = []
    if len(" ".join(current)) > len(best_candidate):
        best_candidate = " ".join(current)
    return best_candidate if best_candidate else (tokens[0] if tokens else None)


def extract_country(raw_text: str) -> str | None:
    lower = raw_text.lower()
    for keyword in COUNTRY_KEYWORDS:
        if keyword in lower:
            return COUNTRY_MAP.get(keyword)
    return None
