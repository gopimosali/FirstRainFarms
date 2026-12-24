---
name: vendor-ledger-and-gst
description: Implement double-entry vendor_ledger_entries, 48h post-delivery & HUB_QC_PASSED export settlements, platform-owned FSSAI compliance, UTR payout batches, Indian GST HSN/CGST/SGST/IGST & zero-rated LUT export math, ECO TCS/TDS hooks, immutable PDF invoices, and GST Credit Notes.
---

# Skill: Vendor Payout Ledger & Indian GST Finance

## When to Use
Use when implementing vendor settlements, payout batches, FSSAI gating, GST tax calculation, invoice PDFs, credit notes, or finance CSV exports.

## Rules
1. **Seller of Record & Double-Entry Vendor Ledger:**
   - **First Rain Farms is the sole Seller of Record (`PRINCIPAL_INVENTORY` default):** Verified village producers supply under the First Rain Farms brand (preserving village origin & QR traceability) so unregistered farmers (`gstin IS NULL`) can legally supply pan-India and export orders under First Rain's single GSTIN (`CHECK (tax_model != 'MARKETPLACE_ECO' OR gstin IS NOT NULL)`).
   - Never store a mutable `vendors.balance` column. Payable balance is `COALESCE(SUM(amount_paise), 0)` in `vendor_ledger_entries`.
   - Guard settlement rows with `uq_vendor_ledger_settlement` (`(vendor_order_id, entry_type)`) so a `vendor_order` can never be credited twice.
   - Wait until `orders.has_active_dispute = FALSE` and either `settlement_eligible_at <= NOW()` + `return_claim_status IN ('NONE', 'REJECTED')` (domestic) or `vendor_orders.hub_qc_passed_at IS NOT NULL` (international exports) before posting `+ ORDER_CREDIT` (net of `vendor_discount_paise`, ignoring platform-funded coupons) and `- PLATFORM_COMMISSION` (plus `TCS_DEDUCTION`/`TDS_DEDUCTION` only if `tax_model = 'MARKETPLACE_ECO'`).
   - Before executing a payout batch (`POST /api/admin/payouts/execute`), lock the vendor row (`SELECT id FROM vendors WHERE id = $1 FOR UPDATE`), require `vendor_payout_batches.idempotency_key`, and block whenever `vendor_payout_accounts.bank_verified = FALSE`. Any bank/UPI edit by a vendor must flip `bank_verified = FALSE`.
2. **Platform FSSAI Ownership:**
   - First Rain Farms owns the platform-level FSSAI license in `/admin/settings` (`storefront_settings.platform_compliance`, with optional `products.fssai_license_no` override). Village farmers/groups do not require individual FSSAI licenses and are never gated at checkout by vendor FSSAI expiry; `cron.expiry_alerts` monitors First Rain Farms' own FSSAI renewal 30 days ahead.
3. **Indian GST Math (Exact Integer Paise):**
   - For GST-inclusive prices: `taxable = Math.round((lineTotal * 10000) / (10000 + gstRateBps))`, `gst = lineTotal - taxable`.
   - Compare origin state vs. shipping state:
     - Same state → `cgst = Math.floor(gst / 2)`, `sgst = gst - cgst`, `igst = 0` (exact even on odd paise).
     - Different state → `cgst = 0`, `sgst = 0`, `igst = gst`.
   - Apply composite supply GST to domestic shipping fees (highest item `gst_rate_bps` in the shipment, or `1800` bps standalone).
   - **Zero-Rated International Exports (LUT):** When `orders.is_export = TRUE`, set `cgst = 0`, `sgst = 0`, `igst = 0`, `shipping_tax_paise = 0`, and issue an `EXPORT_INVOICE` (`FRF-EXP/26-27/00001`) with `iec_code` + `lut_number` plus a Commercial Invoice & Packing List PDF in private R2.
4. **Immutable Gap-Free Tax Documents & International Claims:**
   - Assign gap-free sequential fiscal-year numbers via `fiscal_counters` (`FRF/26-27/00001`, `FRF-EXP/26-27/00001`) strictly inside post-payment invoicing (`order.post_payment`, never on unpaid checkouts). Never edit or delete an issued invoice; store PDFs in the private R2 bucket and record in `invoices_and_credit_notes`.
   - On any partial or full refund after invoicing, insert an idempotent `refunds` row (Razorpay→Wallet waterfall, tracking `refund_fx_variance_paise`) and generate a separate immutable **GST Credit Note** (`FRF-CN/26-27/00001`) referencing `original_invoice_id`.
   - Never air-reship standalone broken jars on international claims—resolve via partial refund, wallet credit, or next-order inclusion. Only post `REFUND_CLAWBACK` to `vendor_ledger_entries` when claim `fault_party = 'VENDOR'`.
5. **Reconciliation & Exports:** Provide CSV exports grouped by HSN code & GST rate (plus TCS/TDS registers) for Tally/Zoho Books.
