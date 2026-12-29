'use server';

import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { revalidatePath, revalidateTag } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { ALL_PERMISSIONS, ROLE_TEMPLATES, validatePermissions } from '@/lib/auth/permissions';
import { isRazorpayConfigured } from '@/lib/checkout/engine';
import { schema } from '@/lib/db';
import { renderStaffInvitationEmail } from '@/lib/email/templates';
import { getEnv } from '@/lib/env';
import { sendGuardedTransactionalEmail } from '@/lib/notifications/mailer';
import { executeGuardedMutation } from '@/lib/server/action-wrapper';
import {
  ANNOUNCEMENT_BAR_SETTINGS_KEY,
  announcementBarSettingsSchema,
  getPaymentSupportSettingsUncached,
  ORDER_NOTIFICATION_SETTINGS_KEY,
  orderNotificationSettingsSchema,
  parseEmailListInput,
  PAYMENT_SUPPORT_SETTINGS_KEY,
  paymentSupportSettingsSchema,
  PLATFORM_COMPLIANCE_SETTINGS_KEY,
  platformComplianceSettingsSchema,
} from '@/lib/settings/storefront-settings';

const approveProductSchema = z.object({
  product_id: z.string().uuid(),
  next_status: z.enum(['DRAFT', 'APPROVED', 'REJECTED', 'ARCHIVED']),
});

export async function updateProductApprovalAction(formData: FormData) {
  const result = await executeGuardedMutation({
    permission: 'products:approve',
    schema: approveProductSchema,
    rawInput: {
      product_id: formData.get('product_id'),
      next_status: formData.get('next_status'),
    },
    handler: async ({ tx, input }) => {
      const [before] = await tx
        .select({ status: schema.products.approvalStatus })
        .from(schema.products)
        .where(eq(schema.products.id, input.product_id))
        .limit(1);
      if (!before) throw new Error('PRODUCT_NOT_FOUND');

      await tx
        .update(schema.products)
        .set({ approvalStatus: input.next_status })
        .where(eq(schema.products.id, input.product_id));

      return {
        data: { productId: input.product_id, status: input.next_status },
        audit: {
          action: 'PRODUCT_APPROVAL_UPDATED',
          entityType: 'PRODUCT',
          entityId: input.product_id,
          before: { approval_status: before.status },
          after: { approval_status: input.next_status },
        },
      };
    },
  });

  if (result.ok) {
    revalidateTag('catalog', 'max');
    revalidatePath('/admin/catalog');
    revalidatePath('/admin/products');
    revalidatePath(`/admin/products/${result.data.productId}`);
    revalidatePath('/staff/approvals');
  }
}

const createInviteSchema = z.object({
  email: z.string().trim().email(),
  template_slug: z
    .string()
    .refine((val) => Object.prototype.hasOwnProperty.call(ROLE_TEMPLATES, val), 'Invalid role template'),
  vendor_id: z.string().uuid().optional().nullable(),
  permissions: z
    .array(z.string().refine((p) => ALL_PERMISSIONS.has(p), 'Invalid permission'))
    .min(1, 'Select at least 1 permission'),
});

async function sendStaffInvitationEmail(params: {
  invitationId: string;
  email: string;
  templateSlug: string;
  vendorId: string | null;
  vendorName: string | null;
  permissionCount: number;
  expiresAt: Date;
  invitedByName: string;
}) {
  const env = getEnv();
  const appUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '');
  const isVendor = Boolean(params.vendorId) || params.templateSlug === 'vendor';
  const roleLabel = ROLE_TEMPLATES[params.templateSlug]?.label ?? params.templateSlug;
  const acceptUrl = `${appUrl}/login?next=${encodeURIComponent(isVendor ? '/vendor' : '/admin')}`;
  const supportSettings = await getPaymentSupportSettingsUncached().catch(() => null);
  const supportEmail = supportSettings?.support_email ?? env.MICROSOFT_MAIL_FROM ?? 'hello@firstrainfarms.com';

  return sendGuardedTransactionalEmail({
    to: params.email,
    subject: isVendor
      ? `You’re invited to First Rain Farms Producer Portal (${params.vendorName ?? roleLabel})`
      : `You’re invited to First Rain Farms (${roleLabel})`,
    html: renderStaffInvitationEmail({
      email: params.email,
      roleLabel,
      isVendor,
      vendorName: params.vendorName,
      permissionCount: params.permissionCount,
      invitedByName: params.invitedByName,
      expiresAtIso: params.expiresAt.toISOString().slice(0, 10),
      acceptUrl,
      supportEmail,
    }),
    templateKey: 'staff_invitation',
    referenceType: 'INVITATION',
    referenceId: params.invitationId,
    replyTo: supportEmail,
  });
}

