import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  renderOrderManagerUpdateEmail,
  renderOrderPlacedAwaitingPaymentEmail,
  renderOrderShippedEmail,
  renderVendorOrderAlertEmail,
} from '@/lib/email/templates';
import { resetEnvCacheForTests } from '@/lib/env';
import {
  DEFAULT_ORDER_NOTIFICATION_SETTINGS,
  orderNotificationSettingsSchema,
  parseEmailListInput,
} from '@/lib/settings/payment-links';

const sendEmailMock = vi.fn().mockResolvedValue({ sent: true, provider: 'microsoft' });
const putPrivateDocMock = vi.fn().mockResolvedValue(true);

vi.mock('next/server', () => ({
  after: vi.fn(),
}));

vi.mock('@/lib/notifications/mailer', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/notifications/mailer')>();
  return {
    ...actual,
    sendGuardedTransactionalEmail: (...args: unknown[]) => sendEmailMock(...args),
  };
});

vi.mock('@/lib/storage/r2', () => ({
  putPrivateDocumentBuffer: (...args: unknown[]) => putPrivateDocMock(...args),
}));

// Stateful mock DB queue for end-to-end dispatcher tests
const mockState = {
  claimedEvents: [] as Array<Record<string, unknown>>,
  orders: [] as Array<Record<string, unknown>>,
  orderItems: [] as Array<Record<string, unknown>>,
  invoices: [] as Array<Record<string, unknown>>,
  shipments: [] as Array<Record<string, unknown>>,
  vendorOrderRows: [] as Array<{
    vendorOrder: Record<string, unknown>;
    vendor: Record<string, unknown>;
  }>,
  staffRows: [] as Array<{ email: string | null; emailIsSynthetic: boolean }>,
  vendorUserRows: [] as Array<{ vendorId: string; email: string | null; emailIsSynthetic: boolean }>,
  updates: [] as Array<{ table: unknown; values: Record<string, unknown> }>,
};

function createSelectChain(table: unknown) {
  let activeTable = table;
  let joinedVendor = false;
  let joinedPerm = false;
  const resolveRows = () => {
    if (activeTable === 'domain_outbox_events') return mockState.claimedEvents;
    if (activeTable === 'orders') return mockState.orders;
    if (activeTable === 'order_items') return mockState.orderItems;
    if (activeTable === 'invoices_and_credit_notes') return mockState.invoices;
    if (activeTable === 'shipments') return mockState.shipments;
    if (activeTable === 'vendor_orders' && joinedVendor) return mockState.vendorOrderRows;
    if (activeTable === 'users' && joinedPerm) return mockState.staffRows;
    if (activeTable === 'users') return mockState.vendorUserRows;
    return [];
  };

  const chain: Record<string, unknown> = {
    from: (t: unknown) => {
      activeTable = t;
      return chain;
    },
    innerJoin: (t: unknown) => {
      if (t === 'vendors') joinedVendor = true;
      if (t === 'permission_user') joinedPerm = true;
      return chain;
    },
    where: () => chain,
    orderBy: () => chain,
    limit: () => chain,
    for: () => Promise.resolve(resolveRows()),
    then: (onFulfilled: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) =>
      Promise.resolve(resolveRows()).then(onFulfilled, onRejected),
  };
  return chain;
}

interface MockDb {
  select: () => Record<string, unknown>;
  selectDistinct: () => Record<string, unknown>;
  update: (table: unknown) => {
    set: (values: Record<string, unknown>) => { where: () => Promise<unknown[]> };
  };
  transaction: (fn: (tx: MockDb) => Promise<unknown>) => Promise<unknown>;
}

const mockDb: MockDb = {
  select: () => createSelectChain(null),
  selectDistinct: () => createSelectChain(null),
  update: (table: unknown) => ({
    set: (values: Record<string, unknown>) => ({
      where: async () => {
        mockState.updates.push({ table, values });
        return [];
      },
    }),
  }),
  transaction: async (fn: (tx: MockDb) => Promise<unknown>) => fn(mockDb),
};

vi.mock('@/lib/db', () => ({
  getDb: () => mockDb,
  schema: {
    domainOutboxEvents: 'domain_outbox_events',
    orders: 'orders',
    orderItems: 'order_items',
    invoicesAndCreditNotes: 'invoices_and_credit_notes',
    shipments: 'shipments',
    vendorOrders: 'vendor_orders',
    vendors: 'vendors',
    users: 'users',
    permissionUser: 'permission_user',
    storefrontSettings: 'storefront_settings',
  },
}));

vi.mock('@/lib/settings/storefront-settings', () => ({
  getPlatformComplianceSettingsUncached: vi.fn().mockResolvedValue({
    legal_name: 'First Rain Farms',
    fssai_license_no: '10126000000001',
    fssai_expires_at: '2028-01-01',
  }),
  getPaymentSupportSettingsUncached: vi.fn().mockResolvedValue({
    upi_id: 'firstrainfarms@okhdfcbank',
    upi_payee_name: 'First Rain Farms',
    whatsapp_number: '+919876543210',
    support_email: 'care@firstrainfarms.com',
    payment_note: 'Include your order number in UPI remarks.',
  }),
  getOrderNotificationSettingsUncached: vi.fn().mockResolvedValue({
    notify_order_managers: true,
    notify_vendors: true,
    notify_customer_on_manual_order: true,
    extra_manager_emails: ['founder@firstrainfarms.com'],
  }),
}));

