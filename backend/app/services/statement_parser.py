"""Parse a Paytm for Business statement (CSV, XLSX or PDF) into successful incoming payments.

Tolerant by design: statements differ by export screen and app version, so nothing is hard-coded.
  1. read the file into a grid of cells (csv module / openpyxl / pdfplumber tables, else PDF text lines)
  2. find the header row (first ~40 rows) and map columns to roles: datetime, date, time, amount, credit,
     debit, status, type, payer, txn_id (English + Hindi headers)
  3. keep rows whose status is a success (or blank) and whose direction is incoming, amount > 0
  4. parse dates day-first (Indian formats), "₹1,25,000.50", "Rs. 500/-", "500 Cr", Excel serial dates

No pandas: the API runs in 512 MB on Render's free plan. openpyxl and pdfplumber are imported lazily.
"""

from __future__ import annotations

import csv
import hashlib
import io
import re
from collections import Counter
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30))
MAX_ROWS = 50_000
DEVANAGARI_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")


class StatementError(ValueError):
    """The file can't be read as a statement (shown to the merchant)."""


@dataclass
class Txn:
    ts: datetime  # IST-aware
    amount_paise: int
    payer: str | None = None
    txn_id: str | None = None

    @property
    def day(self) -> date:
        return self.ts.astimezone(IST).date()

    @property
    def payer_hash(self) -> str:
        return "up:" + hashlib.sha1((self.payer or self.txn_id or "").encode()).hexdigest()[:24]


@dataclass
class ParseResult:
    format: str  # csv | xlsx | pdf
    txns: list[Txn]
    rows_total: int
    skipped: dict[str, int] = field(default_factory=dict)
    columns: dict[str, str] = field(default_factory=dict)  # role -> header text as found

    def daily(self) -> dict[date, dict]:
        out: dict[date, dict] = {}
        payers: dict[date, set] = {}
        for t in self.txns:
            d = out.setdefault(t.day, {"amount_paise": 0, "txn_count": 0})
            d["amount_paise"] += t.amount_paise
            d["txn_count"] += 1
            payers.setdefault(t.day, set()).add(t.payer or f"#{d['txn_count']}")
        for d, v in out.items():
            v["unique_payers"] = len(payers[d])
        return dict(sorted(out.items()))


# ------------------------------------------------------------------ header roles
# (role, keyword, score): a header cell gets the best-scoring role whose keyword it contains (normalised)
ROLE_KEYWORDS: list[tuple[str, str, int]] = [
    ("datetime", "date & time", 9), ("datetime", "date and time", 9), ("datetime", "datetime", 9),
    ("datetime", "date time", 9), ("datetime", "date/time", 9), ("datetime", "दिनांक और समय", 9),
    ("datetime", "तारीख और समय", 9), ("datetime", "timestamp", 8),
    ("date", "transaction date", 8), ("date", "txn date", 8), ("date", "payment date", 8), ("date", "txn_date", 8),
    ("date", "transaction_date", 8), ("date", "created", 5), ("date", "date", 6), ("date", "दिनांक", 7),
    ("date", "तारीख", 7), ("date", "तिथि", 7), ("date", "dated", 5),
    ("time", "transaction time", 8), ("time", "txn time", 8), ("time", "time", 6), ("time", "समय", 7),
    ("amount", "transaction amount", 9), ("amount", "txn amount", 9), ("amount", "txn_amount", 9),
    ("amount", "gross amount", 9), ("amount", "received amount", 9), ("amount", "payment amount", 9),
    ("amount", "amount", 7), ("amount", "amt", 5), ("amount", "राशि", 8), ("amount", "रकम", 8),
    ("amount", "रक़म", 8), ("amount", "धनराशि", 8),
    ("credit", "credit amount", 8), ("credit", "credit", 6), ("credit", "deposit", 6), ("credit", "जमा", 7),
    ("debit", "debit amount", 8), ("debit", "debit", 6), ("debit", "withdrawal", 6), ("debit", "निकासी", 7),
    ("status", "transaction status", 9), ("status", "txn status", 9), ("status", "payment status", 9),
    ("status", "status", 7), ("status", "स्थिति", 8), ("status", "स्टेटस", 8),
    ("type", "transaction type", 8), ("type", "txn type", 8), ("type", "dr/cr", 8), ("type", "cr/dr", 8),
    ("type", "payment type", 6), ("type", "type", 5), ("type", "प्रकार", 7),
    ("payer", "customer vpa", 9), ("payer", "payer vpa", 9), ("payer", "received from", 9), ("payer", "payer", 8),
    ("payer", "customer", 7), ("payer", "upi id", 7), ("payer", "vpa", 7), ("payer", "from", 4),
    ("payer", "ग्राहक", 7), ("payer", "भेजने वाला", 7), ("payer", "name", 3),
    ("txn_id", "transaction id", 8), ("txn_id", "txn id", 8), ("txn_id", "txn_id", 8), ("txn_id", "payment id", 8),
    ("txn_id", "order id", 7), ("txn_id", "order_id", 7), ("txn_id", "utr", 6), ("txn_id", "rrn", 6),
    ("txn_id", "reference", 5), ("txn_id", "ref no", 5), ("txn_id", "लेनदेन आईडी", 7),
]
# header words that make a money / date column the WRONG one (net of fees, settlement, refunds, balances)
NOT_GROSS = ("net", "commission", "fee", "gst", "tax", "charge", "mdr", "balance", "settle", "refund", "tip",
             "शुल्क", "बैलेंस")