export async function createStaffInvitationAction(formData: FormData) {
  const vendorRaw = String(formData.get('vendor_id') ?? '').trim();
  const submittedPerms = formData.getAll('permissions').map(String).filter(Boolean);
  const templateSlug = String(formData.get('template_slug') ?? '').trim();
  const fallbackPerms = ROLE_TEMPLATES[templateSlug]?.permissions ?? [];

  const result = await executeGuardedMutation({
    permission: 'users:manage',
    schema: createInviteSchema,
    rawInput: {
      email: formData.get('email'),
      template_slug: templateSlug,
      vendor_id: vendorRaw || null,
      permissions: submittedPerms.length > 0 ? submittedPerms : fallbackPerms,
    },
    handler: async ({ tx, input, session }) => {
      const isVendorScoped = input.template_slug === 'vendor' || Boolean(input.vendor_id);
      if (isVendorScoped && !input.vendor_id) {
        throw new Error('Please choose a Farm / Vendor account for Vendor invites.');
      }
      const validatedPerms = validatePermissions(input.permissions, {
        vendorScoped: isVendorScoped,
      });

      const now = new Date();
      const emailLower = input.email.toLowerCase();
      let vendorName: string | null = null;

      if (isVendorScoped && input.vendor_id) {
        const [vendorRow] = await tx
          .select({
            id: schema.vendors.id,
            status: schema.vendors.status,
            businessName: schema.vendors.businessName,
          })
          .from(schema.vendors)
          .where(eq(schema.vendors.id, input.vendor_id))
          .limit(1);
        if (!vendorRow || vendorRow.status === 'ARCHIVED') {
          throw new Error('Selected Farm / Vendor account is unavailable or archived.');
        }
        vendorName = vendorRow.businessName;
      }

      const [existingUser] = await tx
        .select({
          id: schema.users.id,
          status: schema.users.status,
          vendorId: schema.users.vendorId,
        })
        .from(schema.users)
        .where(sql`LOWER(${schema.users.email}) = ${emailLower}`)
        .limit(1);

      if (existingUser) {
        if (existingUser.status !== 'ACTIVE') {
          throw new Error(
            'This account is suspended or closed. Reactivate it under Team & Access before inviting.',
          );
        }

        const existingPerms = await tx
          .select({ permission: schema.permissionUser.permission })
          .from(schema.permissionUser)
          .where(eq(schema.permissionUser.userId, existingUser.id));

        if (!isVendorScoped && existingUser.vendorId) {
          throw new Error(
            'This email is already linked to a Vendor account and cannot be invited as platform staff.',
          );
        }
        if (
          isVendorScoped &&
          existingUser.vendorId &&
          existingUser.vendorId !== input.vendor_id
        ) {
          throw new Error('This email is already linked to a different Vendor account.');
        }
        if (isVendorScoped && !existingUser.vendorId && existingPerms.length > 0) {
          throw new Error(
            'This email already has platform staff permissions and cannot be invited as a Vendor.',
          );
        }
        if (existingPerms.length > 0) {
          throw new Error(
            'This email is already an active member. Update their permissions directly under Team & Access.',
          );
        }
      }

      // Supersede any older open invitations for this email so only the newest invite is active
      await tx
        .update(schema.invitations)
        .set({ expiresAt: now })
        .where(
          and(
            sql`LOWER(${schema.invitations.email}) = ${emailLower}`,
            isNull(schema.invitations.acceptedAt),
            gt(schema.invitations.expiresAt, now),
          ),
        );

      const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
      const [invite] = await tx
        .insert(schema.invitations)
        .values({
          email: emailLower,
          templateSlug: input.template_slug,
          permissionsJson: validatedPerms,
          vendorId: input.vendor_id ?? null,
          invitedBy: session.user.id,
          expiresAt,
        })
        .returning();

      return {
        data: {
          id: invite!.id,
          email: emailLower,
          templateSlug: input.template_slug,
          vendorId: input.vendor_id ?? null,
          vendorName,
          permissionCount: validatedPerms.length,
          expiresAt,
          invitedByName: session.user.name,
        },
        audit: {
          action: 'STAFF_INVITATION_CREATED',
          entityType: 'INVITATION',
          entityId: invite!.id,
          after: {
            email: emailLower,
            template_slug: input.template_slug,
            permissions: validatedPerms,
            vendor_id: input.vendor_id ?? null,
          },
        },
      };
    },
  });

  if (result.ok) {
    // Send invitation email strictly outside the DB transaction
    const emailRes = await sendStaffInvitationEmail({
      invitationId: result.data.id,
      email: result.data.email,
      templateSlug: result.data.templateSlug,
      vendorId: result.data.vendorId,
      vendorName: result.data.vendorName,
      permissionCount: result.data.permissionCount,
      expiresAt: result.data.expiresAt,
      invitedByName: result.data.invitedByName,
    });
    revalidatePath('/admin/staff');
    const params = new URLSearchParams({
      invited: result.data.email,
      emailed: emailRes.sent ? '1' : '0',
    });
    if (!emailRes.sent) {
      params.set('email_error', emailRes.errorMessage || emailRes.skipped || 'EMAIL_DELIVERY_FAILED');
    }
    redirect(`/admin/staff?${params.toString()}`);
  }
  redirect(`/admin/staff/invite?error=${encodeURIComponent(result.error)}`);
}

