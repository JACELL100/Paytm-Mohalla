"""Realistic sample Paytm for Business payment statements for the stage demo (CSV and XLSX).

The numbers are generated (a kirana near Marol: weekday rhythm, salary week, festival days, rain, noise,
a few failed / pending / refunded payments, UPI-heavy), the layouts mimic the two common exports:

  CSV:  Date, Time, Transaction ID, Order ID, Customer VPA, Payment Mode, Amount (Rs.), Status, Settlement Date
  XLSX: three preamble rows (title, shop, period), then
        Date & Time (real Excel datetime), Payment ID, Received From, Amount (₹ text), Status, Mode

    python -m ml.samples.paytm_sample            # rewrites the two files next to this script
    python -m ml.samples.paytm_sample --end 2026-11-28 --days 60
"""

from __future__ import annotations

import argparse
import csv
import io
import random
import sys
from datetime import date, datetime, time, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

HERE = Path(__file__).resolve().parent
DEFAULT_END = date(2026, 11, 28)
WEEKDAY = [0.93, 0.95, 0.97, 0.98, 1.03, 1.10, 1.12]
HANDLES = ["ybl", "okaxis", "oksbi", "okhdfcbank", "paytm", "ibl", "axl", "upi"]
NAMES = ["Rahul", "Priya", "Amit", "Sneha", "Vikas", "Pooja", "Imran", "Neha", "Rohit", "Anjali", "Faisal",
         "Kiran", "Sagar", "Divya", "Manoj", "Ritu", "Joseph", "Swati", "Arjun", "Meera"]


def _fest(d: date) -> float:
    try:
        from ml.festivals import festivals_on

        return 1.35 if festivals_on(d) else 1.0
    except Exception:  # noqa: BLE001 - the generator also works without the ml package
        return 1.0


def generate(end: date = DEFAULT_END, days: int = 60, seed: int = 7, base_rupees: float = 9000,
             ticket_rupees: float = 140) -> list[dict]:
    """One dict per payment attempt (including failed ones), oldest first."""
    rng = random.Random(seed)
    payers = [f"{rng.randint(70, 99)}{rng.randint(10_000_000, 99_999_999)}@{rng.choice(HANDLES)}" for _ in range(260)]
    names = {p: f"{rng.choice(NAMES)} {chr(65 + rng.randint(0, 25))}." for p in payers}
    regulars = payers[:60]
    out = []
    n = 0
    for k in range(days):
        d = end - timedelta(days=days - 1 - k)
        level = base_rupees * WEEKDAY[d.weekday()] * (1.12 if d.day <= 7 else 1.0) * _fest(d)
        level *= rng.lognormvariate(0, 0.12) * (0.75 if rng.random() < 0.06 else 1.0)  # rainy / slow days
        target = level * 100
        total = 0
        while total < target:
            amt = max(10, int(rng.lognormvariate(0, 0.75) * ticket_rupees * 0.75))
            amt = amt if rng.random() < 0.35 else int(round(amt / 10) * 10) or 10
            hour = min(22, max(7, int(rng.gauss(13, 4.2) if rng.random() < 0.6 else rng.gauss(19, 1.6))))
            ts = datetime.combine(d, time(hour, rng.randint(0, 59), rng.randint(0, 59)))
            r = rng.random()
            status = "SUCCESS" if r < 0.955 else "FAILED" if r < 0.98 else "PENDING" if r < 0.99 else "REFUNDED"
            payer = rng.choice(regulars) if rng.random() < 0.45 else rng.choice(payers)
            mode = "UPI" if rng.random() < 0.92 else rng.choice(["Paytm Wallet", "Debit Card", "Credit Card"])
            n += 1
            out.append({"ts": ts, "amount_paise": amt * 100 + (rng.choice([0, 0, 0, 50]) if amt < 100 else 0),
                        "status": status, "payer": payer, "name": names[payer], "mode": mode,
                        "txn_id": f"T{d:%y%m%d}{n:07d}", "order_id": f"MOH{rng.randint(10**11, 10**12 - 1)}",
                        "settled": d + timedelta(days=1)})
            if status == "SUCCESS":
                total += out[-1]["amount_paise"]
    out.sort(key=lambda x: x["ts"])
    return out


