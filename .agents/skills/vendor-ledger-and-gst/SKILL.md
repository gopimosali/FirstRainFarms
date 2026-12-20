---
name: vendor-ledger-and-gst
description: Implement double-entry vendor_ledger_entries, 48h post-delivery settlement cron, FSSAI expiry gating, UTR payout batches, Indian GST HSN/CGST/SGST/IGST math (including odd-paisa & shipping GST), ECO TCS/TDS hooks, immutable PDF invoices, and GST Credit Notes.
---

# Skill: Vendor Payout Ledger & Indian GST Finance

## When to Use
Use when implementing vendor settlements, payout batches, FSSAI gating, GST tax calculation, invoice PDFs, credit notes, or finance CSV exports.

## Rules
1. **Double-Entry Vendor Ledger:**
   - Never store a mutable `vendors.balance` column. Payable balance is `COALESCE(SUM(amount_paise), 0)` in `vendor_ledger_entries`.
   - Wait until `settlement_eligible_at <= NOW()` and `return_claim_status IN ('NONE', 'REJECTED')` before posting `+ ORDER_CREDIT` (net of `vendor_discount_paise`, ignoring platform-funded coupons), `- PLATFORM_COMMISSION`, and any applicable `TCS_DEDUCTION` (50 bps Section 52 GST TCS) or `TDS_DEDUCTION` (10 bps Section 194-O TDS).
   - Block payouts whenever `vendor_payout_accounts.bank_verified = FALSE`. Any bank/UPI edit by a vendor must flip `bank_verified = FALSE`.
2. **FSSAI Compliance Gate:**
   - Automatically block new storefront checkouts for any vendor where `fssai_expires_at < CURRENT_DATE` while keeping existing `PAID` orders fulfillable/refundable by `OPS_STAFF`.
3. **Indian GST Math (Exact Integer Paise):**
   - For GST-inclusive prices: `taxable = Math.round((lineTotal * 10000) / (10000 + gstRateBps))`, `gst = lineTotal - taxable`.
   - Compare origin state vs. shipping state:
     - Same state → `cgst = Math.floor(gst / 2)`, `sgst = gst - cgst`, `igst = 0` (exact even on odd paise).
     - Different state → `cgst = 0`, `sgst = 0`, `igst = gst`.
   - Apply composite supply GST to shipping fees (highest item `gst_rate_bps` in the shipment, or `1800` bps standalone).
4. **Immutable Tax Documents:**
   - Assign race-free sequential fiscal-year numbers (`FRF/26-27/00001`). Never edit or delete an issued invoice; store PDFs in the private R2 bucket and record in `invoices_and_credit_notes`.
   - On any partial or full refund after invoicing, generate a separate immutable **GST Credit Note** (`FRF-CN/26-27/00001`) referencing `original_invoice_id`.
   - Only post `REFUND_CLAWBACK` to `vendor_ledger_entries` when claim `fault_party = 'VENDOR'`.
5. **Reconciliation & Exports:** Provide CSV exports grouped by HSN code & GST rate (plus TCS/TDS registers) for Tally/Zoho Books.