const resendInviteSchema = z.object({
  invitation_id: z.string().uuid(),
});

export async function resendStaffInvitationEmailAction(formData: FormData) {
  const result = await executeGuardedMutation({
    permission: 'users:manage',
    schema: resendInviteSchema,
    rawInput: {
      invitation_id: formData.get('invitation_id'),
    },
    handler: async ({ tx, input, session }) => {
      const [invite] = await tx
        .select()
        .from(schema.invitations)
        .where(eq(schema.invitations.id, input.invitation_id))
        .limit(1);

      if (!invite) {
        throw new Error('Invitation not found.');
      }
      if (invite.acceptedAt) {
        throw new Error('This invitation has already been accepted.');
      }
      if (invite.expiresAt <= new Date()) {
        throw new Error('This invitation has expired. Create a new invitation instead.');
      }

      let vendorName: string | null = null;
      if (invite.vendorId) {
        const [vendorRow] = await tx
          .select({ businessName: schema.vendors.businessName })
          .from(schema.vendors)
          .where(eq(schema.vendors.id, invite.vendorId))
          .limit(1);
        vendorName = vendorRow?.businessName ?? null;
      }

      const permissionCount =
        Array.isArray(invite.permissionsJson) && invite.permissionsJson.length > 0
          ? invite.permissionsJson.length
          : (ROLE_TEMPLATES[invite.templateSlug]?.permissions.length ?? 0);

      return {
        data: {
          id: invite.id,
          email: invite.email,
          templateSlug: invite.templateSlug,
          vendorId: invite.vendorId,
          vendorName,
          permissionCount,
          expiresAt: invite.expiresAt,
          invitedByName: session.user.name,
        },
        audit: {
          action: 'STAFF_INVITATION_RESENT',
          entityType: 'INVITATION',
          entityId: invite.id,
          after: { email: invite.email },
        },
      };
    },
  });

  if (result.ok) {
    const emailRes = await sendStaffInvitationEmail({
      invitationId: result.data.id,
      email: result.data.email,
      templateSlug: result.data.templateSlug,
      vendorId: result.data.vendorId,
      vendorName: result.data.vendorName,
      permissionCount: result.data.permissionCount,
      expiresAt: result.data.expiresAt,
      invitedByName: result.data.invitedByName,
    });
    revalidatePath('/admin/staff');
    const params = new URLSearchParams({
      resent: result.data.email,
      emailed: emailRes.sent ? '1' : '0',
    });
    if (!emailRes.sent) {
      params.set('email_error', emailRes.errorMessage || emailRes.skipped || 'EMAIL_DELIVERY_FAILED');
    }
    redirect(`/admin/staff?${params.toString()}`);
  }
  redirect(`/admin/staff?error=${encodeURIComponent(result.error)}`);
}