import {
  buildOrderManagerRecipientList,
  buildOrderTrackUrl,
  deduplicateDeliverableEmails,
  dispatchPendingOutboxEvents,
  ORDER_MANAGER_EVENT_PERMISSIONS,
} from '@/lib/notifications/outbox-dispatcher';

describe('Order notification settings & recipient routing', () => {
  beforeEach(() => {
    resetEnvCacheForTests();
    vi.clearAllMocks();
  });

  it('parses and deduplicates comma/newline/semicolon-separated alert emails', () => {
    const parsed = parseEmailListInput(
      ' Orders@FirstRainFarms.com, dispatch@firstrainfarms.com;\norders@firstrainfarms.com  ',
    );
    expect(parsed).toEqual(['orders@firstrainfarms.com', 'dispatch@firstrainfarms.com']);

    const valid = orderNotificationSettingsSchema.safeParse({
      notify_order_managers: true,
      notify_vendors: true,
      notify_customer_on_manual_order: true,
      extra_manager_emails: parsed,
    });
    expect(valid.success).toBe(true);

    const invalid = orderNotificationSettingsSchema.safeParse({
      extra_manager_emails: ['not-an-email'],
    });
    expect(invalid.success).toBe(false);
  });

  it('deduplicates recipients and strips synthetic phone-only emails', () => {
    const clean = deduplicateDeliverableEmails([
      '919876543210@phone.firstrainfarms.internal',
      'ops@firstrainfarms.com',
      'OPS@FirstRainFarms.com',
      null,
      '',
      'manager@firstrainfarms.com',
    ]);
    expect(clean).toEqual(['ops@firstrainfarms.com', 'manager@firstrainfarms.com']);
  });

  it('merges platform staff, extra emails, and OPS_ALERT_EMAIL with fallback only when enabled', () => {
    const baseEnv = {
      NODE_ENV: 'test' as const,
      NEXT_PUBLIC_APP_URL: 'https://firstrainfarms.com',
      EMAIL_PROVIDER: 'auto' as const,
      OPS_ALERT_EMAIL: 'ops@firstrainfarms.com',
      MICROSOFT_MAIL_FROM: 'hello@firstrainfarms.com',
    };

    expect(
      buildOrderManagerRecipientList({
        staffEmails: ['manager@firstrainfarms.com', 'ops@firstrainfarms.com'],
        settings: {
          ...DEFAULT_ORDER_NOTIFICATION_SETTINGS,
          extra_manager_emails: ['dispatch@firstrainfarms.com'],
        },
        env: baseEnv,
      }),
    ).toEqual([
      'manager@firstrainfarms.com',
      'ops@firstrainfarms.com',
      'dispatch@firstrainfarms.com',
    ]);

    // When auto-notify is off, staff emails are excluded but explicit extra emails still work
    expect(
      buildOrderManagerRecipientList({
        staffEmails: ['manager@firstrainfarms.com'],
        settings: {
          ...DEFAULT_ORDER_NOTIFICATION_SETTINGS,
          notify_order_managers: false,
          extra_manager_emails: ['custom@firstrainfarms.com'],
        },
        env: { ...baseEnv, OPS_ALERT_EMAIL: undefined },
      }),
    ).toEqual(['custom@firstrainfarms.com']);

    // When auto-notify is on and no staff/extra/OPS_ALERT_EMAIL exist, falls back to default ops inbox
    expect(
      buildOrderManagerRecipientList({
        staffEmails: [],
        settings: DEFAULT_ORDER_NOTIFICATION_SETTINGS,
        env: { ...baseEnv, OPS_ALERT_EMAIL: undefined },
      }),
    ).toEqual(['hello@firstrainfarms.com']);
  });

  it('maps least-privilege permissions per lifecycle event', () => {
    expect(ORDER_MANAGER_EVENT_PERMISSIONS['order/manual_utr_submitted']).toEqual([
      'payments:verify',
    ]);
    expect(ORDER_MANAGER_EVENT_PERMISSIONS['order/paid']).toEqual([
      'orders:fulfill',
      'payments:verify',
    ]);
    expect(ORDER_MANAGER_EVENT_PERMISSIONS['shipment/dispatched']).toEqual([
      'orders:fulfill',
      'shipping:manage',
    ]);
    expect(ORDER_MANAGER_EVENT_PERMISSIONS['shipment/delivered']).toEqual([
      'orders:fulfill',
      'shipping:manage',
    ]);
    expect(ORDER_MANAGER_EVENT_PERMISSIONS['order/refund_completed']).toEqual([
      'payments:verify',
      'orders:refund',
    ]);
  });
});