NOT_TXN_DATE = ("settle", "refund", "updated", "modified", "value date")


def _norm(s) -> str:
    t = str(s or "").translate(DEVANAGARI_DIGITS).replace("\n", " ").replace("_", " ").lower()
    t = re.sub(r"\((?:rs\.?|inr|₹)\)|₹|\brs\.?\b|\binr\b", " ", t)
    return re.sub(r"\s+", " ", t).strip(" :.-")


def _role_of(header: str) -> tuple[str | None, int]:
    h = _norm(header)
    if not h or len(h) > 60:
        return None, 0
    best, score = None, 0
    for role, kw, sc in ROLE_KEYWORDS:
        if (kw in h if len(kw) > 3 else re.search(rf"(^|[^a-z]){re.escape(kw)}([^a-z]|$)", h)) and sc > score:
            best, score = role, sc
    if best in ("amount", "credit") and any(w in h for w in NOT_GROSS):
        return None, 0
    if best in ("date", "datetime") and any(w in h for w in NOT_TXN_DATE):
        score -= 4
    if best == "amount" and h in ("amount", "राशि", "रकम", "amt"):
        score += 1  # a plain "Amount" beats e.g. "Order amount"
    return best, score


def map_columns(header: list) -> dict[str, int]:
    roles: dict[str, tuple[int, int]] = {}
    for i, cell in enumerate(header):
        role, score = _role_of(cell)
        if role and score > roles.get(role, (-1, 0))[1]:
            roles[role] = (i, score)
    out = {r: i for r, (i, _s) in roles.items()}
    if "datetime" in out and "date" in out and out["datetime"] == out["date"]:
        out.pop("date")
    return out


def _header_ok(cols: dict[str, int]) -> bool:
    return ("date" in cols or "datetime" in cols) and ("amount" in cols or "credit" in cols)


def find_header(grid: list[list]) -> tuple[int, dict[str, int]] | None:
    best = None
    for i, row in enumerate(grid[:40]):
        cols = map_columns(row)
        if _header_ok(cols) and (best is None or len(cols) > len(best[1])):
            best = (i, cols)
            if len(cols) >= 4:
                break
    return best


# ------------------------------------------------------------------ values
MONTHS = {m: i + 1 for i, m in enumerate(["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct",
                                          "nov", "dec"])}
MONTHS.update({"sept": 9, "जनवरी": 1, "फरवरी": 2, "फ़रवरी": 2, "मार्च": 3, "अप्रैल": 4, "मई": 5, "जून": 6,
               "जुलाई": 7, "अगस्त": 8, "सितंबर": 9, "अक्टूबर": 10, "नवंबर": 11, "दिसंबर": 12})