export async function savePaymentSupportSettingsAction(formData: FormData) {
  const result = await executeGuardedMutation({
    permission: 'settings:manage',
    schema: paymentSupportSettingsSchema,
    rawInput: {
      enable_manual_upi: formData.get('enable_manual_upi') === 'on',
      enable_razorpay: formData.get('enable_razorpay') === 'on',
      upi_id: formData.get('upi_id'),
      upi_payee_name: formData.get('upi_payee_name'),
      whatsapp_number: formData.get('whatsapp_number'),
      support_email: formData.get('support_email'),
      payment_note: formData.get('payment_note') ?? '',
    },
    handler: async ({ tx, input, session }) => {
      const razorpayReady = isRazorpayConfigured();
      if (!input.enable_manual_upi && !(input.enable_razorpay && razorpayReady)) {
        throw new Error(
          !razorpayReady && input.enable_razorpay
            ? 'Razorpay API keys are not connected yet — keep Direct UPI enabled until Razorpay keys are configured.'
            : 'Keep at least one checkout payment method (Razorpay or Direct UPI) enabled.',
        );
      }

      const [existing] = await tx
        .select({ valueJson: schema.storefrontSettings.valueJson })
        .from(schema.storefrontSettings)
        .where(eq(schema.storefrontSettings.key, PAYMENT_SUPPORT_SETTINGS_KEY))
        .limit(1);

      await tx
        .insert(schema.storefrontSettings)
        .values({
          key: PAYMENT_SUPPORT_SETTINGS_KEY,
          valueJson: input as unknown as Record<string, unknown>,
          updatedBy: session.user.id,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: schema.storefrontSettings.key,
          set: {
            valueJson: input as unknown as Record<string, unknown>,
            updatedBy: session.user.id,
            updatedAt: new Date(),
          },
        });

      return {
        data: { key: PAYMENT_SUPPORT_SETTINGS_KEY },
        audit: {
          action: 'STOREFRONT_PAYMENT_SETTINGS_UPDATED',
          entityType: 'STOREFRONT_SETTINGS',
          entityId: session.user.id,
          before: existing?.valueJson ?? null,
          after: input as unknown as Record<string, unknown>,
        },
      };
    },
  });

  if (result.ok) {
    revalidateTag('storefront-settings', 'max');
    revalidatePath('/admin/settings');
    revalidatePath('/admin/payments');
    revalidatePath('/checkout');
    revalidatePath('/brand');
    revalidatePath('/contact');
    redirect('/admin/settings?saved=payment');
  }
  redirect(`/admin/settings?error=${encodeURIComponent(result.error)}`);
}

