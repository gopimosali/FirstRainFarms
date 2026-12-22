'use client';

import { Check, Info, Lock, RotateCcw, ShieldCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  ALL_PERMISSIONS,
  PERMISSION_GROUPS,
  ROLE_TEMPLATES,
  VENDOR_ALLOWED_PERMISSIONS,
  type Permission,
} from '@/lib/auth/permissions';

const PRIMARY_ROLE_SLUGS = [
  'super_admin',
  'administrator',
  'order_manager',
  'fulfillment_staff',
  'catalog_manager',
  'catalog_reviewer',
  'customer_support',
  'finance_manager',
  'marketing_manager',
  'vendor',
] as const;

export interface RolePermissionPickerProps {
  mode: 'invite' | 'edit';
  initialRoleSlug?: string;
  initialPermissions?: Permission[];
  vendors?: Array<{ id: string; name: string }>;
  initialVendorId?: string;
  lockedVendorAccount?: boolean;
}

function samePermissionSet(a: Set<Permission>, b: Permission[]): boolean {
  if (a.size !== b.length) return false;
  return b.every((p) => a.has(p));
}

export function RolePermissionPicker({
  mode,
  initialRoleSlug,
  initialPermissions,
  vendors = [],
  initialVendorId = '',
  lockedVendorAccount = false,
}: RolePermissionPickerProps) {
  const defaultRole =
    initialRoleSlug && ROLE_TEMPLATES[initialRoleSlug]
      ? initialRoleSlug
      : mode === 'invite'
        ? initialVendorId
          ? 'vendor'
          : 'order_manager'
        : '';

  const [roleSlug, setRoleSlug] = useState<string>(defaultRole);
  const [vendorId, setVendorId] = useState<string>(initialVendorId);
  const [selected, setSelected] = useState<Set<Permission>>(() => {
    if (initialPermissions && initialPermissions.length > 0) {
      return new Set(initialPermissions);
    }
    const tpl = defaultRole ? ROLE_TEMPLATES[defaultRole] : undefined;
    return new Set(tpl?.permissions ?? []);
  });

  const isVendorScoped = lockedVendorAccount || roleSlug === 'vendor' || vendorId.length > 0;

  const allowedUniverse = useMemo(
    () =>
      isVendorScoped
        ? Array.from(VENDOR_ALLOWED_PERMISSIONS)
        : (Array.from(ALL_PERMISSIONS) as Permission[]),
    [isVendorScoped],
  );

  const selectedTemplate = roleSlug ? ROLE_TEMPLATES[roleSlug] : undefined;
  const isCustomized = selectedTemplate
    ? !samePermissionSet(selected, selectedTemplate.permissions)
    : false;

  function applyRolePreset(nextSlug: string) {
    setRoleSlug(nextSlug);
    if (!nextSlug) return;
    const tpl = ROLE_TEMPLATES[nextSlug];
    if (!tpl) return;
    if (nextSlug !== 'vendor' && mode === 'invite') {
      setVendorId('');
    }
    const nextPerms =
      lockedVendorAccount || nextSlug === 'vendor'
        ? tpl.permissions.filter((p) => VENDOR_ALLOWED_PERMISSIONS.has(p))
        : tpl.permissions;
    setSelected(new Set(nextPerms));
  }

  function handleVendorChange(nextVendorId: string) {
    setVendorId(nextVendorId);
    if (nextVendorId) {
      setRoleSlug('vendor');
      setSelected(new Set(ROLE_TEMPLATES.vendor?.permissions ?? []));
    } else if (roleSlug === 'vendor') {
      setRoleSlug('order_manager');
      setSelected(new Set(ROLE_TEMPLATES.order_manager?.permissions ?? []));
    }
  }

  function togglePermission(perm: Permission) {
    if (isVendorScoped && !VENDOR_ALLOWED_PERMISSIONS.has(perm)) return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(perm)) {
        next.delete(perm);
      } else {
        next.add(perm);
      }
      return next;
    });
  }

  function toggleGroup(groupKeys: Permission[], selectAll: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const key of groupKeys) {
        if (isVendorScoped && !VENDOR_ALLOWED_PERMISSIONS.has(key)) continue;
        if (selectAll) next.add(key);
        else next.delete(key);
      }
      return next;
    });
  }

  function selectAllAllowed() {
    setSelected(new Set(allowedUniverse));
  }

  function clearAll() {
    setSelected(new Set());
  }

  function resetToRoleDefaults() {
    if (!selectedTemplate) return;
    setSelected(new Set(selectedTemplate.permissions));
  }

  const totalCount = allowedUniverse.length;
  const selectedCount = Array.from(selected).filter((p) =>
    isVendorScoped ? VENDOR_ALLOWED_PERMISSIONS.has(p) : true,
  ).length;

  return (
    <div className="space-y-5">
      {/* Role Preset + Optional Farm/Vendor Selector */}
      <div className={`grid gap-4 ${mode === 'invite' ? 'sm:grid-cols-2' : 'sm:grid-cols-1'}`}>
        <div>
          <label
            htmlFor="role-preset-select"
            className="mb-1 block text-xs font-semibold text-frf-forest"
          >
            {mode === 'invite' ? 'Starting Role *' : 'Apply a Role Preset (Optional)'}
          </label>
          <select
            id="role-preset-select"
            name={mode === 'invite' ? 'template_slug' : undefined}
            value={roleSlug}
            onChange={(e) => applyRolePreset(e.target.value)}
            required={mode === 'invite'}
            className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-3 text-xs font-medium text-stone-900 focus:border-frf-terracotta focus:outline-none"
          >
            {mode === 'edit' && (
              <option value="">Keep current custom permissions (or pick a role to pre-fill)</option>
            )}
            {PRIMARY_ROLE_SLUGS.filter((slug) => (!lockedVendorAccount ? true : slug === 'vendor')).map(
              (slug) => {
                const tpl = ROLE_TEMPLATES[slug];
                if (!tpl) return null;
                return (
                  <option key={slug} value={slug}>
                    {tpl.label} ({tpl.permissions.length} permissions)
                  </option>
                );
              },
            )}
          </select>
          {selectedTemplate && (
            <p className="mt-1.5 text-[11px] text-stone-600">{selectedTemplate.description}</p>
          )}
        </div>

        {mode === 'invite' && (
          <div>
            <label
              htmlFor="vendor-account-select"
              className="mb-1 block text-xs font-semibold text-frf-forest"
            >
              Farm / Vendor Account {roleSlug === 'vendor' ? '*' : '(Only for Vendor role)'}
            </label>
            <select
              id="vendor-account-select"
              name="vendor_id"
              value={vendorId}
              required={roleSlug === 'vendor'}
              onChange={(e) => handleVendorChange(e.target.value)}
              className="h-10 w-full rounded-lg border border-frf-forest/20 bg-white px-3 text-xs font-medium text-stone-900 focus:border-frf-terracotta focus:outline-none"
            >
              <option value="">None — First Rain Team Member</option>
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-[11px] text-stone-600">
              {roleSlug === 'vendor'
                ? 'Choose which village farm this person belongs to. They will only see their own products and orders.'
                : 'Leave as None for internal First Rain team members.'}
            </p>
          </div>
        )}
      </div>

      {/* Live Selection Summary Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-stone-50/80 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-frf-terracotta" />
          <span className="text-xs font-semibold text-stone-900">
            {selectedCount} of {totalCount} {isVendorScoped ? 'vendor ' : ''}permissions selected
          </span>
          {selectedTemplate && !isCustomized && (
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 ring-1 ring-emerald-200">
              Standard {selectedTemplate.label}
            </span>
          )}
          {selectedTemplate && isCustomized && (
            <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-900 ring-1 ring-amber-200">
              Customized (based on {selectedTemplate.label})
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
          {selectedTemplate && isCustomized && (
            <button
              type="button"
              onClick={resetToRoleDefaults}
              className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2.5 py-1 text-stone-700 hover:bg-stone-100"
            >
              <RotateCcw className="h-3 w-3" />
              Reset to {selectedTemplate.label}
            </button>
          )}
          <button
            type="button"
            onClick={selectAllAllowed}
            className="rounded-md border border-stone-200 bg-white px-2.5 py-1 text-frf-forest hover:bg-[#F4EEE1]"
          >
            Select All
          </button>
          <button
            type="button"
            onClick={clearAll}
            className="rounded-md border border-stone-200 bg-white px-2.5 py-1 text-stone-600 hover:bg-stone-100"
          >
            Clear All
          </button>
        </div>
      </div>

      {isVendorScoped && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-[11px] text-amber-950">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
          <span>
            <strong>Vendor safety active:</strong> Farm vendor accounts can only be given access to
            their own products, photos, and orders. Store-wide admin permissions are automatically
            locked.
          </span>
        </div>
      )}

      {selectedCount === 0 && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
          Please select at least 1 permission before saving.
        </div>
      )}

      {/* Grouped Plain-English Permission Checkboxes */}
      <div className="grid gap-4 md:grid-cols-2">
        {PERMISSION_GROUPS.map((grp) => {
          const allowedInGroup = grp.items
            .map((i) => i.key)
            .filter((k) => (!isVendorScoped ? true : VENDOR_ALLOWED_PERMISSIONS.has(k)));
          const checkedInGroup = allowedInGroup.filter((k) => selected.has(k)).length;
          const allGroupSelected =
            allowedInGroup.length > 0 && checkedInGroup === allowedInGroup.length;
          const groupLocked = allowedInGroup.length === 0;

          return (
            <div
              key={grp.group}
              className={`rounded-xl border p-4 transition ${
                groupLocked
                  ? 'border-stone-200/80 bg-stone-50/50 opacity-65'
                  : 'border-stone-200 bg-white'
              }`}
            >
              <div className="flex items-center justify-between gap-2 border-b border-stone-100 pb-2.5">
                <div>
                  <h3 className="font-heading text-xs font-bold text-stone-900">{grp.group}</h3>
                  <p className="text-[10px] text-stone-500">
                    {groupLocked
                      ? 'Platform team only'
                      : `${checkedInGroup} of ${allowedInGroup.length} enabled`}
                  </p>
                </div>
                {!groupLocked && (
                  <button
                    type="button"
                    onClick={() => toggleGroup(allowedInGroup, !allGroupSelected)}
                    className="rounded-md px-2 py-1 text-[11px] font-semibold text-frf-terracotta hover:bg-[#F4EEE1]"
                  >
                    {allGroupSelected ? 'Unselect group' : 'Select group'}
                  </button>
                )}
              </div>

              <div className="mt-3 space-y-2">
                {grp.items.map((item) => {
                  const locked = isVendorScoped && !VENDOR_ALLOWED_PERMISSIONS.has(item.key);
                  const checked = !locked && selected.has(item.key);
                  return (
                    <label
                      key={item.key}
                      className={`flex items-start gap-2.5 rounded-lg border px-2.5 py-2 transition ${
                        locked
                          ? 'cursor-not-allowed border-transparent bg-stone-50 text-stone-400'
                          : checked
                            ? 'cursor-pointer border-frf-terracotta/30 bg-[#F4EEE1]/55'
                            : 'cursor-pointer border-transparent hover:bg-stone-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        name="permissions"
                        value={item.key}
                        checked={checked}
                        disabled={locked}
                        onChange={() => togglePermission(item.key)}
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-stone-300 accent-frf-terracotta disabled:cursor-not-allowed"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-2">
                          <span
                            className={`text-xs font-semibold ${
                              locked ? 'text-stone-400' : 'text-stone-900'
                            }`}
                          >
                            {item.label}
                          </span>
                          {locked ? (
                            <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-stone-500">
                              <Lock className="h-2.5 w-2.5" />
                              Admin only
                            </span>
                          ) : checked ? (
                            <Check className="h-3.5 w-3.5 shrink-0 text-frf-terracotta" />
                          ) : null}
                        </span>
                        <span
                          className={`mt-0.5 block text-[11px] leading-snug ${
                            locked ? 'text-stone-400' : 'text-stone-600'
                          }`}
                        >
                          {item.description}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
