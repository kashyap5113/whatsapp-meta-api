"""Contact import and export with pandas and openpyxl."""

import io
import re

import pandas as pd
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from .models import Contact, normalize_phone

MAX_ROWS = 100_000
MAX_SIZE = 20 * 1024 * 1024
HINTS = {
    "phone": r"phone|mobile|number|whats", "name": r"^(full ?|customer ?)?name|contact", "email": r"e-?mail",
    "tags": r"tag|group|segment", "optIn": r"opt|consent",
}
YES = {"yes", "y", "true", "1", "opted in", "subscribed"}
NO = {"no", "n", "false", "0", "opted out", "unsubscribed", "stop"}


def read_sheet(upload) -> pd.DataFrame:
    if upload.size > MAX_SIZE:
        raise ValidationError({"file": "Keep the file under 20 MB."})
    # Everything is read as text, so long phone numbers are not rounded.
    options = {"dtype": str, "keep_default_na": False, "nrows": MAX_ROWS + 1}
    try:
        if upload.name.lower().endswith(".xlsx"):
            df = pd.read_excel(upload, engine="openpyxl", **options)
        elif upload.name.lower().endswith(".csv"):
            df = pd.read_csv(upload, encoding="utf-8-sig", skipinitialspace=True, **options)
        else:
            raise ValidationError({"file": "Use a .csv or .xlsx file."})
    except ValidationError:
        raise
    except Exception as e:
        raise ValidationError({"file": "This file could not be read."}) from e
    df = df[(df != "").any(axis=1)]
    if df.empty:
        raise ValidationError({"file": "This file has no rows to import."})
    if len(df) > MAX_ROWS:
        raise ValidationError({"file": f"Import up to {MAX_ROWS:,} rows at a time."})
    df.columns = [str(c).strip() for c in df.columns]
    return df


def guess(columns: list[str]) -> dict[str, int]:
    return {k: next((i for i, c in enumerate(columns) if re.search(p, c, re.I)), -1) for k, p in HINTS.items()}


def consent(value: str) -> str:
    v = re.sub(r"[_-]", " ", value.strip().lower())
    return Contact.OptIn.OPTED_IN if v in YES else Contact.OptIn.OPTED_OUT if v in NO else Contact.OptIn.NO_RECORD


def plan(workspace, df: pd.DataFrame, columns: dict[str, int], all_opted_in: bool) -> dict:
    """Works out what an import would do, without saving anything."""
    if not 0 <= columns.get("phone", -1) < len(df.columns):
        raise ValidationError({"columns": "Choose the column with phone numbers."})
    existing = dict(Contact.objects.filter(workspace=workspace).values_list("phone", "id"))
    now, new, matched, invalid, repeats = timezone.now(), {}, set(), 0, 0
    for row in df.itertuples(index=False, name=None):
        def cell(key, row=row):
            i = columns.get(key, -1)
            return str(row[i]).strip() if 0 <= i < len(row) else ""

        phone = normalize_phone(cell("phone"))
        if not phone:
            invalid += 1
        elif phone in existing:
            matched.add(existing[phone])
            repeats += 1
        elif phone in new:
            repeats += 1
        else:
            stated = consent(cell("optIn"))
            opt_in = Contact.OptIn.OPTED_IN if all_opted_in and stated != Contact.OptIn.OPTED_OUT else stated
            email = cell("email")
            new[phone] = Contact(
                workspace=workspace, phone=phone, name=(cell("name") or phone)[:120], email=email if re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email) else "",
                tags=list(dict.fromkeys(t.strip()[:40] for t in re.split(r"[,;]", cell("tags")) if t.strip())),
                opt_in=opt_in, opt_in_at=now if opt_in == Contact.OptIn.OPTED_IN else None,
            )
    return {"new": list(new.values()), "matched": matched, "invalid": invalid, "duplicates": repeats}


@transaction.atomic
def save(workspace, result: dict) -> list[str]:
    phones = [c.phone for c in result["new"]]
    Contact.objects.bulk_create(result["new"], batch_size=1000, ignore_conflicts=True)
    created = Contact.objects.filter(workspace=workspace, phone__in=phones).values_list("pk", flat=True)
    return [str(pk) for pk in [*created, *result["matched"]]]


def safe(value: str) -> str:
    """Stops a spreadsheet from running exported text as a formula. Phone numbers are left alone."""
    return f"'{value}" if re.match(r"[=@\t\r]|[+-](?!\d+$)", value) else value


def export(queryset, file_format: str) -> tuple[bytes, str]:
    labels = {"opted_in": "yes", "opted_out": "no", "no_record": ""}
    rows = [
        {
            "Name": safe(c.name), "Phone": c.phone, "Email": safe(c.email), "Tags": safe("; ".join(c.tags)), "Opt-in": labels[c.opt_in],
            "Status": c.status, "Last message": c.last_message_at.isoformat(timespec="minutes") if c.last_message_at else "",
        }
        for c in queryset.iterator(chunk_size=2000)
    ]
    df = pd.DataFrame(rows, columns=["Name", "Phone", "Email", "Tags", "Opt-in", "Status", "Last message"])
    out = io.BytesIO()
    if file_format == "xlsx":
        df.to_excel(out, index=False)
        return out.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    df.to_csv(out, index=False, encoding="utf-8-sig")
    return out.getvalue(), "text/csv; charset=utf-8"