export async function saveAnnouncementBarSettingsAction(formData: FormData) {
  const result = await executeGuardedMutation({
    permission: 'settings:manage',
    schema: announcementBarSettingsSchema,
    rawInput: {
      enabled: formData.get('enabled') === 'on',
      text: formData.get('text'),
      link_url: formData.get('link_url') ?? '',
    },
    handler: async ({ tx, input, session }) => {
      const [existing] = await tx
        .select({ valueJson: schema.storefrontSettings.valueJson })
        .from(schema.storefrontSettings)
        .where(eq(schema.storefrontSettings.key, ANNOUNCEMENT_BAR_SETTINGS_KEY))
        .limit(1);

      await tx
        .insert(schema.storefrontSettings)
        .values({
          key: ANNOUNCEMENT_BAR_SETTINGS_KEY,
          valueJson: input as unknown as Record<string, unknown>,
          updatedBy: session.user.id,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: schema.storefrontSettings.key,
          set: {
            valueJson: input as unknown as Record<string, unknown>,
            updatedBy: session.user.id,
            updatedAt: new Date(),
          },
        });

      return {
        data: { key: ANNOUNCEMENT_BAR_SETTINGS_KEY },
        audit: {
          action: 'STOREFRONT_ANNOUNCEMENT_BAR_UPDATED',
          entityType: 'STOREFRONT_SETTINGS',
          entityId: session.user.id,
          before: existing?.valueJson ?? null,
          after: input as unknown as Record<string, unknown>,
        },
      };
    },
  });

  if (result.ok) {
    revalidateTag('storefront-settings', 'max');
    revalidatePath('/', 'layout');
    revalidatePath('/admin/settings');
    redirect('/admin/settings?saved=announcement');
  }
  redirect(`/admin/settings?error=${encodeURIComponent(result.error)}`);
}

export async function savePlatformComplianceSettingsAction(formData: FormData) {
  const result = await executeGuardedMutation({
    permission: 'settings:manage',
    schema: platformComplianceSettingsSchema,
    rawInput: {
      legal_name: String(formData.get('legal_name') ?? 'First Rain Farms').trim() || 'First Rain Farms',
      fssai_license_no: String(formData.get('fssai_license_no') ?? '').trim(),
      fssai_expires_at: String(formData.get('fssai_expires_at') ?? '').trim(),
    },
    handler: async ({ tx, input, session }) => {
      const [existing] = await tx
        .select({ valueJson: schema.storefrontSettings.valueJson })
        .from(schema.storefrontSettings)
        .where(eq(schema.storefrontSettings.key, PLATFORM_COMPLIANCE_SETTINGS_KEY))
        .limit(1);

      await tx
        .insert(schema.storefrontSettings)
        .values({
          key: PLATFORM_COMPLIANCE_SETTINGS_KEY,
          valueJson: input as unknown as Record<string, unknown>,
          updatedBy: session.user.id,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: schema.storefrontSettings.key,
          set: {
            valueJson: input as unknown as Record<string, unknown>,
            updatedBy: session.user.id,
            updatedAt: new Date(),
          },
        });

      return {
        data: { key: PLATFORM_COMPLIANCE_SETTINGS_KEY },
        audit: {
          action: 'PLATFORM_COMPLIANCE_SETTINGS_UPDATED',
          entityType: 'STOREFRONT_SETTINGS',
          entityId: session.user.id,
          before: existing?.valueJson ?? null,
          after: input as unknown as Record<string, unknown>,
        },
      };
    },
  });

  if (result.ok) {
    revalidateTag('storefront-settings', 'max');
    revalidateTag('catalog', 'max');
    revalidatePath('/', 'layout');
    revalidatePath('/admin/settings');
    redirect('/admin/settings?saved=compliance');
  }
  redirect(`/admin/settings?error=${encodeURIComponent(result.error)}`);
}

