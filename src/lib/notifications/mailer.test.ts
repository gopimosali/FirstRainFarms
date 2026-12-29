import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderStaffInvitationEmail } from '@/lib/email/templates';
import { resetEnvCacheForTests } from '@/lib/env';
import {
  clearMicrosoftTokenCacheForTests,
  getMicrosoftGraphAccessToken,
  MicrosoftMailError,
  sendMicrosoftGraphMail,
} from '@/lib/notifications/microsoft-mail';

const insertValuesMock = vi.fn().mockResolvedValue(undefined);
const insertMock = vi.fn(() => ({ values: insertValuesMock }));

vi.mock('@/lib/db', () => ({
  getDb: () => ({ insert: insertMock }),
  schema: { notificationLogs: 'notification_logs' },
}));

import {
  getDefaultOpsInbox,
  resolveEmailProvider,
  sendGuardedTransactionalEmail,
} from '@/lib/notifications/mailer';

const SAMPLE_CONFIG = {
  tenantId: 'tenant-123',
  clientId: 'client-456',
  clientSecret: 'super-secret-value',
  fromEmail: 'hello@firstrainfarms.com',
};

describe('Microsoft Graph Mail module', () => {
  beforeEach(() => {
    clearMicrosoftTokenCacheForTests();
    resetEnvCacheForTests();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('acquires and caches an OAuth2 client_credentials token', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ access_token: 'tok-abc', expires_in: 3600 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const token1 = await getMicrosoftGraphAccessToken(SAMPLE_CONFIG, { fetchImpl: fetchMock });
    const token2 = await getMicrosoftGraphAccessToken(SAMPLE_CONFIG, { fetchImpl: fetchMock });

    expect(token1).toBe('tok-abc');
    expect(token2).toBe('tok-abc');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://login.microsoftonline.com/tenant-123/oauth2/v2.0/token');
    expect(String(init?.body)).toContain('grant_type=client_credentials');
    expect(String(init?.body)).toContain('scope=https%3A%2F%2Fgraph.microsoft.com%2F.default');
  });

  it('sends HTML mail with deduplicated recipients, replyTo, attachments, and saveToSentItems', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'tok-1', expires_in: 3600 }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(null, {
          status: 202,
          headers: { 'client-request-id': 'req-uuid-1', 'request-id': 'graph-req-1' },
        }),
      );

    const res = await sendMicrosoftGraphMail(
      SAMPLE_CONFIG,
      {
        to: 'customer@example.com',
        cc: ['customer@example.com', 'ops@firstrainfarms.com'],
        bcc: ['ops@firstrainfarms.com', 'audit@firstrainfarms.com'],
        replyTo: 'support@firstrainfarms.com',
        subject: 'Order Confirmed',
        html: '<p>Thank you</p>',
        attachments: [
          {
            name: 'invoice.pdf',
            contentType: 'application/pdf',
            contentBytes: Buffer.from('pdf-bytes').toString('base64'),
          },
        ],
        saveToSentItems: false,
      },
      { fetchImpl: fetchMock },
    );

    expect(res).toEqual({
      ok: true,
      messageId: 'req-uuid-1',
      requestId: 'graph-req-1',
      fromEmail: 'hello@firstrainfarms.com',
    });

    const [mailUrl, mailInit] = fetchMock.mock.calls[1]!;
    expect(mailUrl).toBe(
      'https://graph.microsoft.com/v1.0/users/hello%40firstrainfarms.com/sendMail',
    );
    const body = JSON.parse(String(mailInit?.body));
    expect(body.saveToSentItems).toBe(false);
    expect(body.message.from).toEqual({
      emailAddress: { address: 'hello@firstrainfarms.com' },
    });
    expect(body.message.toRecipients).toEqual([{ emailAddress: { address: 'customer@example.com' } }]);
    expect(body.message.ccRecipients).toEqual([{ emailAddress: { address: 'ops@firstrainfarms.com' } }]);
    expect(body.message.bccRecipients).toEqual([{ emailAddress: { address: 'audit@firstrainfarms.com' } }]);
    expect(body.message.replyTo).toEqual([{ emailAddress: { address: 'support@firstrainfarms.com' } }]);
    expect(body.message.attachments).toHaveLength(1);
    expect(body.message.attachments[0]['@odata.type']).toBe('#microsoft.graph.fileAttachment');
  });

  it('retries once with a fresh token if Graph returns 401 Unauthorized', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'stale-tok', expires_in: 3600 }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { code: 'InvalidAuthenticationToken', message: 'Expired' } }), {
          status: 401,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'fresh-tok', expires_in: 3600 }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(null, { status: 202, headers: { 'client-request-id': 'req-retry-ok' } }),
      );

    const res = await sendMicrosoftGraphMail(
      SAMPLE_CONFIG,
      { to: 'customer@example.com', subject: 'Retry Test', html: '<p>Hi</p>' },
      { fetchImpl: fetchMock },
    );

    expect(res.ok).toBe(true);
    expect(res.messageId).toBe('req-retry-ok');
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('throws MicrosoftMailError with Graph code when sendMail fails', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'tok-ok', expires_in: 3600 }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: { code: 'ErrorItemNotFound', message: 'Mailbox hello@firstrainfarms.com does not exist' },
          }),
          { status: 404 },
        ),
      );

    await expect(
      sendMicrosoftGraphMail(
        SAMPLE_CONFIG,
        { to: 'customer@example.com', subject: 'Test', html: '<p>Hi</p>' },
        { fetchImpl: fetchMock },
      ),
    ).rejects.toMatchObject({
      name: 'MicrosoftMailError',
      statusCode: 404,
      graphCode: 'ErrorItemNotFound',
    } satisfies Partial<MicrosoftMailError>);
  });
});

