# Module 13: Customer Wallet, Addresses, Reviews, Waitlists & Subscriptions

## 1. First Rain Wallet (Append-Only Store Credit Ledger)

Reuses the exact append-only ledger pattern from vendor payouts. Ideal for instant compensation on minor delivery delays or damaged jars (optionally adding a ₹25 goodwill bonus) to retain revenue and drive repeat purchases.

```sql
CREATE TABLE customer_wallet_entries (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        UUID NOT NULL REFERENCES users(id),
  entry_type     TEXT NOT NULL CHECK (entry_type IN (
                   'CLAIM_CREDIT', 'GOODWILL_BONUS', 'REFERRAL_REWARD',
                   'ORDER_REDEMPTION', 'ORDER_REVERSAL', 'EXPIRY'
                 )),
  amount_paise   BIGINT NOT NULL, -- Signed (+ credit, - debit)
  reference_type      VARCHAR(40) NULL,
  reference_id        UUID NULL,
  expires_at          TIMESTAMPTZ NULL, -- Always NULL for CLAIM_CREDIT / refund credits; optional for promo bonuses
  expiry_processed_at TIMESTAMPTZ NULL, -- Set by daily FIFO expiry job after posting matching -EXPIRY debit
  created_by          UUID NULL REFERENCES users(id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_wallet_entries_user ON customer_wallet_entries(user_id, created_at DESC);
```

- **Balance (CRITICAL — Never Filter Expired Rows in `SUM`):** A customer's wallet balance is **always** `COALESCE(SUM(amount_paise), 0)` across **ALL rows** for that `user_id`. Never filter `WHERE expires_at > NOW()` inside the balance query (otherwise spending a credit before expiry and then excluding that positive row after expiry produces a negative balance!).
- **FIFO Promotional Credit Expiry:** Refund/claim credits (`CLAIM_CREDIT`) never expire (`expires_at = NULL`). For expiring promotional or goodwill bonuses, a daily Inngest job (`cron.expire_wallet_promos`) computes the *unspent* portion of expired credit lots (FIFO), appends an explicit negative `EXPIRY` debit row, and sets `expiry_processed_at = NOW()` on the processed credit row.
- **Concurrency Safety:** Before redeeming wallet credit during checkout, execute `SELECT id FROM users WHERE id = $1 FOR UPDATE` inside the transaction so two concurrent tabs cannot double-spend the same balance.
- **Checkout Redemption & Expiry Reversal:** Apply wallet credit after coupons and before Razorpay charge (supports 100% wallet-paid ₹0 Razorpay orders). If a Razorpay payment expires (`cron.release_reservations`) or fails permanently, automatically post a matching `+wallet_used_paise` `ORDER_REVERSAL` row inside the expiry transaction.

---

## 2. Saved Customer Addresses

```sql
CREATE TABLE customer_addresses (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label           VARCHAR(40) NOT NULL DEFAULT 'Home', -- 'Home', 'Office', 'Parents'
  recipient_name  VARCHAR(150) NOT NULL,
  phone_e164      VARCHAR(20) NOT NULL,
  line1           VARCHAR(200) NOT NULL,
  line2           VARCHAR(200) NULL,
  landmark        VARCHAR(150) NULL,
  city            VARCHAR(100) NOT NULL,
  state           VARCHAR(100) NOT NULL,
  pincode         VARCHAR(10) NOT NULL,
  is_default      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_customer_addresses_user ON customer_addresses(user_id);
```

---

## 3. Verified-Purchase Reviews, Helpful Votes & Photo Proofs

```sql
CREATE TABLE product_reviews (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id           UUID NOT NULL REFERENCES products(id),
  user_id              UUID NOT NULL REFERENCES users(id),
  order_item_id        UUID UNIQUE NOT NULL REFERENCES order_items(id), -- Enforces 1 review per delivered purchase
  rating               SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title                VARCHAR(150) NULL,
  body                 TEXT NULL,
  photo_urls_json      JSONB NULL, -- Promoted public R2 CDN URLs
  photo_upload_ids_json JSONB NULL, -- Verified private quarantine upload IDs pending moderation
  reviewer_city        VARCHAR(100) NULL,
  helpful_count        INTEGER NOT NULL DEFAULT 0 CHECK (helpful_count >= 0),
  status               TEXT NOT NULL DEFAULT 'PENDING'
                         CHECK (status IN ('PENDING', 'PUBLISHED', 'HIDDEN')),
  vendor_reply         TEXT NULL,
  vendor_replied_at    TIMESTAMPTZ NULL,
  vendor_replied_by    UUID NULL REFERENCES users(id),
  moderated_by         UUID NULL REFERENCES users(id),
  moderated_at         TIMESTAMPTZ NULL,
  moderation_note      VARCHAR(300) NULL,
  edited_at            TIMESTAMPTZ NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE product_review_votes (
  review_id   UUID NOT NULL REFERENCES product_reviews(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (review_id, user_id)
);
```

- **Strict Verified-Purchase Gate (`src/lib/reviews/eligibility.ts`):** Only authenticated customers who own a `PAID` (or `PARTIALLY_REFUNDED`) order whose `vendor_order.fulfillment_status = 'DELIVERED'` (not `CANCELLED` or `RTO`) can submit a review for that specific `order_item_id`. Guest orders (`orders.user_id IS NULL`) match only after the shopper signs in with the verified Phone OTP or verified deliverable email used at checkout. Producers are blocked from reviewing their own village products (`SELF_REVIEW_FORBIDDEN`).
- **Moderation-First & Quarantined Review Photos:** New and edited reviews enter `PENDING` moderation. Optional customer photos (`purpose = 'review_photo'`, up to 3 JPEG/PNG/WebP images ≤ 5 MB) are uploaded to private R2 quarantine with magic-byte verification and promoted to the public CDN only when a platform moderator (`reviews:moderate`) publishes the review via `/admin/reviews`.
- **Vendor Producer Replies:** Village producers view published reviews for their own products on `/vendor/reviews` (`products:read`) and publish replies (`products:write`, strictly scoped to `products.vendor_id = vendorId`), without moderation or hide privileges.
- **Deduplicated Helpful Votes & Privacy:** Authenticated shoppers can toggle one helpful vote per published review (`product_review_votes` composite PK, cannot vote on own review). Public storefront pages format reviewer names safely (e.g., `"Priya S."`) and never expose emails or phone numbers.

---

## 4. Waitlists ("Notify Me") & Phase 3 Subscriptions

```sql
CREATE TABLE product_waitlists (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id  UUID NOT NULL REFERENCES product_variants(id),
  email       TEXT NULL,
  phone_e164  VARCHAR(20) NULL,
  notified_at TIMESTAMPTZ NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_waitlist_contact CHECK (email IS NOT NULL OR phone_e164 IS NOT NULL)
);

CREATE INDEX idx_waitlists_pending ON product_waitlists(variant_id) WHERE notified_at IS NULL;
```

- **`product_waitlists`:** Captures demand for sold-out seasonal items (e.g., summer mango pickle, fresh harvest turmeric) via phone (WhatsApp) or email, and auto-triggers a single back-in-stock alert when a new active batch is restocked.
- **Phase 3 Subscriptions (`subscriptions`):** Recurring cadence (`EVERY_30_DAYS`, `EVERY_45_DAYS`, `EVERY_60_DAYS`) for staples like A2 ghee and cold-pressed oils using Razorpay Subscriptions or one-tap WhatsApp UPI renewal links, with pause/skip/cancel self-service in `/account`.