export async function saveOrderNotificationSettingsAction(formData: FormData) {
  const rawExtra = String(formData.get('extra_manager_emails') ?? '');
  const result = await executeGuardedMutation({
    permission: 'settings:manage',
    schema: orderNotificationSettingsSchema,
    rawInput: {
      notify_order_managers: formData.get('notify_order_managers') === 'on',
      notify_vendors: formData.get('notify_vendors') === 'on',
      notify_customer_on_manual_order: formData.get('notify_customer_on_manual_order') === 'on',
      extra_manager_emails: parseEmailListInput(rawExtra),
    },
    handler: async ({ tx, input, session }) => {
      const [existing] = await tx
        .select({ valueJson: schema.storefrontSettings.valueJson })
        .from(schema.storefrontSettings)
        .where(eq(schema.storefrontSettings.key, ORDER_NOTIFICATION_SETTINGS_KEY))
        .limit(1);

      await tx
        .insert(schema.storefrontSettings)
        .values({
          key: ORDER_NOTIFICATION_SETTINGS_KEY,
          valueJson: input as unknown as Record<string, unknown>,
          updatedBy: session.user.id,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: schema.storefrontSettings.key,
          set: {
            valueJson: input as unknown as Record<string, unknown>,
            updatedBy: session.user.id,
            updatedAt: new Date(),
          },
        });

      return {
        data: { key: ORDER_NOTIFICATION_SETTINGS_KEY },
        audit: {
          action: 'ORDER_NOTIFICATION_SETTINGS_UPDATED',
          entityType: 'STOREFRONT_SETTINGS',
          entityId: session.user.id,
          before: existing?.valueJson ?? null,
          after: input as unknown as Record<string, unknown>,
        },
      };
    },
  });

  if (result.ok) {
    revalidateTag('storefront-settings', 'max');
    revalidatePath('/admin/settings');
    redirect('/admin/settings?saved=notifications');
  }
  redirect(`/admin/settings?error=${encodeURIComponent(result.error)}`);
}

const updateVariantPricingSchema = z
  .object({
    variant_id: z.string().uuid(),
    mrp_rupees: z.coerce.number().positive(),
    sale_price_rupees: z.coerce.number().positive(),
    is_active: z.boolean(),
  })
  .refine((v) => v.sale_price_rupees <= v.mrp_rupees, {
    message: 'Sale price cannot exceed MRP',
  });

export async function updateVariantPricingAction(formData: FormData) {
  const result = await executeGuardedMutation({
    permission: 'products:write',
    schema: updateVariantPricingSchema,
    rawInput: {
      variant_id: formData.get('variant_id'),
      mrp_rupees: formData.get('mrp_rupees'),
      sale_price_rupees: formData.get('sale_price_rupees'),
      is_active: formData.get('is_active') === 'on' || formData.get('is_active') === 'true',
    },
    handler: async ({ tx, input }) => {
      const mrpPaise = Math.round(input.mrp_rupees * 100);
      const salePricePaise = Math.round(input.sale_price_rupees * 100);

      const [before] = await tx
        .select({
          mrpPaise: schema.productVariants.mrpPaise,
          salePricePaise: schema.productVariants.salePricePaise,
          isActive: schema.productVariants.isActive,
        })
        .from(schema.productVariants)
        .where(eq(schema.productVariants.id, input.variant_id))
        .limit(1);
      if (!before) throw new Error('VARIANT_NOT_FOUND');

      await tx
        .update(schema.productVariants)
        .set({
          mrpPaise,
          salePricePaise,
          isActive: input.is_active,
        })
        .where(eq(schema.productVariants.id, input.variant_id));

      return {
        data: { variant_id: input.variant_id },
        audit: {
          action: 'VARIANT_PRICING_UPDATED',
          entityType: 'PRODUCT_VARIANT',
          entityId: input.variant_id,
          before,
          after: { mrpPaise, salePricePaise, isActive: input.is_active },
        },
      };
    },
  });

  if (result.ok) {
    revalidateTag('catalog', 'max');
    revalidatePath('/admin/catalog');
  }
}

const adjustBatchStockSchema = z.object({
  batch_id: z.string().uuid(),
  delta: z.coerce.number().int().refine((n) => n !== 0 && Math.abs(n) <= 100000, 'Enter non-zero integer delta'),
  note: z.string().trim().max(200).optional(),
});

