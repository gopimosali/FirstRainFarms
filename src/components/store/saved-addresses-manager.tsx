'use client';

import {
  CheckCircle2,
  MapPin,
  Pencil,
  Plus,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { AccountStatusPill } from '@/components/store/account-shell';
import {
  ADDRESS_LABEL_PRESETS,
  MAX_SAVED_ADDRESSES,
  type SavedAddressDto,
} from '@/lib/account/addresses';

interface SavedAddressesManagerProps {
  initialAddresses: SavedAddressDto[];
  defaultRecipientName: string;
  defaultPhone: string;
}

interface AddressFormState {
  label: string;
  recipientName: string;
  phone: string;
  line1: string;
  line2: string;
  landmark: string;
  pincode: string;
  city: string;
  state: string;
  isDefault: boolean;
}

function buildEmptyForm(defaults: {
  recipientName: string;
  phone: string;
  isDefault: boolean;
}): AddressFormState {
  const safeName =
    defaults.recipientName.trim().toLowerCase() === 'first rain customer'
      ? ''
      : defaults.recipientName;
  return {
    label: 'Home',
    recipientName: safeName,
    phone: defaults.phone,
    line1: '',
    line2: '',
    landmark: '',
    pincode: '',
    city: '',
    state: 'Telangana',
    isDefault: defaults.isDefault,
  };
}

function buildFormFromAddress(addr: SavedAddressDto): AddressFormState {
  return {
    label: addr.label || 'Home',
    recipientName: addr.recipient_name,
    phone: addr.phone_e164,
    line1: addr.line1,
    line2: addr.line2 ?? '',
    landmark: addr.landmark ?? '',
    pincode: addr.pincode,
    city: addr.city,
    state: addr.state,
    isDefault: addr.is_default,
  };
}

const INPUT_CLASS =
  'h-11 w-full rounded-lg border border-frf-forest/20 bg-white px-3.5 text-sm font-medium text-frf-forest placeholder:text-frf-forest/40 focus:border-frf-terracotta focus:outline-none focus:ring-2 focus:ring-frf-terracotta/15';

export function SavedAddressesManager({
  initialAddresses,
  defaultRecipientName,
  defaultPhone,
}: SavedAddressesManagerProps) {
  const [addresses, setAddresses] = useState<SavedAddressDto[]>(initialAddresses);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<AddressFormState>(() =>
    buildEmptyForm({
      recipientName: defaultRecipientName,
      phone: defaultPhone,
      isDefault: initialAddresses.length === 0,
    }),
  );
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  function sortAddresses(list: SavedAddressDto[]): SavedAddressDto[] {
    return [...list].sort(
      (a, b) =>
        Number(b.is_default) - Number(a.is_default) ||
        b.updated_at.localeCompare(a.updated_at),
    );
  }

  function openAddForm() {
    setEditingId(null);
    setForm(
      buildEmptyForm({
        recipientName: defaultRecipientName,
        phone: defaultPhone,
        isDefault: addresses.length === 0,
      }),
    );
    setFeedback(null);
    setFormOpen(true);
  }

  function openEditForm(addr: SavedAddressDto) {
    setEditingId(addr.id);
    setForm(buildFormFromAddress(addr));
    setFeedback(null);
    setFormOpen(true);
  }

  function closeForm() {
    setFormOpen(false);
    setEditingId(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);

    const payload = {
      label: form.label.trim() || 'Home',
      recipient_name: form.recipientName.trim(),
      phone: form.phone.trim(),
      line1: form.line1.trim(),
      line2: form.line2.trim() || null,
      landmark: form.landmark.trim() || null,
      city: form.city.trim(),
      state: form.state.trim(),
      pincode: form.pincode.trim(),
      is_default: form.isDefault,
    };

    try {
      const url = editingId
        ? `/api/account/addresses/${encodeURIComponent(editingId)}`
        : '/api/account/addresses';
      const method = editingId ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        address?: SavedAddressDto;
        error?: string;
      };

      if (!res.ok || !data.ok || !data.address) {
        setFeedback({
          type: 'error',
          text: data.error ?? 'Could not save address right now. Please try again.',
        });
        return;
      }

      const saved = data.address;
      setAddresses((prev) =>
        sortAddresses([
          saved,
          ...prev
            .filter((a) => a.id !== saved.id)
            .map((a) => (saved.is_default ? { ...a, is_default: false } : a)),
        ]),
      );
      setFeedback({
        type: 'success',
        text: editingId
          ? 'Updated delivery address.'
          : 'Saved delivery address to your address book.',
      });
      closeForm();
    } catch {
      setFeedback({ type: 'error', text: 'Network error saving address. Please try again.' });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSetDefault(id: string) {
    setBusyId(id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/account/addresses/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_default: true }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        address?: SavedAddressDto;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.address) {
        setFeedback({ type: 'error', text: data.error ?? 'Could not update default address.' });
        return;
      }
      const updated = data.address;
      setAddresses((prev) =>
        sortAddresses(
          prev.map((a) => (a.id === updated.id ? updated : { ...a, is_default: false })),
        ),
      );
      setFeedback({
        type: 'success',
        text: `${updated.recipient_name}'s address is now your default address.`,
      });
    } catch {
      setFeedback({ type: 'error', text: 'Network error updating default address.' });
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(addr: SavedAddressDto) {
    setBusyId(addr.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/account/addresses/${encodeURIComponent(addr.id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setFeedback({ type: 'error', text: data.error ?? 'Could not delete address.' });
        return;
      }
      setAddresses((prev) => {
        const remaining = prev.filter((a) => a.id !== addr.id);
        if (addr.is_default && remaining.length > 0 && !remaining.some((a) => a.is_default)) {
          remaining[0] = { ...remaining[0]!, is_default: true };
        }
        return remaining;
      });
      if (editingId === addr.id) closeForm();
      setFeedback({ type: 'success', text: 'Deleted delivery address.' });
    } catch {
      setFeedback({ type: 'error', text: 'Network error deleting address.' });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section
      id="saved-addresses"
      className="rounded-xl border border-frf-forest/12 bg-white p-5 shadow-2xs sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-frf-forest/8 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="inline-flex items-center gap-2 font-heading text-lg font-bold text-frf-forest">
              <MapPin className="h-4 w-4 text-frf-terracotta" />
              Saved Delivery Addresses
            </h2>
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-frf-cream px-1.5 text-[11px] font-semibold tabular-nums text-frf-forest/80 ring-1 ring-inset ring-frf-forest/10">
              {addresses.length}
            </span>
          </div>
          <p className="mt-1 text-xs text-frf-forest/65 sm:text-sm">
            Your default address auto-fills at checkout for faster prepaid ordering.
          </p>
        </div>

        {!formOpen && addresses.length < MAX_SAVED_ADDRESSES && (
          <button
            type="button"
            onClick={openAddForm}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-frf-forest px-4 text-xs font-semibold text-frf-cream transition-colors hover:bg-frf-terracotta focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-frf-terracotta/40"
          >
            <Plus className="h-4 w-4" />
            Add Address
          </button>
        )}
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`mt-4 flex items-center gap-2 rounded-lg px-3.5 py-2.5 text-xs font-semibold ${
            feedback.type === 'success'
              ? 'border border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          {feedback.type === 'success' && (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="mt-5 space-y-4 rounded-xl border border-frf-forest/15 bg-frf-ivory/75 p-4 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-heading text-base font-bold text-frf-forest">
              {editingId ? 'Edit Delivery Address' : 'Add New Delivery Address'}
            </h3>
            <button
              type="button"
              onClick={closeForm}
              aria-label="Cancel address form"
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-frf-forest/70 transition-colors hover:bg-white hover:text-frf-forest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-frf-terracotta/40"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Address Label Selector */}
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-frf-forest">
              Address Label
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {ADDRESS_LABEL_PRESETS.map((preset) => {
                const selected = form.label === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setForm((f) => ({ ...f, label: preset }))}
                    className={`inline-flex min-h-10 items-center rounded-lg px-3.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-frf-terracotta/40 ${
                      selected
                        ? 'bg-frf-forest text-frf-cream'
                        : 'border border-frf-forest/20 bg-white text-frf-forest hover:border-frf-terracotta/50'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="addr-recipient"
                className="mb-1.5 block text-xs font-semibold text-frf-forest"
              >
                Recipient Full Name <span className="text-frf-terracotta">*</span>
              </label>
              <input
                id="addr-recipient"
                required
                minLength={2}
                maxLength={150}
                autoComplete="name"
                value={form.recipientName}
                onChange={(e) => setForm((f) => ({ ...f, recipientName: e.target.value }))}
                placeholder="Recipient full name"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label
                htmlFor="addr-phone"
                className="mb-1.5 block text-xs font-semibold text-frf-forest"
              >
                Mobile Number <span className="text-frf-terracotta">*</span>
              </label>
              <input
                id="addr-phone"
                required
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                placeholder="+91 98765 43210"
                className={INPUT_CLASS}
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="addr-line1"
              className="mb-1.5 block text-xs font-semibold text-frf-forest"
            >
              House / Flat, Street, Locality <span className="text-frf-terracotta">*</span>
            </label>
            <input
              id="addr-line1"
              required
              minLength={3}
              maxLength={200}
              autoComplete="address-line1"
              value={form.line1}
              onChange={(e) => setForm((f) => ({ ...f, line1: e.target.value }))}
              placeholder="House / Flat, Street, Locality"
              className={INPUT_CLASS}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="addr-line2"
                className="mb-1.5 block text-xs font-semibold text-frf-forest"
              >
                Apartment / Colony <span className="font-normal text-frf-forest/55">(optional)</span>
              </label>
              <input
                id="addr-line2"
                maxLength={200}
                autoComplete="address-line2"
                value={form.line2}
                onChange={(e) => setForm((f) => ({ ...f, line2: e.target.value }))}
                placeholder="Apartment or colony name"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label
                htmlFor="addr-landmark"
                className="mb-1.5 block text-xs font-semibold text-frf-forest"
              >
                Landmark <span className="font-normal text-frf-forest/55">(optional)</span>
              </label>
              <input
                id="addr-landmark"
                maxLength={150}
                value={form.landmark}
                onChange={(e) => setForm((f) => ({ ...f, landmark: e.target.value }))}
                placeholder="Nearby landmark"
                className={INPUT_CLASS}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="addr-pincode"
                className="mb-1.5 block text-xs font-semibold text-frf-forest"
              >
                PIN / Postal Code <span className="text-frf-terracotta">*</span>
              </label>
              <input
                id="addr-pincode"
                required
                maxLength={10}
                inputMode="numeric"
                autoComplete="postal-code"
                value={form.pincode}
                onChange={(e) => setForm((f) => ({ ...f, pincode: e.target.value }))}
                placeholder="500034"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label
                htmlFor="addr-city"
                className="mb-1.5 block text-xs font-semibold text-frf-forest"
              >
                City <span className="text-frf-terracotta">*</span>
              </label>
              <input
                id="addr-city"
                required
                maxLength={100}
                autoComplete="address-level2"
                value={form.city}
                onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
                placeholder="Hyderabad"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label
                htmlFor="addr-state"
                className="mb-1.5 block text-xs font-semibold text-frf-forest"
              >
                State / Province <span className="text-frf-terracotta">*</span>
              </label>
              <input
                id="addr-state"
                required
                maxLength={100}
                autoComplete="address-level1"
                value={form.state}
                onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))}
                placeholder="Telangana"
                className={INPUT_CLASS}
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-frf-forest">
            <input
              type="checkbox"
              checked={form.isDefault}
              onChange={(e) => setForm((f) => ({ ...f, isDefault: e.target.checked }))}
              className="h-4 w-4 rounded border-frf-forest/30 accent-frf-forest"
            />
            <span>Make this my default delivery address</span>
          </label>

          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-frf-forest/10 pt-4">
            <button
              type="button"
              onClick={closeForm}
              className="inline-flex min-h-11 items-center rounded-lg border border-frf-forest/20 bg-white px-4 text-xs font-semibold text-frf-forest transition-colors hover:bg-frf-ivory"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-11 items-center rounded-lg bg-frf-forest px-5 text-xs font-semibold text-frf-cream transition-colors hover:bg-frf-terracotta disabled:opacity-50"
            >
              {submitting ? 'Saving…' : editingId ? 'Update Address' : 'Save Address'}
            </button>
          </div>
        </form>
      )}

      {addresses.length === 0 ? (
        <div className="mt-5 rounded-xl border border-dashed border-frf-forest/20 bg-frf-ivory/50 px-5 py-8 text-center">
          <p className="text-sm font-semibold text-frf-forest">No saved addresses yet</p>
          <p className="mt-1 text-xs text-frf-forest/65">
            Save a delivery address here (or at checkout) to skip typing on future orders.
          </p>
        </div>
      ) : (
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {addresses.map((addr) => (
            <div
              key={addr.id}
              className={`flex flex-col justify-between gap-4 rounded-xl border p-4 transition-colors ${
                addr.is_default
                  ? 'border-frf-forest/30 bg-frf-ivory/35 ring-1 ring-frf-forest/10'
                  : 'border-frf-forest/12 bg-white'
              }`}
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <p className="truncate text-sm font-bold text-frf-forest">
                      {addr.recipient_name}
                    </p>
                    <AccountStatusPill label={addr.label || 'Home'} tone="neutral" />
                  </div>
                  {addr.is_default && (
                    <AccountStatusPill
                      label="Default"
                      tone="success"
                      icon={<Star className="h-2.5 w-2.5 fill-emerald-700 text-emerald-700" />}
                    />
                  )}
                </div>
                <p className="mt-1 font-mono text-xs text-frf-forest/65">{addr.phone_e164}</p>
                <p className="mt-2 text-xs leading-relaxed text-frf-forest/80">
                  {addr.line1}
                  {addr.line2 ? `, ${addr.line2}` : ''}
                  {addr.landmark ? ` (${addr.landmark})` : ''}
                  <br />
                  {addr.city}, {addr.state} –{' '}
                  <span className="font-mono font-semibold text-frf-forest">{addr.pincode}</span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-frf-forest/8 pt-3">
                {!addr.is_default && (
                  <button
                    type="button"
                    disabled={busyId === addr.id}
                    onClick={() => void handleSetDefault(addr.id)}
                    className="inline-flex min-h-11 items-center rounded-lg border border-frf-forest/20 bg-white px-3 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-terracotta hover:text-frf-terracotta disabled:opacity-50"
                  >
                    Set Default
                  </button>
                )}
                <button
                  type="button"
                  disabled={busyId === addr.id}
                  onClick={() => openEditForm(addr)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-frf-forest/20 bg-white px-3 text-xs font-semibold text-frf-forest transition-colors hover:border-frf-terracotta hover:text-frf-terracotta disabled:opacity-50"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  disabled={busyId === addr.id}
                  onClick={() => void handleDelete(addr)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-50 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
