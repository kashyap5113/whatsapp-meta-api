"""File types and sizes WhatsApp accepts."""

import mimetypes

from rest_framework.exceptions import ValidationError

MB = 1024 * 1024
MAX_BYTES = {"image": 5 * MB, "video": 16 * MB, "audio": 16 * MB, "document": 100 * MB}
OFFICE = "application/vnd.openxmlformats-officedocument"
KIND_BY_MIME = {
    "image/jpeg": "image", "image/png": "image", "image/webp": "image",
    "video/mp4": "video", "video/3gpp": "video",
    "audio/aac": "audio", "audio/mp4": "audio", "audio/mpeg": "audio", "audio/amr": "audio", "audio/ogg": "audio",
    "application/pdf": "document", "text/plain": "document",
    "application/msword": "document", "application/vnd.ms-excel": "document", "application/vnd.ms-powerpoint": "document",
    f"{OFFICE}.wordprocessingml.document": "document", f"{OFFICE}.spreadsheetml.sheet": "document",
    f"{OFFICE}.presentationml.presentation": "document",
}
UPLOADABLE = {m for m in KIND_BY_MIME if m != "image/webp"}
MAGIC = {"image/jpeg": b"\xff\xd8\xff", "image/png": b"\x89PNG", "application/pdf": b"%PDF"}
# Safe to show in the browser. Anything else is always downloaded.
INLINE = {"image/jpeg", "image/png", "image/webp", "video/mp4", "audio/mpeg", "audio/mp4", "audio/ogg", "audio/aac"}


def media_kind(mime: str) -> str:
    return KIND_BY_MIME.get(mime, "document")


def check_upload(upload) -> tuple[str, str]:
    """The type comes from the file name and first bytes, not from what the browser claims."""
    mime = mimetypes.guess_type(upload.name)[0] or ""
    if mime not in UPLOADABLE:
        raise ValidationError({"file": "WhatsApp does not accept this file type."})
    kind = media_kind(mime)
    if upload.size > MAX_BYTES[kind]:
        raise ValidationError({"file": f"Keep {kind} files under {MAX_BYTES[kind] // MB} MB."})
    head = upload.read(8)
    upload.seek(0)
    if mime in MAGIC and not head.startswith(MAGIC[mime]):
        raise ValidationError({"file": "This file is damaged or has the wrong extension."})
    return mime, kind