export async function adjustBatchStockAction(formData: FormData) {
  const result = await executeGuardedMutation({
    permission: 'inventory:adjust',
    schema: adjustBatchStockSchema,
    rawInput: {
      batch_id: formData.get('batch_id'),
      delta: formData.get('delta'),
      note: String(formData.get('note') ?? '').trim() || undefined,
    },
    handler: async ({ tx, input, session }) => {
      const updated = await tx
        .update(schema.productBatches)
        .set({
          onHand: sql`${schema.productBatches.onHand} + ${input.delta}`,
        })
        .where(
          and(
            eq(schema.productBatches.id, input.batch_id),
            sql`(${schema.productBatches.onHand} + ${input.delta}) >= ${schema.productBatches.reserved}`,
            sql`(${schema.productBatches.onHand} + ${input.delta}) >= 0`,
          ),
        )
        .returning({
          id: schema.productBatches.id,
          batchCode: schema.productBatches.batchCode,
          onHand: schema.productBatches.onHand,
          reserved: schema.productBatches.reserved,
        });

      if (updated.length === 0) {
        throw new Error('INVALID_STOCK_ADJUSTMENT: Stock cannot drop below reserved quantity');
      }

      await tx.insert(schema.inventoryMovements).values({
        batchId: input.batch_id,
        deltaOnHand: input.delta,
        deltaReserved: 0,
        reasonCode: input.delta > 0 ? 'RESTOCK' : 'MANUAL_ADJUST',
        referenceType: 'ADMIN_MANUAL',
        actorUserId: session.user.id,
        note: input.note ?? (input.delta > 0 ? 'Admin restock' : 'Admin stock adjustment'),
      });

      return {
        data: updated[0],
        audit: {
          action: 'BATCH_STOCK_ADJUSTED',
          entityType: 'PRODUCT_BATCH',
          entityId: input.batch_id,
          after: {
            batch_code: updated[0]!.batchCode,
            delta: input.delta,
            new_on_hand: updated[0]!.onHand,
            note: input.note ?? null,
          },
        },
      };
    },
  });

  if (result.ok) {
    revalidateTag('catalog', 'max');
    revalidatePath('/admin/catalog');
  }
}

const createHarvestBatchSchema = z.object({
  variant_id: z.string().uuid(),
  batch_code: z.string().trim().min(3).max(60),
  harvest_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  expiry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  on_hand: z.coerce.number().int().min(0).max(100000),
});

export async function createHarvestBatchAction(formData: FormData) {
  const result = await executeGuardedMutation({
    permission: 'inventory:adjust',
    schema: createHarvestBatchSchema,
    rawInput: {
      variant_id: formData.get('variant_id'),
      batch_code: formData.get('batch_code'),
      harvest_date: formData.get('harvest_date'),
      expiry_date: formData.get('expiry_date'),
      on_hand: formData.get('on_hand'),
    },
    handler: async ({ tx, input, session }) => {
      const [batch] = await tx
        .insert(schema.productBatches)
        .values({
          variantId: input.variant_id,
          batchCode: input.batch_code.toUpperCase(),
          harvestDate: input.harvest_date,
          packedDate: input.harvest_date,
          expiryDate: input.expiry_date,
          onHand: input.on_hand,
          reserved: 0,
          status: 'ACTIVE',
        })
        .returning();

      if (input.on_hand > 0) {
        await tx.insert(schema.inventoryMovements).values({
          batchId: batch!.id,
          deltaOnHand: input.on_hand,
          deltaReserved: 0,
          reasonCode: 'RESTOCK',
          referenceType: 'ADMIN_NEW_BATCH',
          actorUserId: session.user.id,
          note: `Opening stock for batch ${batch!.batchCode}`,
        });
      }

      return {
        data: { batch_id: batch!.id, batch_code: batch!.batchCode },
        audit: {
          action: 'HARVEST_BATCH_CREATED',
          entityType: 'PRODUCT_BATCH',
          entityId: batch!.id,
          after: {
            variant_id: input.variant_id,
            batch_code: batch!.batchCode,
            harvest_date: input.harvest_date,
            expiry_date: input.expiry_date,
            on_hand: input.on_hand,
          },
        },
      };
    },
  });

  if (result.ok) {
    revalidateTag('catalog', 'max');
    revalidatePath('/admin/catalog');
  }
}
