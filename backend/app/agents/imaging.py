import hashlib
from io import BytesIO

import numpy as np
from PIL import Image, ImageOps
from pydicom import dcmread
from pydicom.pixels import apply_voi_lut

TILE = 768
MAX_SIDE = 2048
MIN_CROP = 64
CROP_PADDING = 0.15


def from_dicom(data: bytes) -> tuple[Image.Image, dict]:
    ds = dcmread(BytesIO(data))
    pixels = apply_voi_lut(ds.pixel_array, ds).astype(np.float32)
    if pixels.ndim == 3 and pixels.shape[-1] in (3, 4):
        pixels = pixels.mean(axis=-1)
    elif pixels.ndim == 3:
        pixels = pixels[len(pixels) // 2]

    low, high = np.percentile(pixels, [0.5, 99.5])
    scaled = np.clip((pixels - low) / ((high - low) or 1), 0, 1) * 255
    if ds.get("PhotometricInterpretation") == "MONOCHROME1":
        scaled = 255 - scaled

    image = Image.fromarray(scaled.astype(np.uint8), mode="L")
    image.thumbnail((MAX_SIDE, MAX_SIDE))
    tags = {
        "modality": str(ds.get("Modality") or "").strip().upper(),
        "body_part": str(ds.get("BodyPartExamined") or "").strip().upper(),
        "burned_in": str(ds.get("BurnedInAnnotation") or "").strip().upper() == "YES",
    }
    return image, tags


def from_picture(data: bytes) -> Image.Image:
    image = ImageOps.exif_transpose(Image.open(BytesIO(data))).convert("L")
    image.thumbnail((MAX_SIDE, MAX_SIDE))
    return image


def fit(image: Image.Image, size: int = TILE) -> Image.Image:
    copy = image.copy()
    copy.thumbnail((size, size))
    return copy


def png(image: Image.Image) -> bytes:
    out = BytesIO()
    image.save(out, format="PNG", optimize=True)
    return out.getvalue()


def model_images(images: list[Image.Image]) -> list[bytes]:
    return [png(fit(image)) for image in images]


def crop(image: Image.Image, box: list[int]) -> Image.Image:
    ymin, xmin, ymax, xmax = (value / 1000 for value in box)
    pad_y, pad_x = (ymax - ymin) * CROP_PADDING, (xmax - xmin) * CROP_PADDING
    left = max(0, int((xmin - pad_x) * image.width))
    top = max(0, int((ymin - pad_y) * image.height))
    right = min(image.width, max(left + MIN_CROP, int((xmax + pad_x) * image.width)))
    bottom = min(image.height, max(top + MIN_CROP, int((ymax + pad_y) * image.height)))
    region = image.crop((left, top, right, bottom))
    scale = TILE / max(region.size)
    return region.resize((max(1, int(region.width * scale)), max(1, int(region.height * scale))), Image.LANCZOS)


def fingerprint(images: list[Image.Image]) -> str:
    digest = hashlib.sha256()
    for data in model_images(images):
        digest.update(hashlib.sha256(data).digest())
    return digest.hexdigest()
