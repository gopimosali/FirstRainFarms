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
  labelPreset: string;
  customLabel: string;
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
    labelPreset: 'Home',
    customLabel: '',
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
  const isPreset = (ADDRESS_LABEL_PRESETS as readonly string[]).includes(addr.label);
  return {
    labelPreset: isPreset ? addr.label : 'Other',
    customLabel: isPreset ? '' : addr.label,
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

    const effectiveLabel =
      form.labelPreset === 'Other' ? form.customLabel.trim() || 'Other' : form.labelPreset;

    const payload = {
      label: effectiveLabel,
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
          ? `Updated "${saved.label}" delivery address.`
          : `Saved "${saved.label}" to your address book.`,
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
      setFeedback({ type: 'success', text: `"${updated.label}" is now your default address.` });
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
      setFeedback({ type: 'success', text: `Deleted "${addr.label}" address.` });
    } catch {
      setFeedback({ type: 'error', text: 'Network error deleting address.' });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section id="saved-addresses" className="frf-paper-card rounded-3xl p-6 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-frf-terracotta">
            <MapPin className="h-4 w-4" />
            Address Book
          </p>
          <h2 className="mt-1 font-heading text-xl font-bold text-frf-forest">
            Saved Delivery Addresses ({addresses.length})
          </h2>
          <p className="mt-1 text-xs text-frf-forest/70">
            Your default address auto-fills at checkout for faster prepaid UPI ordering.
          </p>
        </div>

        {!formOpen && addresses.length < MAX_SAVED_ADDRESSES && (
          <button
            type="button"
            onClick={openAddForm}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-frf-forest px-4 text-xs font-semibold text-frf-cream transition hover:bg-frf-terracotta"
          >
            <Plus className="h-4 w-4" />
            Add Address
          </button>
        )}
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`mt-5 flex items-center gap-2 rounded-xl px-4 py-3 text-xs font-semibold ${
            feedback.type === 'success'
              ? 'border border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          {feedback.type === 'success' && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="mt-5 space-y-4 rounded-2xl border border-frf-forest/15 bg-frf-cream/40 p-4 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-heading text-base font-bold text-frf-forest">
              {editingId ? 'Edit Delivery Address' : 'Add New Delivery Address'}
            </h3>
            <button
              type="button"
              onClick={closeForm}
              aria-label="Cancel address form"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full text-frf-forest/70 hover:bg-white hover:text-frf-forest"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {ADDRESS_LABEL_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setForm((f) => ({ ...f, labelPreset: preset }))}
                className={`min-h-10 rounded-full px-3.5 text-xs font-semibold transition ${
                  form.labelPreset === preset
                    ? 'bg-frf-forest text-frf-cream'
                    : 'border border-frf-forest/20 bg-white text-frf-forest hover:border-frf-terracotta'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>

          {form.labelPreset === 'Other' && (
            <input
              type="text"
              maxLength={40}
              value={form.customLabel}
              onChange={(e) => setForm((f) => ({ ...f, customLabel: e.target.value }))}
              placeholder="Custom label (e.g. Farmhouse, Sister's Home)"
              className="h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-stone-900 focus:border-frf-terracotta focus:outline-none"
            />
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <input
              required
              minLength={2}
              maxLength={150}
              value={form.recipientName}
              onChange={(e) => setForm((f) => ({ ...f, recipientName: e.target.value }))}
              placeholder="Recipient full name *"
              className="h-11 rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-stone-900 focus:border-frf-terracotta focus:outline-none"
            />
            <input
              required
              type="tel"
              inputMode="tel"
              value={form.phone}
              onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
              placeholder="Mobile number (+91...) *"
              className="h-11 rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-stone-900 focus:border-frf-terracotta focus:outline-none"
            />
          </div>

          <input
            required
            minLength={3}
            maxLength={200}
            value={form.line1}
            onChange={(e) => setForm((f) => ({ ...f, line1: e.target.value }))}
            placeholder="House / Flat, Street, Locality *"
            className="h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-stone-900 focus:border-frf-terracotta focus:outline-none"
          />

          <div className="grid gap-3 sm:grid-cols-2">
            <input
              maxLength={200}
              value={form.line2}
              onChange={(e) => setForm((f) => ({ ...f, line2: e.target.value }))}
              placeholder="Apartment / Colony (optional)"
              className="h-11 rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-stone-900 focus:border-frf-terracotta focus:outline-none"
            />
            <input
              maxLength={150}
              value={form.landmark}
              onChange={(e) => setForm((f) => ({ ...f, landmark: e.target.value }))}
              placeholder="Landmark (optional)"
              className="h-11 rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-stone-900 focus:border-frf-terracotta focus:outline-none"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <input
              required
              maxLength={10}
              value={form.pincode}
              onChange={(e) => setForm((f) => ({ ...f, pincode: e.target.value }))}
              placeholder="PIN / Postal code *"
              className="h-11 rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-stone-900 focus:border-frf-terracotta focus:outline-none"
            />
            <input
              required
              maxLength={100}
              value={form.city}
              onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
              placeholder="City *"
              className="h-11 rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-stone-900 focus:border-frf-terracotta focus:outline-none"
            />
            <input
              required
              maxLength={100}
              value={form.state}
              onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))}
              placeholder="State / Province *"
              className="h-11 rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-stone-900 focus:border-frf-terracotta focus:outline-none"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-frf-forest">
            <input
              type="checkbox"
              checked={form.isDefault}
              onChange={(e) => setForm((f) => ({ ...f, isDefault: e.target.checked }))}
              className="h-4 w-4 rounded border-stone-300 accent-frf-forest"
            />
            <span>Make this my default delivery address</span>
          </label>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={closeForm}
              className="inline-flex min-h-11 items-center rounded-full border border-stone-300 bg-white px-5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-11 items-center rounded-full bg-frf-forest px-6 text-xs font-semibold text-frf-cream hover:bg-frf-terracotta disabled:opacity-50"
            >
              {submitting ? 'Saving…' : editingId ? 'Update Address' : 'Save Address'}
            </button>
          </div>
        </form>
      )}

      {addresses.length === 0 ? (
        <div className="mt-5 rounded-2xl border border-dashed border-frf-forest/20 bg-white/70 px-5 py-8 text-center">
          <p className="text-sm font-semibold text-frf-forest">No saved addresses yet</p>
          <p className="mt-1 text-xs text-frf-forest/65">
            Save your Home or Office address here (or at checkout) to skip typing on future orders.
          </p>
        </div>
      ) : (
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {addresses.map((addr) => (
            <div
              key={addr.id}
              className={`flex flex-col justify-between gap-3 rounded-2xl border p-4 ${
                addr.is_default
                  ? 'border-frf-forest/35 bg-white ring-1 ring-frf-forest/15'
                  : 'border-frf-forest/12 bg-white'
              }`}
            >
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full bg-frf-cream px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-frf-forest">
                    {addr.label}
                  </span>
                  {addr.is_default && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                      <Star className="h-2.5 w-2.5 fill-emerald-700 text-emerald-700" />
                      Default
                    </span>
                  )}
                </div>
                <p className="mt-2 text-sm font-bold text-frf-forest">{addr.recipient_name}</p>
                <p className="font-mono text-xs text-frf-forest/70">{addr.phone_e164}</p>
                <p className="mt-1.5 text-xs leading-relaxed text-frf-forest/80">
                  {addr.line1}
                  {addr.line2 ? `, ${addr.line2}` : ''}
                  {addr.landmark ? ` (${addr.landmark})` : ''}
                  <br />
                  {addr.city}, {addr.state} – <span className="font-mono font-semibold">{addr.pincode}</span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-frf-forest/8 pt-3">
                {!addr.is_default && (
                  <button
                    type="button"
                    disabled={busyId === addr.id}
                    onClick={() => void handleSetDefault(addr.id)}
                    className="inline-flex min-h-10 items-center rounded-full border border-frf-forest/20 bg-white px-3 text-[11px] font-semibold text-frf-forest hover:border-frf-terracotta hover:text-frf-terracotta disabled:opacity-50"
                  >
                    Set Default
                  </button>
                )}
                <button
                  type="button"
                  disabled={busyId === addr.id}
                  onClick={() => openEditForm(addr)}
                  className="inline-flex min-h-10 items-center gap-1 rounded-full border border-frf-forest/20 bg-white px-3 text-[11px] font-semibold text-frf-forest hover:border-frf-terracotta hover:text-frf-terracotta disabled:opacity-50"
                >
                  <Pencil className="h-3 w-3" />
                  Edit
                </button>
                <button
                  type="button"
                  disabled={busyId === addr.id}
                  onClick={() => void handleDelete(addr)}
                  className="inline-flex min-h-10 items-center gap-1 rounded-full border border-rose-200 bg-rose-50/70 px-3 text-[11px] font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                >
                  <Trash2 className="h-3 w-3" />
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
