# Module 04: Inventory Ledger & Checkout Reservations

## 1. Three-Bucket Model

Never run blind `UPDATE stock = stock - 1`. Every `product_batches` row tracks:
- **`on_hand`:** Physical units currently in hub or vendor custody (`CHECK (on_hand >= 0)`).
- **`reserved`:** Units temporarily locked for active checkouts (15-minute TTL, `CHECK (reserved >= 0 AND reserved <= on_hand)`).
- **`available`:** PostgreSQL generated column `on_hand - reserved`.

Made-to-order capacity is separate from physical inventory. `made_to_order_windows` stores explicit per-variant capacity with `reserved` and `committed` counters; `made_to_order_reservations` tracks each order's held, committed, released, expired, fulfilled, or cancelled quantity. A capacity window is never replenished automatically.

---

## 2. Append-Only Inventory Ledger & Reservations Schema (PostgreSQL)

```sql
CREATE TABLE inventory_reservations (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id    UUID NOT NULL REFERENCES orders(id),
  batch_id    UUID NOT NULL REFERENCES product_batches(id),
  quantity    INTEGER NOT NULL CHECK (quantity > 0),
  status      TEXT NOT NULL DEFAULT 'HELD'
                CHECK (status IN ('HELD', 'COMMITTED', 'RELEASED', 'EXPIRED')),
  expires_at  TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_reservations_held_expiry
  ON inventory_reservations(expires_at)
  WHERE status = 'HELD';

CREATE TABLE inventory_movements (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id       UUID NOT NULL REFERENCES product_batches(id),
  delta_on_hand  INTEGER NOT NULL DEFAULT 0,
  delta_reserved INTEGER NOT NULL DEFAULT 0,
  reason_code    TEXT NOT NULL CHECK (reason_code IN (
                   'RESTOCK', 'RESERVE', 'RELEASE', 'SALE_COMMIT',
                   'RETURN_RESTOCK', 'DAMAGED_EXPIRED', 'MANUAL_ADJUST'
                 )),
  reference_type VARCHAR(40) NULL, -- 'ORDER', 'SHIPMENT', 'ADMIN_ADJUST'
  reference_id   UUID NULL,
  actor_user_id  UUID NULL REFERENCES users(id),
  note           VARCHAR(255) NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_inventory_movements_batch ON inventory_movements(batch_id, created_at DESC);
```

---

## 3. Atomic Concurrency Patterns (PostgreSQL)

### A. Reserving Stock at Checkout (Prevents Last-Unit Race Condition)
Execute inside a single PostgreSQL transaction (`db.transaction(...)`). To avoid deadlocks when a cart spans multiple batches, **always lock/update `product_batches` in ascending `id` order**:

```sql
UPDATE product_batches
SET reserved = reserved + $1
WHERE id = $2
  AND status = 'ACTIVE'
  AND expiry_date > CURRENT_DATE + ($3 * INTERVAL '1 day')
  AND (on_hand - reserved) >= $1
RETURNING id, on_hand, reserved;
```

Check `rows.length === 1`. If `0`, roll back the transaction and return `409 OUT_OF_STOCK` to the client. In the same transaction, insert `inventory_reservations` (`expires_at = NOW() + INTERVAL '15 minutes'`) and `inventory_movements` (`RESERVE`, `delta_reserved = +qty`).

### B. Committing Stock on Razorpay Webhook (`payment.captured`)
Inside the webhook transaction:
1. Mark `inventory_reservations.status = 'COMMITTED'` (`WHERE order_id = $1 AND status = 'HELD'`).
2. Update batch atomically:
   ```sql
   UPDATE product_batches
   SET on_hand = on_hand - $1,
       reserved = reserved - $1,
       status = CASE WHEN (on_hand - $1) = 0 THEN 'DEPLETED' ELSE status END
   WHERE id = $2;
   ```
3. Insert `inventory_movements` (`SALE_COMMIT`, `delta_on_hand = -qty`, `delta_reserved = -qty`).

### C. Releasing Expired Reservations & Held Wallet Credit (Cron Every 5 Minutes)
The Inngest cron `cron.release_reservations` executes in `LIMIT 50` batches inside a transaction using `FOR UPDATE SKIP LOCKED` so concurrent runs never double-release (skipping all DB writes on no-op ticks):
1. Select `orders` with `payment_status = 'PENDING'` whose `inventory_reservations` have `status = 'HELD' AND expires_at < NOW()`.
2. Mark those reservations `EXPIRED`, decrement `product_batches.reserved`, and insert `inventory_movements` (`RELEASE`, `delta_reserved = -qty`).
3. Mark parent `orders.payment_status = 'EXPIRED'` and child `vendor_orders.payment_status = 'EXPIRED'`.
4. **Wallet Reversal:** If `orders.wallet_used_paise > 0`, insert a matching `+wallet_used_paise` row (`entry_type = 'ORDER_REVERSAL'`) into `customer_wallet_entries` so the shopper's held store credit is immediately refunded.
5. **Coupon Counter Release:** If a limited-use coupon was redeemed on the expired order, delete/void its `promotion_redemptions` row and decrement `promotions.current_uses`.

### D. Made-to-Order Capacity

- At checkout, atomically increment an `OPEN` window's `reserved` count only when `capacity - reserved - committed >= requested_qty`; insert a `HELD` made-to-order reservation in the same transaction.
- On successful prepaid payment, move the quantity from `reserved` to `committed`. On pending payment expiry, failure, or compensating checkout failure, release the hold. Late payment recovery rechecks available capacity before committing.
- Vendor harvest recording creates the actual physical batch and inventory movements, assigns the batch snapshot to the order item, then marks the capacity reservation `FULFILLED`.
- On a full refund before harvest, mark a committed reservation `CANCELLED` and decrement its window's committed counter atomically. Completed/closed windows are not silently reopened; staff explicitly opens a new window. Harvested capacity is never restored.

---

## 4. Food-Safety Stock Rules

- **No Automatic RTO Restock:** Returned food or glass jars must never be auto-added back to `on_hand`. `OPS_STAFF` inspects physical packages and logs either `RETURN_RESTOCK` (unopened/intact) or `DAMAGED_EXPIRED`.
- **FEFO Ageing Alerts:** Daily Inngest cron (`cron.expiry_alerts`) marks any batch with `expiry_date <= CURRENT_DATE` as `EXPIRED` and flags batches expiring in `<30`, `30–60`, and `60–90` days in Admin & Vendor dashboards so clearance promotions can be triggered before spoilage.