_TIME = re.compile(r"(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?\s*([ap]\.?m\.?)?", re.I)
_ISO = re.compile(r"(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})")
_DMY = re.compile(r"(?<!\d)(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?!\d)")
_D_MON_Y = re.compile(r"(?<!\d)(\d{1,2})(?:st|nd|rd|th)?[\s\-/.,]*([A-Za-z\u0900-\u097F]{3,9})[\s\-/.,']*(\d{2,4})")
_MON_D_Y = re.compile(r"([A-Za-z]{3,9})[\s\-.]+(\d{1,2})(?:st|nd|rd|th)?,?[\s\-]+(\d{4})")


def _year(y: str) -> int:
    n = int(y)
    return n + 2000 if n < 100 else n


def _safe_date(y: int, m: int, d: int) -> date | None:
    try:
        dt = date(y, m, d)
    except ValueError:
        return None
    return dt if 2000 <= dt.year <= 2100 else None


def parse_date(v) -> date | None:
    if isinstance(v, datetime):
        return v.date()
    if isinstance(v, date):
        return v
    if isinstance(v, (int, float)) and 20_000 < float(v) < 80_000:  # Excel serial day
        return date(1899, 12, 30) + timedelta(days=int(float(v)))
    s = str(v or "").translate(DEVANAGARI_DIGITS).strip()
    if not s:
        return None
    if m := _ISO.search(s):
        return _safe_date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
    if m := _DMY.search(s):
        a, b, y = int(m.group(1)), int(m.group(2)), _year(m.group(3))
        if b > 12 and a <= 12:  # US month-first, only when unambiguous
            a, b = b, a
        return _safe_date(y, b, a)
    if m := _D_MON_Y.search(s):
        mon = MONTHS.get(m.group(2).lower()[:4]) or MONTHS.get(m.group(2).lower()[:3]) or MONTHS.get(m.group(2))
        if mon:
            return _safe_date(_year(m.group(3)), mon, int(m.group(1)))
    if m := _MON_D_Y.search(s):
        mon = MONTHS.get(m.group(1).lower()[:3])
        if mon:
            return _safe_date(int(m.group(3)), mon, int(m.group(2)))
    return None


