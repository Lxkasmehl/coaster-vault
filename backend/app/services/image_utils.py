import io
from PIL import Image, ExifTags


def preprocess_for_clip(image_bytes: bytes) -> Image.Image:
    img = _open_and_fix_orientation(image_bytes)
    img = img.convert("RGB")
    img = img.resize((224, 224), Image.LANCZOS)
    return img


def strip_exif(image_bytes: bytes, quality: int = 85) -> bytes:
    img = _open_and_fix_orientation(image_bytes)
    img = img.convert("RGB")
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=quality, optimize=True)
    return buf.getvalue()


def _open_and_fix_orientation(image_bytes: bytes) -> Image.Image:
    img = Image.open(io.BytesIO(image_bytes))
    try:
        exif = img._getexif()
        if exif:
            orientation_key = next(
                (k for k, v in ExifTags.TAGS.items() if v == "Orientation"), None
            )
            if orientation_key and orientation_key in exif:
                orientation = exif[orientation_key]
                rotations = {3: 180, 6: 270, 8: 90}
                if orientation in rotations:
                    img = img.rotate(rotations[orientation], expand=True)
    except Exception:
        pass
    return img