def _rs(paise: int) -> str:
    return f"{paise / 100:.2f}"


def _inr_text(paise: int) -> str:
    r = paise // 100
    s = str(r)
    if len(s) > 3:
        head, tail = s[:-3], s[-3:]
        parts = []
        while len(head) > 2:
            parts.insert(0, head[-2:])
            head = head[:-2]
        s = ",".join(([head] if head else []) + parts) + "," + tail
    return f"₹{s}.{paise % 100:02d}"


def csv_bytes(rows: list[dict]) -> bytes:
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\r\n")
    w.writerow(["Date", "Time", "Transaction ID", "Order ID", "Customer VPA", "Payment Mode", "Amount (Rs.)",
                "Status", "Settlement Date"])
    for r in rows:
        w.writerow([r["ts"].strftime("%d/%m/%Y"), r["ts"].strftime("%I:%M:%S %p"), r["txn_id"], r["order_id"],
                    r["payer"], r["mode"], _rs(r["amount_paise"]), r["status"],
                    r["settled"].strftime("%d/%m/%Y") if r["status"] == "SUCCESS" else ""])
    return ("﻿" + buf.getvalue()).encode("utf-8")  # BOM so Excel opens ₹ / Hindi correctly


def xlsx_bytes(rows: list[dict], shop: str = "TEST Sample Kirana Store") -> bytes:
    from openpyxl import Workbook
    from openpyxl.styles import Font

    wb = Workbook()
    ws = wb.active
    ws.title = "Payments"
    start, end = rows[0]["ts"].date(), rows[-1]["ts"].date()
    ws.append(["Paytm for Business - Payments Statement"])
    ws["A1"].font = Font(bold=True, size=13)
    ws.append([f"Merchant: {shop}"])
    ws.append([f"Period: {start:%d %b %Y} to {end:%d %b %Y}"])
    ws.append([])
    ws.append(["Date & Time", "Payment ID", "Received From", "Amount", "Status", "Mode"])
    for c in ws[5]:
        c.font = Font(bold=True)
    for r in rows:
        ws.append([r["ts"], r["txn_id"], r["name"], _inr_text(r["amount_paise"]),
                   {"SUCCESS": "Success", "FAILED": "Failed", "PENDING": "Pending", "REFUNDED": "Refunded"}[r["status"]],
                   r["mode"]])
        ws.cell(ws.max_row, 1).number_format = "dd-mm-yyyy hh:mm"
    for col, width in zip("ABCDEF", (18, 18, 16, 12, 10, 14)):
        ws.column_dimensions[col].width = width
    ok = [r for r in rows if r["status"] == "SUCCESS"]
    ws.append([])
    ws.append(["Total received", "", "", _inr_text(sum(r["amount_paise"] for r in ok)), f"{len(ok)} payments", ""])
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--end", default=DEFAULT_END.isoformat())
    ap.add_argument("--days", type=int, default=60)
    a = ap.parse_args()
    rows = generate(date.fromisoformat(a.end), a.days)
    (HERE / "paytm_statement_sample.csv").write_bytes(csv_bytes(rows))
    (HERE / "paytm_statement_sample.xlsx").write_bytes(xlsx_bytes(rows))
    ok = [r for r in rows if r["status"] == "SUCCESS"]
    print(f"{len(rows)} payments ({len(ok)} successful, ₹{sum(r['amount_paise'] for r in ok) / 100:,.0f}) "
          f"{rows[0]['ts']:%d %b} .. {rows[-1]['ts']:%d %b %Y} -> {HERE}")


if __name__ == "__main__":
    main()