def parse_time(v) -> time | None:
    if isinstance(v, datetime):
        return v.time()
    if isinstance(v, time):
        return v
    if isinstance(v, float) and 0 <= v < 1:  # Excel fraction of a day
        secs = int(round(v * 86400))
        return time(min(secs // 3600, 23), (secs % 3600) // 60, secs % 60)
    s = str(v or "").translate(DEVANAGARI_DIGITS)
    s = _ISO.sub(" ", s)
    s = _DMY.sub(" ", s)
    m = _TIME.search(s)
    if not m:
        return None
    h, mi, se = int(m.group(1)), int(m.group(2)), int(m.group(3) or 0)
    ap = (m.group(4) or "").lower().replace(".", "")
    if ap == "pm" and h < 12:
        h += 12
    if ap == "am" and h == 12:
        h = 0
    if h > 23 or mi > 59 or se > 59:
        return None
    return time(h, mi, se)


_AMOUNT = re.compile(r"[-+]?\d[\d,]*(?:\.\d+)?|[-+]?\.\d+")


def parse_amount(v) -> int | None:
    """Paise (may be negative), or None if the cell isn't a money value."""
    if v is None or isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return int(round(float(v) * 100))
    s = str(v).translate(DEVANAGARI_DIGITS).strip()
    if not s or s in ("-", "--", "NA", "N/A"):
        return None
    neg = s.startswith("(") and s.endswith(")") or bool(re.search(r"\bdr\.?$", s, re.I)) or s.startswith("-")
    s = re.sub(r"₹|\brs\.?|\binr\b|/-", " ", s, flags=re.I)
    m = _AMOUNT.search(s.replace(" ", ""))
    if not m:
        return None
    num = m.group(0).replace(",", "").lstrip("+-")
    try:
        val = float(num)
    except ValueError:
        return None
    paise = int(round(val * 100))
    return -paise if neg else paise


SUCCESS = ("success", "successful", "txn_success", "completed", "complete", "paid", "received", "settled",
           "credited", "captured", "सफल", "प्राप्त", "पूर्ण")
FAILED = ("fail", "pending", "refund", "revers", "cancel", "declin", "reject", "expired", "timeout", "dispute",
          "chargeback", "initiated", "असफल", "विफल", "लंबित", "रद्द", "वापस")
INCOMING = ("credit", "cr", "received", "receive", "collect", "incoming", "payment received", "sale", "जमा",
            "प्राप्त")
OUTGOING = ("debit", "dr", "refund", "paid", "sent", "payout", "settlement", "withdraw", "transfer to", "charge",
            "निकासी", "भेजा")


def status_ok(v) -> bool | None:
    """True success, False failed/pending/refund, None blank/unknown."""
    s = _norm(v)
    if not s:
        return None
    if any(w in s for w in FAILED):
        return False
    if any(w in s for w in SUCCESS):
        return True
    return None


def incoming(v) -> bool | None:
    s = _norm(v)
    if not s:
        return None
    toks = set(re.split(r"[^a-z\u0900-\u097F]+", s))
    if any((w in toks) if len(w) <= 3 else (w in s) for w in OUTGOING):
        return False
    if any((w in toks) if len(w) <= 3 else (w in s) for w in INCOMING):
        return True
    return None


# ------------------------------------------------------------------ readers
def _decode(data: bytes) -> str:
    if data[:2] in (b"\xff\xfe", b"\xfe\xff"):
        return data.decode("utf-16")
    for enc in ("utf-8-sig", "cp1252", "latin-1"):
        try:
            return data.decode(enc)
        except UnicodeDecodeError:
            continue
    return data.decode("utf-8", "replace")


def read_csv(data: bytes) -> list[list]:
    text = _decode(data)
    sample = text[:8192]
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=",;\t|")
        delim = dialect.delimiter
    except csv.Error:
        delim = max(",;\t|", key=sample.count)
    rows = []
    for i, r in enumerate(csv.reader(io.StringIO(text), delimiter=delim)):
        if i > MAX_ROWS:
            break
        rows.append([c.strip() for c in r])
    return rows


def read_xlsx(data: bytes) -> list[list]:
    try:
        from openpyxl import load_workbook
    except ImportError as e:  # pragma: no cover
        raise StatementError("XLSX support is not installed on the server (openpyxl)") from e
    try:
        wb = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    except Exception as e:  # noqa: BLE001
        raise StatementError("Couldn't open this Excel file. Export it again as XLSX or CSV.") from e
    best: list[list] = []
    for ws in wb.worksheets:  # the sheet whose header we can find (statements sometimes add a summary sheet)
        rows = []
        for i, r in enumerate(ws.iter_rows(values_only=True)):
            if i > MAX_ROWS:
                break
            rows.append(["" if c is None else c for c in r])
        if find_header(rows):
            wb.close()
            return rows
        best = best or rows
    wb.close()
    return best


def read_pdf(data: bytes) -> tuple[list[list], list[str]]:
    try:
        import pdfplumber
    except ImportError as e:  # pragma: no cover
        raise StatementError("PDF support is not installed on the server (pdfplumber)") from e
    grid: list[list] = []
    lines: list[str] = []
    try:
        with pdfplumber.open(io.BytesIO(data)) as pdf:
            if len(pdf.pages) > 200:
                raise StatementError("This PDF is too long (over 200 pages). Download a shorter period.")
            for page in pdf.pages:
                for table in page.extract_tables() or []:
                    grid.extend([[(c or "").strip() for c in row] for row in table if row])
                lines.extend((page.extract_text() or "").splitlines())
                page.flush_cache()
    except StatementError:
        raise
    except Exception as e:  # noqa: BLE001
        raise StatementError("Couldn't read this PDF. If it is a scanned image, download the CSV or XLSX "
                             "statement from Paytm for Business instead.") from e
    return grid, lines


def sniff_format(data: bytes, filename: str | None) -> str:
    name = (filename or "").lower()
    if data[:4] == b"%PDF" or name.endswith(".pdf"):
        return "pdf"
    if data[:4] == b"PK\x03\x04" or name.endswith((".xlsx", ".xlsm")):
        return "xlsx"
    if data[:8] == b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" or name.endswith(".xls"):
        raise StatementError("Old .xls files aren't supported. Download the statement as XLSX or CSV.")
    return "csv"


# ------------------------------------------------------------------ rows -> txns
def _combine(d: date, t: time | None) -> datetime:
    return datetime.combine(d, t or time(12, 0), tzinfo=IST)


def rows_to_txns(grid: list[list], fmt: str) -> ParseResult:
    hit = find_header(grid)
    if not hit:
        raise StatementError("Couldn't find the date and amount columns. Upload the payments statement "
                             "downloaded from Paytm for Business (CSV, XLSX or PDF).")
    hi, cols = hit
    header = grid[hi]
    res = ParseResult(format=fmt, txns=[], rows_total=0,
                      columns={r: str(header[i]).strip() for r, i in cols.items()})
    skipped: Counter = Counter()

    def cell(row, role):
        i = cols.get(role)
        return row[i] if i is not None and i < len(row) else None

    for row in grid[hi + 1:]:
        if not any(str(c).strip() for c in row):
            continue
        if map_columns(row) == cols:  # a header repeated on every PDF page
            continue
        res.rows_total += 1
        raw_dt = cell(row, "datetime") if "datetime" in cols else cell(row, "date")
        d = parse_date(raw_dt)
        if d is None:
            skipped["no_date"] += 1  # totals / summary / blank lines
            continue
        t = parse_time(cell(row, "time")) if "time" in cols else parse_time(raw_dt)
        ok = status_ok(cell(row, "status")) if "status" in cols else None
        if ok is False or ("status" in cols and ok is None and _norm(cell(row, "status"))):
            skipped["not_successful"] += 1
            continue
        if "type" in cols and incoming(cell(row, "type")) is False:
            skipped["outgoing"] += 1
            continue
        amt = parse_amount(cell(row, "amount")) if "amount" in cols else None
        if amt is None and "credit" in cols:
            amt = parse_amount(cell(row, "credit"))
            if (amt is None or amt == 0) and "debit" in cols and parse_amount(cell(row, "debit")):
                skipped["outgoing"] += 1
                continue
        if amt is None:
            skipped["no_amount"] += 1
            continue
        if amt <= 0:
            skipped["outgoing" if amt < 0 else "zero"] += 1
            continue
        if amt > 10_000_000_00:  # > ₹1 crore in one payment: a total row or a parsing slip
            skipped["too_large"] += 1
            continue
        payer = cell(row, "payer")
        tid = cell(row, "txn_id")
        res.txns.append(Txn(ts=_combine(d, t), amount_paise=amt, payer=str(payer).strip() or None if payer else None,
                            txn_id=str(tid).strip() or None if tid else None))
    res.skipped = dict(skipped)
    return res


_LINE_AMOUNT = re.compile(r"(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)|(?<![\d:/\-.])(\d{1,3}(?:,\d{2,3})*\.\d{2}|\d+\.\d{2})"
                          r"(?![\d:/\-])", re.I)


def lines_to_txns(lines: list[str]) -> ParseResult:
    """Fallback for PDFs without table structure: one payment per text line with a date and an amount."""
    res = ParseResult(format="pdf", txns=[], rows_total=0, columns={"mode": "text lines"})
    skipped: Counter = Counter()
    for line in lines:
        d = parse_date(line)
        if d is None:
            continue
        amts = [m.group(1) or m.group(2) for m in _LINE_AMOUNT.finditer(line)]
        if not amts:
            continue
        res.rows_total += 1
        low = _norm(line)
        if any(w in low for w in FAILED) or incoming(line) is False and not any(w in low for w in SUCCESS):
            skipped["not_successful"] += 1
            continue
        amt = parse_amount(amts[0])
        if not amt or amt <= 0:
            skipped["no_amount"] += 1
            continue
        res.txns.append(Txn(ts=_combine(d, parse_time(line)), amount_paise=amt))
    res.skipped = dict(skipped)
    return res


def parse_statement(data: bytes, filename: str | None = None) -> ParseResult:
    if not data:
        raise StatementError("The file is empty.")
    fmt = sniff_format(data, filename)
    if fmt == "pdf":
        grid, lines = read_pdf(data)
        try:
            res = rows_to_txns(grid, "pdf") if grid else None
        except StatementError:
            res = None
        if res is None or not res.txns:
            res = lines_to_txns(lines)
    else:
        grid = read_xlsx(data) if fmt == "xlsx" else read_csv(data)
        res = rows_to_txns(grid, fmt)
    if not res.txns:
        raise StatementError("No successful payments found in this file. Check that it is the payments "
                             "statement from Paytm for Business.")
    return res