describe('Order lifecycle email templates', () => {
  it('renders customer awaiting UPI payment email with UPI details and link', () => {
    const html = renderOrderPlacedAwaitingPaymentEmail({
      orderNumber: 'FRF-2026-000101',
      customerName: 'Asha',
      amountDuePaise: 74900,
      grandTotalPaise: 74900,
      upiId: 'firstrainfarms@okhdfcbank',
      upiPayeeName: 'First Rain Farms',
      paymentNote: 'Mention order number in remarks',
      items: [
        { title: 'Avakaya Mango Pickle', variant: '500g Glass Jar', quantity: 1, lineTotalPaise: 74900 },
      ],
      orderUrl: 'https://firstrainfarms.com/order-success/order-1',
      supportEmail: 'care@firstrainfarms.com',
    });

    expect(html).toContain('FRF-2026-000101');
    expect(html).toContain('firstrainfarms@okhdfcbank');
    expect(html).toContain('Avakaya Mango Pickle');
    expect(html).toContain('Complete UPI Payment');
    expect(html).toContain('I Have Paid');
  });

  it('renders customer shipped email for courier and local rider modes', () => {
    const courierHtml = renderOrderShippedEmail({
      orderNumber: 'FRF-2026-000102',
      customerName: 'Ravi',
      courierName: 'Blue Dart',
      awbCode: 'BD99887766',
      trackingUrl: 'https://bluedart.example/track/BD99887766',
      dispatchType: 'COURIER',
      items: [{ title: 'Wild Forest Honey', variant: '500g', quantity: 2 }],
      trackUrl: 'https://firstrainfarms.com/track-order?order=FRF-2026-000102',
      supportEmail: 'care@firstrainfarms.com',
    });
    expect(courierHtml).toContain('Blue Dart');
    expect(courierHtml).toContain('BD99887766');
    expect(courierHtml).toContain('Track Courier Live');

    const riderHtml = renderOrderShippedEmail({
      orderNumber: 'FRF-2026-000103',
      customerName: 'Meera',
      courierName: 'Ramesh (+919876543210)',
      awbCode: 'LOCAL-000103',
      dispatchType: 'LOCAL_RIDER',
      deliveryNote: 'Calling before arrival',
      items: [{ title: 'Fresh Gongura', variant: '250g', quantity: 1 }],
      trackUrl: 'https://firstrainfarms.com/track-order?order=FRF-2026-000103',
    });
    expect(riderHtml).toContain('Out for Delivery');
    expect(riderHtml).toContain('Calling before arrival');
  });

  it('renders internal order manager update email with escaped fields and MTO warning', () => {
    const html = renderOrderManagerUpdateEmail({
      stage: 'PAYMENT_CONFIRMED',
      orderNumber: 'FRF-2026-000104',
      customerName: 'Kiran <Test>',
      customerPhone: '+919988776655',
      customerEmail: 'kiran@example.com',
      destinationSummary: 'Hyderabad, Telangana, 500033, IN',
      grandTotalPaise: 129900,
      paymentStatus: 'PAID',
      fulfillmentStatus: 'UNFULFILLED',
      paymentMethod: 'MANUAL_UPI',
      paymentRef: 'UTR123456789012',
      invoiceNumber: 'FRF/26-27/0001',
      hasMadeToOrder: true,
      vendorSummary: 'Godavari Mahila Sangham',
      items: [
        {
          title: 'Sun-Dried Turmeric',
          variant: '250g',
          quantity: 2,
          lineTotalPaise: 129900,
          vendorName: 'Godavari Mahila Sangham',
          batchCode: 'TUR-2026-01',
        },
      ],
      adminOrderUrl: 'https://firstrainfarms.com/admin/orders/ord-104',
    });

    expect(html).toContain('FRF-2026-000104');
    expect(html).toContain('Kiran &lt;Test&gt;');
    expect(html).toContain('UTR123456789012');
    expect(html).toContain('Made-to-Order Fresh Harvest');
    expect(html).toContain('https://firstrainfarms.com/admin/orders/ord-104');
  });

  it('renders strictly scoped vendor order alert email', () => {
    const html = renderVendorOrderAlertEmail({
      stage: 'PAID_READY_TO_PREPARE',
      vendorBusinessName: 'Araku Valley Farmers Co-op',
      subOrderNumber: 'FRF-2026-000105-V1',
      orderNumber: 'FRF-2026-000105',
      fulfillmentMode: 'HUB_CONSOLIDATED',
      isExport: false,
      items: [
        {
          title: 'Shade-Grown Araku Coffee',
          variant: '250g Roast',
          quantity: 3,
          batchCode: 'ARK-01',
        },
      ],
      vendorOrderUrl: 'https://firstrainfarms.com/vendor/orders/vo-1',
      supportEmail: 'care@firstrainfarms.com',
    });

    expect(html).toContain('Araku Valley Farmers Co-op');
    expect(html).toContain('FRF-2026-000105-V1');
    expect(html).toContain('Shade-Grown Araku Coffee');
    expect(html).toContain('Open in Vendor Portal');
  });
});