describe('sendGuardedTransactionalEmail & provider resolution', () => {
  beforeEach(() => {
    clearMicrosoftTokenCacheForTests();
    resetEnvCacheForTests();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('resolves provider cleanly across microsoft, resend, and auto modes', () => {
    const base = {
      NODE_ENV: 'test' as const,
      NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
      EMAIL_PROVIDER: 'auto' as const,
    };

    expect(resolveEmailProvider(base)).toMatchObject({
      provider: null,
      skipCode: 'EMAIL_PROVIDER_NOT_CONFIGURED',
    });

    expect(
      resolveEmailProvider({
        ...base,
        MICROSOFT_TENANT_ID: 't',
        MICROSOFT_CLIENT_ID: 'c',
        MICROSOFT_CLIENT_SECRET: 's',
        MICROSOFT_MAIL_FROM: 'hello@firstrainfarms.com',
        RESEND_API_KEY: 're_123',
      }),
    ).toEqual({ provider: 'microsoft' });

    expect(
      resolveEmailProvider({
        ...base,
        EMAIL_PROVIDER: 'resend',
        MICROSOFT_TENANT_ID: 't',
        MICROSOFT_CLIENT_ID: 'c',
        MICROSOFT_CLIENT_SECRET: 's',
        MICROSOFT_MAIL_FROM: 'hello@firstrainfarms.com',
        RESEND_API_KEY: 're_123',
      }),
    ).toEqual({ provider: 'resend' });

    expect(
      resolveEmailProvider({
        ...base,
        EMAIL_PROVIDER: 'microsoft',
        RESEND_API_KEY: 're_123',
      }),
    ).toMatchObject({ provider: null, skipCode: 'MICROSOFT_MAIL_NOT_CONFIGURED' });
  });

  it('extracts bare address in getDefaultOpsInbox', () => {
    expect(
      getDefaultOpsInbox({
        NODE_ENV: 'test',
        NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
        EMAIL_PROVIDER: 'auto',
        RESEND_FROM_EMAIL: 'First Rain Farms <orders@firstrainfarms.com>',
      }),
    ).toBe('orders@firstrainfarms.com');

    expect(
      getDefaultOpsInbox({
        NODE_ENV: 'test',
        NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
        EMAIL_PROVIDER: 'microsoft',
        MICROSOFT_MAIL_FROM: 'hello@firstrainfarms.com',
      }),
    ).toBe('hello@firstrainfarms.com');
  });

  it('skips synthetic Better Auth phone emails before touching network or DB', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const result = await sendGuardedTransactionalEmail({
      to: '919876543210@phone.firstrainfarms.internal',
      subject: 'Order Confirmed',
      html: '<p>Hello</p>',
      templateKey: 'order_confirmed',
    });

    expect(result).toEqual({ sent: false, skipped: 'SYNTHETIC_OR_MISSING_EMAIL' });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(insertMock).not.toHaveBeenCalled();
  });

  it('dispatches via Microsoft Graph and logs SENT with msgraph providerMsgId', async () => {
    vi.stubEnv('EMAIL_PROVIDER', 'microsoft');
    vi.stubEnv('MICROSOFT_TENANT_ID', 'tenant-1');
    vi.stubEnv('MICROSOFT_CLIENT_ID', 'client-1');
    vi.stubEnv('MICROSOFT_CLIENT_SECRET', 'secret-1');
    vi.stubEnv('MICROSOFT_MAIL_FROM', 'hello@firstrainfarms.com');
    resetEnvCacheForTests();

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'tok-live', expires_in: 3600 }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(null, { status: 202, headers: { 'client-request-id': 'abc-123' } }),
      );

    const result = await sendGuardedTransactionalEmail({
      to: 'buyer@example.com',
      cc: ['919999999999@phone.firstrainfarms.internal', 'partner@example.com'],
      replyTo: 'care@firstrainfarms.com',
      subject: 'Harvest Box Shipped',
      html: '<p>On the way</p>',
      templateKey: 'shipment_dispatched',
      referenceType: 'ORDER',
    });

    expect(result).toEqual({
      sent: true,
      provider: 'microsoft',
      providerMsgId: 'msgraph:abc-123',
    });
    expect(insertValuesMock).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: 'EMAIL',
        templateKey: 'shipment_dispatched',
        recipient: 'buyer@example.com (cc: partner@example.com)',
        providerMsgId: 'msgraph:abc-123',
        status: 'SENT',
        errorMessage: null,
      }),
    );
  });

  it('logs FAILED without throwing when Microsoft Graph rejects the send', async () => {
    vi.stubEnv('EMAIL_PROVIDER', 'microsoft');
    vi.stubEnv('MICROSOFT_TENANT_ID', 'tenant-1');
    vi.stubEnv('MICROSOFT_CLIENT_ID', 'client-1');
    vi.stubEnv('MICROSOFT_CLIENT_SECRET', 'secret-1');
    vi.stubEnv('MICROSOFT_MAIL_FROM', 'hello@firstrainfarms.com');
    resetEnvCacheForTests();

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'tok-live', expires_in: 3600 }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { code: 'AccessDenied', message: 'Denied' } }), {
          status: 403,
        }),
      );

    const result = await sendGuardedTransactionalEmail({
      to: 'buyer@example.com',
      subject: 'Test',
      html: '<p>Hi</p>',
      templateKey: 'test_email',
    });

    expect(result).toMatchObject({
      sent: false,
      provider: 'microsoft',
      errorMessage: expect.stringContaining('Denied'),
    });
    expect(insertValuesMock).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'FAILED',
        errorMessage: expect.stringContaining('Denied'),
      }),
    );
  });

  it('renders staff and vendor invitation emails with Google sign-in link and role metadata', () => {
    const staffHtml = renderStaffInvitationEmail({
      email: 'niharika12rangu@gmail.com',
      roleLabel: 'Order Manager',
      isVendor: false,
      permissionCount: 7,
      invitedByName: 'Gopi Mosali',
      expiresAtIso: '2027-01-05',
      acceptUrl: 'https://firstrainfarms.com/login?next=%2Fadmin',
      supportEmail: 'hello@firstrainfarms.com',
    });
    expect(staffHtml).toContain('niharika12rangu@gmail.com');
    expect(staffHtml).toContain('Order Manager');
    expect(staffHtml).toContain('7 permissions');
    expect(staffHtml).toContain('Continue with Google');
    expect(staffHtml).toContain('https://firstrainfarms.com/login?next=%2Fadmin');

    const vendorHtml = renderStaffInvitationEmail({
      email: 'farmer@gmail.com',
      roleLabel: 'Vendor (Own Data Scoped)',
      isVendor: true,
      vendorName: 'Ambaripet Village Farm',
      permissionCount: 5,
      invitedByName: 'Gopi Mosali',
      expiresAtIso: '2027-01-05',
      acceptUrl: 'https://firstrainfarms.com/login?next=%2Fvendor',
    });
    expect(vendorHtml).toContain('Producer Portal');
    expect(vendorHtml).toContain('Ambaripet Village Farm');
    expect(vendorHtml).toContain('https://firstrainfarms.com/login?next=%2Fvendor');
  });
});