describe('dispatchPendingOutboxEvents end-to-end routing', () => {
  beforeEach(() => {
    resetEnvCacheForTests();
    vi.clearAllMocks();
    mockState.claimedEvents = [];
    mockState.orders = [];
    mockState.orderItems = [];
    mockState.invoices = [];
    mockState.shipments = [];
    mockState.vendorOrderRows = [];
    mockState.staffRows = [];
    mockState.vendorUserRows = [];
    mockState.updates = [];
  });

  it('on order/paid notifies customer, order managers, and each vendor with strictly scoped items', async () => {
    const order = {
      id: 'ord-1',
      orderNumber: 'FRF-2026-000200',
      customerName: 'Sita',
      customerEmail: 'sita@example.com',
      customerPhoneE164: '+919000011111',
      shippingAddressJson: { city: 'Vijayawada', state: 'Andhra Pradesh', pincode: '520001' },
      destinationCountryCode: 'IN',
      isExport: false,
      subtotalPaise: 100000,
      discountPaise: 0,
      couponCodeSnapshot: null,
      shippingFeePaise: 0,
      walletUsedPaise: 0,
      grandTotalPaise: 100000,
      amountDuePaise: 0,
      paymentStatus: 'PAID',
      fulfillmentStatus: 'UNFULFILLED',
      paymentMethod: 'MANUAL_UPI',
      razorpayPaymentId: 'MANUAL:UTR999999999999',
    };

    mockState.claimedEvents = [
      {
        id: 'ev-paid-1',
        eventName: 'order/paid',
        aggregateType: 'ORDER',
        aggregateId: 'ord-1',
        payloadJson: { order_id: 'ord-1', utr_reference: 'UTR999999999999' },
        status: 'PENDING',
        attempts: 0,
      },
    ];
    mockState.orders = [order];
    mockState.invoices = [];
    mockState.orderItems = [
      {
        id: 'oi-1',
        orderId: 'ord-1',
        vendorOrderId: 'vo-a',
        productTitleSnapshot: 'Vendor A Mango Pickle',
        variantLabelSnapshot: '500g',
        quantity: 1,
        lineTotalPaise: 50000,
        vendorNameSnapshot: 'Farm A',
        batchCodeSnapshot: 'BATCH-A',
        isMadeToOrder: false,
        madeToOrderDispatchBySnapshot: null,
      },
      {
        id: 'oi-2',
        orderId: 'ord-1',
        vendorOrderId: 'vo-b',
        productTitleSnapshot: 'Vendor B Forest Honey',
        variantLabelSnapshot: '500g',
        quantity: 1,
        lineTotalPaise: 50000,
        vendorNameSnapshot: 'Farm B',
        batchCodeSnapshot: 'BATCH-B',
        isMadeToOrder: false,
        madeToOrderDispatchBySnapshot: null,
      },
    ];
    mockState.staffRows = [
      { email: 'orders-mgr@firstrainfarms.com', emailIsSynthetic: false },
      { email: '919999999999@phone.firstrainfarms.internal', emailIsSynthetic: true },
    ];
    mockState.vendorOrderRows = [
      {
        vendorOrder: {
          id: 'vo-a',
          orderId: 'ord-1',
          vendorId: 'v-a',
          subOrderNumber: 'FRF-2026-000200-V1',
          fulfillmentMode: 'HUB_CONSOLIDATED',
        },
        vendor: { id: 'v-a', businessName: 'Farm A', contactEmail: 'farma@example.com' },
      },
      {
        vendorOrder: {
          id: 'vo-b',
          orderId: 'ord-1',
          vendorId: 'v-b',
          subOrderNumber: 'FRF-2026-000200-V2',
          fulfillmentMode: 'VENDOR_DIRECT',
        },
        vendor: { id: 'v-b', businessName: 'Farm B', contactEmail: 'farmb@example.com' },
      },
    ];

    const res = await dispatchPendingOutboxEvents({ limit: 10 });
    expect(res).toEqual({ dispatched: 1, claimed: 1 });

    // 1 customer + 1 manager group + 2 isolated vendor emails = 4 sends
    expect(sendEmailMock).toHaveBeenCalledTimes(4);

    // Customer confirmation
    expect(sendEmailMock.mock.calls[0]![0]).toMatchObject({
      to: 'sita@example.com',
      templateKey: 'order_confirmed',
    });

    // Order manager notification (auto-discovered staff + extra_manager_emails)
    expect(sendEmailMock.mock.calls[1]![0]).toMatchObject({
      to: 'orders-mgr@firstrainfarms.com',
      cc: ['founder@firstrainfarms.com'],
      templateKey: 'manager_payment_confirmed',
    });

    // Vendor A email ONLY contains Farm A's item, never Farm B's item
    const vendorACall = sendEmailMock.mock.calls[2]![0] as { to: string; html: string };
    expect(vendorACall.to).toBe('farma@example.com');
    expect(vendorACall.html).toContain('Vendor A Mango Pickle');
    expect(vendorACall.html).not.toContain('Vendor B Forest Honey');

    // Vendor B email ONLY contains Farm B's item, never Farm A's item
    const vendorBCall = sendEmailMock.mock.calls[3]![0] as { to: string; html: string };
    expect(vendorBCall.to).toBe('farmb@example.com');
    expect(vendorBCall.html).toContain('Vendor B Forest Honey');
    expect(vendorBCall.html).not.toContain('Vendor A Mango Pickle');

    // Outbox event marked DISPATCHED
    expect(
      mockState.updates.some(
        (u) => u.table === 'domain_outbox_events' && u.values.status === 'DISPATCHED',
      ),
    ).toBe(true);
  });

  it('on shipment/dispatched notifies customer and order managers with tracking details', async () => {
    mockState.claimedEvents = [
      {
        id: 'ev-ship-1',
        eventName: 'shipment/dispatched',
        aggregateType: 'ORDER',
        aggregateId: 'ord-2',
        payloadJson: {
          order_id: 'ord-2',
          dispatch_type: 'COURIER',
          courier_name: 'DTDC',
          awb_code: 'DTDC776655',
          tracking_url: 'https://dtdc.example/DTDC776655',
        },
        status: 'PENDING',
        attempts: 0,
      },
    ];
    mockState.orders = [
      {
        id: 'ord-2',
        orderNumber: 'FRF-2026-000201',
        customerName: 'Vikram',
        customerEmail: 'vikram@example.com',
        customerPhoneE164: '+919111122222',
        shippingAddressJson: { city: 'Bengaluru', state: 'Karnataka', pincode: '560001' },
        destinationCountryCode: 'IN',
        isExport: false,
        grandTotalPaise: 65000,
        amountDuePaise: 0,
        paymentStatus: 'PAID',
        fulfillmentStatus: 'SHIPPED',
        paymentMethod: 'MANUAL_UPI',
        razorpayPaymentId: null,
      },
    ];
    mockState.orderItems = [
      {
        id: 'oi-3',
        orderId: 'ord-2',
        vendorOrderId: 'vo-3',
        productTitleSnapshot: 'Millet Laddu',
        variantLabelSnapshot: '400g',
        quantity: 1,
        lineTotalPaise: 65000,
        vendorNameSnapshot: 'Anantapur Farmers',
        batchCodeSnapshot: 'MIL-01',
        isMadeToOrder: false,
        madeToOrderDispatchBySnapshot: null,
      },
    ];
    mockState.staffRows = [{ email: 'dispatch@firstrainfarms.com', emailIsSynthetic: false }];

    const res = await dispatchPendingOutboxEvents({ limit: 10 });
    expect(res).toEqual({ dispatched: 1, claimed: 1 });
    expect(sendEmailMock).toHaveBeenCalledTimes(2);
    expect(sendEmailMock.mock.calls[0]![0]).toMatchObject({
      to: 'vikram@example.com',
      templateKey: 'shipment_dispatched',
    });
    expect(sendEmailMock.mock.calls[1]![0]).toMatchObject({
      to: 'dispatch@firstrainfarms.com',
      cc: ['founder@firstrainfarms.com'],
      templateKey: 'manager_order_shipped',
    });
  });

  it('on order/manual_utr_submitted alerts payment verifiers without emailing customer', async () => {
    mockState.claimedEvents = [
      {
        id: 'ev-utr-1',
        eventName: 'order/manual_utr_submitted',
        aggregateType: 'ORDER',
        aggregateId: 'ord-3',
        payloadJson: { order_id: 'ord-3', utr_reference: '412345678901' },
        status: 'PENDING',
        attempts: 0,
      },
    ];
    mockState.orders = [
      {
        id: 'ord-3',
        orderNumber: 'FRF-2026-000202',
        customerName: 'Lakshmi',
        customerEmail: 'lakshmi@example.com',
        customerPhoneE164: '+919222233333',
        shippingAddressJson: { city: 'Guntur', state: 'Andhra Pradesh', pincode: '522001' },
        destinationCountryCode: 'IN',
        isExport: false,
        grandTotalPaise: 45000,
        amountDuePaise: 45000,
        paymentStatus: 'PENDING',
        fulfillmentStatus: 'UNFULFILLED',
        paymentMethod: 'MANUAL_UPI',
        razorpayPaymentId: null,
      },
    ];
    mockState.orderItems = [];
    mockState.staffRows = [{ email: 'finance@firstrainfarms.com', emailIsSynthetic: false }];

    const res = await dispatchPendingOutboxEvents({ limit: 10 });
    expect(res).toEqual({ dispatched: 1, claimed: 1 });
    expect(sendEmailMock).toHaveBeenCalledTimes(1);
    expect(sendEmailMock.mock.calls[0]![0]).toMatchObject({
      to: 'finance@firstrainfarms.com',
      cc: ['founder@firstrainfarms.com'],
      templateKey: 'manager_manual_utr_submitted',
    });
    expect((sendEmailMock.mock.calls[0]![0] as { html: string }).html).toContain('412345678901');
  });

  it('on 1-tap I Have Paid without UTR alerts payment verifiers with Verify UPI heading', async () => {
    mockState.claimedEvents = [
      {
        id: 'ev-paid-tap-1',
        eventName: 'order/manual_utr_submitted',
        aggregateType: 'ORDER',
        aggregateId: 'ord-3',
        payloadJson: { order_id: 'ord-3', marked_paid: true, payment_channel: 'MANUAL_UPI' },
        status: 'PENDING',
        attempts: 0,
      },
    ];
    mockState.orders = [
      {
        id: 'ord-3',
        orderNumber: 'FRF-2026-000203',
        customerName: 'Lakshmi',
        customerEmail: 'lakshmi@example.com',
        customerPhoneE164: '+919222233333',
        shippingAddressJson: { city: 'Guntur', state: 'Andhra Pradesh', pincode: '522001' },
        destinationCountryCode: 'IN',
        isExport: false,
        grandTotalPaise: 45000,
        amountDuePaise: 45000,
        paymentStatus: 'PENDING',
        fulfillmentStatus: 'UNFULFILLED',
        paymentMethod: 'MANUAL_UPI',
        razorpayPaymentId: null,
        attributionJson: { manual_payment_marked_paid: true },
      },
    ];
    mockState.orderItems = [];
    mockState.staffRows = [{ email: 'finance@firstrainfarms.com', emailIsSynthetic: false }];

    const res = await dispatchPendingOutboxEvents({ limit: 10 });
    expect(res).toEqual({ dispatched: 1, claimed: 1 });
    expect(sendEmailMock).toHaveBeenCalledTimes(1);
    const html = (sendEmailMock.mock.calls[0]![0] as { html: string }).html;
    expect(html).toContain('Customer Clicked &quot;I Have Paid&quot; (UPI)');
    expect(html).toContain('FRF-2026-000203');
  });

  it('skips stale 1-tap I Have Paid alert if customer already clicked Reset to Pay before dispatch', async () => {
    mockState.claimedEvents = [
      {
        id: 'ev-paid-tap-reset',
        eventName: 'order/manual_utr_submitted',
        aggregateType: 'ORDER',
        aggregateId: 'ord-reset',
        payloadJson: { order_id: 'ord-reset', marked_paid: true, payment_channel: 'MANUAL_UPI' },
        status: 'PENDING',
        attempts: 0,
      },
    ];
    mockState.orders = [
      {
        id: 'ord-reset',
        orderNumber: 'FRF-2026-000204',
        customerName: 'Lakshmi',
        customerEmail: 'lakshmi@example.com',
        customerPhoneE164: '+919222233333',
        shippingAddressJson: { city: 'Guntur', state: 'Andhra Pradesh', pincode: '522001' },
        destinationCountryCode: 'IN',
        isExport: false,
        grandTotalPaise: 45000,
        amountDuePaise: 45000,
        paymentStatus: 'PENDING',
        fulfillmentStatus: 'UNFULFILLED',
        paymentMethod: 'MANUAL_UPI',
        razorpayPaymentId: null,
        attributionJson: {},
      },
    ];
    mockState.orderItems = [];
    mockState.staffRows = [{ email: 'finance@firstrainfarms.com', emailIsSynthetic: false }];

    const res = await dispatchPendingOutboxEvents({ limit: 10 });
    expect(res).toEqual({ dispatched: 1, claimed: 1 });
    expect(sendEmailMock).not.toHaveBeenCalled();
  });

  it('flags URGENT bank check in manager email when an expired/cancelled order had been marked paid', async () => {
    mockState.claimedEvents = [
      {
        id: 'ev-cancel-marked-paid',
        eventName: 'order/cancelled',
        aggregateType: 'ORDER',
        aggregateId: 'ord-exp-paid',
        payloadJson: {
          order_id: 'ord-exp-paid',
          reason: '24-hour UPI payment reservation window expired',
          expired_automatically: true,
          marked_paid: true,
        },
        status: 'PENDING',
        attempts: 0,
      },
    ];
    mockState.orders = [
      {
        id: 'ord-exp-paid',
        orderNumber: 'FRF-2026-000205',
        customerName: 'Ramesh',
        customerEmail: 'ramesh@example.com',
        customerPhoneE164: '+919333344444',
        shippingAddressJson: { city: 'Vijayawada', state: 'Andhra Pradesh', pincode: '520001' },
        destinationCountryCode: 'IN',
        isExport: false,
        grandTotalPaise: 50000,
        walletUsedPaise: 10000,
        amountDuePaise: 40000,
        paymentStatus: 'EXPIRED',
        fulfillmentStatus: 'CANCELLED',
        paymentMethod: 'MANUAL_UPI',
        razorpayPaymentId: null,
        attributionJson: { manual_payment_marked_paid: true },
      },
    ];
    mockState.orderItems = [];
    mockState.staffRows = [{ email: 'ops@firstrainfarms.com', emailIsSynthetic: false }];

    const res = await dispatchPendingOutboxEvents({ limit: 10 });
    expect(res).toEqual({ dispatched: 1, claimed: 1 });
    const managerCall = sendEmailMock.mock.calls.find(
      (c) => (c[0] as { templateKey: string }).templateKey === 'manager_order_cancelled',
    );
    expect(managerCall).toBeDefined();
    const html = (managerCall![0] as { html: string }).html;
    expect(html).toContain('URGENT: Customer had clicked &quot;I Have Paid&quot; (UPI)');
    expect(html).toContain('₹400');
  });

  it('builds /track?order_number=... links and strips unsafe javascript: tracking URLs', () => {
    expect(buildOrderTrackUrl('https://firstrainfarms.com/', 'FRF-2026-000300')).toBe(
      'https://firstrainfarms.com/track?order_number=FRF-2026-000300',
    );

    const html = renderOrderShippedEmail({
      orderNumber: 'FRF-2026-000300',
      customerName: 'Ananya',
      courierName: 'India Post',
      awbCode: 'IP123456',
      trackingUrl: 'javascript:alert(1)',
      items: [{ title: 'Jaggery', variant: '500g', quantity: 1 }],
      trackUrl: 'https://firstrainfarms.com/track?order_number=FRF-2026-000300',
    });

    expect(html).not.toContain('javascript:');
    expect(html).toContain('https://firstrainfarms.com/track?order_number=FRF-2026-000300');
    expect(html).toContain('Track Your Order');
  });

  it('retries transient email provider failures without duplicating already-sent targets', async () => {
    const order = {
      id: 'ord-retry',
      orderNumber: 'FRF-2026-000301',
      customerName: 'Dev',
      customerEmail: 'dev@example.com',
      customerPhoneE164: '+919333344444',
      shippingAddressJson: { city: 'Pune', state: 'Maharashtra', pincode: '411001' },
      destinationCountryCode: 'IN',
      isExport: false,
      subtotalPaise: 50000,
      discountPaise: 0,
      couponCodeSnapshot: null,
      shippingFeePaise: 0,
      walletUsedPaise: 0,
      grandTotalPaise: 50000,
      amountDuePaise: 0,
      paymentStatus: 'PAID',
      fulfillmentStatus: 'UNFULFILLED',
      paymentMethod: 'MANUAL_UPI',
      razorpayPaymentId: 'MANUAL:UTR555555555555',
    };

    mockState.orders = [order];
    mockState.orderItems = [
      {
        id: 'oi-r1',
        orderId: 'ord-retry',
        vendorOrderId: 'vo-r1',
        productTitleSnapshot: 'Ghee',
        variantLabelSnapshot: '500ml',
        quantity: 1,
        lineTotalPaise: 50000,
        vendorNameSnapshot: 'Goshala Farm',
        batchCodeSnapshot: 'GH-01',
        isMadeToOrder: false,
        madeToOrderDispatchBySnapshot: null,
      },
    ];
    mockState.staffRows = [{ email: 'mgr@firstrainfarms.com', emailIsSynthetic: false }];
    mockState.vendorOrderRows = [
      {
        vendorOrder: {
          id: 'vo-r1',
          orderId: 'ord-retry',
          vendorId: 'v-r1',
          subOrderNumber: 'FRF-2026-000301-V1',
          fulfillmentMode: 'HUB_CONSOLIDATED',
        },
        vendor: { id: 'v-r1', businessName: 'Goshala Farm', contactEmail: 'goshala@example.com' },
      },
    ];
    mockState.claimedEvents = [
      {
        id: 'ev-retry-1',
        eventName: 'order/paid',
        aggregateType: 'ORDER',
        aggregateId: 'ord-retry',
        payloadJson: { order_id: 'ord-retry' },
        status: 'PENDING',
        attempts: 0,
      },
    ];

    // Attempt 1: customer succeeds, manager fails transiently, vendor succeeds
    sendEmailMock
      .mockResolvedValueOnce({ sent: true, provider: 'microsoft' })
      .mockResolvedValueOnce({ sent: false, provider: 'microsoft' })
      .mockResolvedValueOnce({ sent: true, provider: 'microsoft' });

    const attempt1 = await dispatchPendingOutboxEvents({ limit: 10 });
    expect(attempt1).toEqual({ dispatched: 0, claimed: 1 });
    const retryUpdate = mockState.updates.find(
      (u) => u.table === 'domain_outbox_events' && u.values.status === 'PENDING',
    );
    expect(retryUpdate).toBeDefined();
    const persistedPayload = retryUpdate!.values.payloadJson as { _sent_keys: string[] };
    expect(persistedPayload._sent_keys).toContain('customer');
    expect(persistedPayload._sent_keys).toContain('vendor:vo-r1');
    expect(persistedPayload._sent_keys).not.toContain('managers');

    // Attempt 2: only the failed 'managers' step is retried — zero duplicate customer/vendor emails
    sendEmailMock.mockClear();
    sendEmailMock.mockResolvedValueOnce({ sent: true, provider: 'microsoft' });
    mockState.updates = [];
    mockState.claimedEvents = [
      {
        id: 'ev-retry-1',
        eventName: 'order/paid',
        aggregateType: 'ORDER',
        aggregateId: 'ord-retry',
        payloadJson: persistedPayload,
        status: 'PENDING',
        attempts: 1,
      },
    ];

    const attempt2 = await dispatchPendingOutboxEvents({ limit: 10 });
    expect(attempt2).toEqual({ dispatched: 1, claimed: 1 });
    expect(sendEmailMock).toHaveBeenCalledTimes(1);
    expect(sendEmailMock.mock.calls[0]![0]).toMatchObject({
      to: 'mgr@firstrainfarms.com',
      templateKey: 'manager_payment_confirmed',
    });
  });

  it('skips stale order/created and order/manual_utr_submitted events when order is already PAID', async () => {
    mockState.orders = [
      {
        id: 'ord-stale',
        orderNumber: 'FRF-2026-000302',
        customerName: 'Raju',
        customerEmail: 'raju@example.com',
        customerPhoneE164: '+919444455555',
        shippingAddressJson: { city: 'Nellore', state: 'Andhra Pradesh' },
        destinationCountryCode: 'IN',
        isExport: false,
        grandTotalPaise: 30000,
        amountDuePaise: 0,
        paymentStatus: 'PAID',
        fulfillmentStatus: 'UNFULFILLED',
        paymentMethod: 'MANUAL_UPI',
        razorpayPaymentId: 'MANUAL:UTR111111111111',
      },
    ];
    mockState.claimedEvents = [
      {
        id: 'ev-stale-1',
        eventName: 'order/created',
        aggregateType: 'ORDER',
        aggregateId: 'ord-stale',
        payloadJson: { order_id: 'ord-stale' },
        status: 'PENDING',
        attempts: 0,
      },
      {
        id: 'ev-stale-2',
        eventName: 'order/manual_utr_submitted',
        aggregateType: 'ORDER',
        aggregateId: 'ord-stale',
        payloadJson: { order_id: 'ord-stale', utr_reference: 'UTR111111111111' },
        status: 'PENDING',
        attempts: 0,
      },
    ];

    const res = await dispatchPendingOutboxEvents({ limit: 10 });
    expect(res).toEqual({ dispatched: 2, claimed: 2 });
    expect(sendEmailMock).not.toHaveBeenCalled();
  });

  it('handles partial multi-vendor delivery, cancelled orders with submitted UTR, and NDR/RTO exceptions', async () => {
    mockState.staffRows = [{ email: 'ops-team@firstrainfarms.com', emailIsSynthetic: false }];

    // 1. Partial multi-vendor delivery
    mockState.orders = [
      {
        id: 'ord-partial',
        orderNumber: 'FRF-2026-000303',
        customerName: 'Neha',
        customerEmail: 'neha@example.com',
        customerPhoneE164: '+919555566666',
        shippingAddressJson: { city: 'Chennai', state: 'Tamil Nadu', pincode: '600001' },
        destinationCountryCode: 'IN',
        isExport: false,
        grandTotalPaise: 90000,
        amountDuePaise: 0,
        paymentStatus: 'PAID',
        fulfillmentStatus: 'PARTIALLY_SHIPPED',
        paymentMethod: 'RAZORPAY',
        razorpayPaymentId: 'pay_123',
      },
    ];
    mockState.orderItems = [
      {
        id: 'oi-p1',
        orderId: 'ord-partial',
        vendorOrderId: 'vo-p1',
        productTitleSnapshot: 'Delivered Pickle',
        variantLabelSnapshot: '500g',
        quantity: 1,
        lineTotalPaise: 45000,
        vendorNameSnapshot: 'Farm 1',
        batchCodeSnapshot: 'P1',
        isMadeToOrder: false,
        madeToOrderDispatchBySnapshot: null,
      },
      {
        id: 'oi-p2',
        orderId: 'ord-partial',
        vendorOrderId: 'vo-p2',
        productTitleSnapshot: 'Pending Honey',
        variantLabelSnapshot: '500g',
        quantity: 1,
        lineTotalPaise: 45000,
        vendorNameSnapshot: 'Farm 2',
        batchCodeSnapshot: 'P2',
        isMadeToOrder: false,
        madeToOrderDispatchBySnapshot: null,
      },
    ];
    mockState.claimedEvents = [
      {
        id: 'ev-partial-del',
        eventName: 'shipment/delivered',
        aggregateType: 'ORDER',
        aggregateId: 'ord-partial',
        payloadJson: {
          order_id: 'ord-partial',
          vendor_order_id: 'vo-p1',
          all_delivered: false,
          awb: 'AWB-P1',
        },
        status: 'PENDING',
        attempts: 0,
      },
    ];

    await dispatchPendingOutboxEvents({ limit: 10 });
    const partialCustomerCall = sendEmailMock.mock.calls[0]![0] as { subject: string; html: string };
    expect(partialCustomerCall.subject).toContain('Part of Your Order Delivered');
    expect(partialCustomerCall.html).toContain('Delivered Pickle');
    expect(partialCustomerCall.html).not.toContain('Pending Honey');

    // 2. Cancelled manual UPI order where customer had submitted a UTR
    sendEmailMock.mockClear();
    mockState.orders = [
      {
        id: 'ord-cancel',
        orderNumber: 'FRF-2026-000304',
        customerName: 'Arjun',
        customerEmail: 'arjun@example.com',
        customerPhoneE164: '+919666677777',
        shippingAddressJson: { city: 'Hyd', state: 'Telangana' },
        destinationCountryCode: 'IN',
        isExport: false,
        grandTotalPaise: 50000,
        amountDuePaise: 50000,
        walletUsedPaise: 10000,
        paymentStatus: 'EXPIRED',
        fulfillmentStatus: 'CANCELLED',
        paymentMethod: 'MANUAL_UPI',
        razorpayPaymentId: null,
        attributionJson: { manual_utr_submitted: 'UTR777888999000' },
      },
    ];
    mockState.orderItems = [];
    mockState.claimedEvents = [
      {
        id: 'ev-cancel-1',
        eventName: 'order/cancelled',
        aggregateType: 'ORDER',
        aggregateId: 'ord-cancel',
        payloadJson: {
          order_id: 'ord-cancel',
          reason: '24-hour UPI payment reservation window expired',
          expired_automatically: true,
          submitted_utr: 'UTR777888999000',
        },
        status: 'PENDING',
        attempts: 0,
      },
    ];

    await dispatchPendingOutboxEvents({ limit: 10 });
    expect(sendEmailMock).toHaveBeenCalledTimes(2);
    expect((sendEmailMock.mock.calls[0]![0] as { html: string }).html).toContain('Wallet Credit Restored');
    expect((sendEmailMock.mock.calls[1]![0] as { html: string }).html).toContain('UTR777888999000');

    // 3. Shipment RTO_DELIVERED exception alerts order managers with never-auto-restock guardrail
    sendEmailMock.mockClear();
    mockState.claimedEvents = [
      {
        id: 'ev-rto-1',
        eventName: 'shipment/exception',
        aggregateType: 'ORDER',
        aggregateId: 'ord-cancel',
        payloadJson: {
          order_id: 'ord-cancel',
          status: 'RTO_DELIVERED',
          awb: 'AWB-RTO-9',
          courier_name: 'Delhivery',
          location: 'Hyderabad Hub',
          is_international: false,
        },
        status: 'PENDING',
        attempts: 0,
      },
    ];
    await dispatchPendingOutboxEvents({ limit: 10 });
    expect(sendEmailMock).toHaveBeenCalledTimes(1);
    expect((sendEmailMock.mock.calls[0]![0] as { html: string }).html).toContain(
      'NEVER auto-restock returned food packages',
    );
  });
});
