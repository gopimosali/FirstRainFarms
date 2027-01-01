'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Gift,
  Globe,
  Lock,
  MapPin,
  Plus,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ShareCartButton } from '@/components/store/share-cart-button';
import type { SavedAddressDto } from '@/lib/account/addresses';
import { formatInrFromPaise } from '@/lib/tax/gst';
import { useCartDrawerStore } from '@/stores/cart-drawer-store';
import { useCheckoutStore } from '@/stores/checkout-store';
import { useDeliveryContextStore } from '@/stores/delivery-context-store';

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on?: (event: string, handler: (response: { error?: { description?: string } }) => void) => void;
    };
  }
}

interface AccountAddressesPayload {
  ok: boolean;
  profile: {
    name: string;
    email: string | null;
    phone_e164: string | null;
  };
  addresses: SavedAddressDto[];
  last_order_shipping: {
    recipient_name: string;
    phone_e164: string;
    destination_country_code: string;
    line1: string;
    line2: string | null;
    city: string;
    state: string;
    pincode: string;
  } | null;
}

function normalizeIndiaMobileDigits(raw: string, prevDigits = ''): string {
  // Ignore an accidental 11th keystroke while typing at the end of a 10-digit number
  if (
    prevDigits.length === 10 &&
    raw.length === 11 &&
    raw.startsWith(prevDigits) &&
    /^\d{11}$/.test(raw)
  ) {
    return prevDigits;
  }
  const digits = raw.replace(/[^\d]/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export default function CheckoutPage() {
  const router = useRouter();
  const { items, hydrateFromServer, gift_mode_draft, gift_message_draft, clearCartOnServer } =
    useCartDrawerStore();
  const { destination_country_code, delivery_pincode, setDeliveryLocation } =
    useDeliveryContextStore();
  const { idempotency_key, resetCheckout } = useCheckoutStore();
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Account auto-populate & saved address state
  const [authLoaded, setAuthLoaded] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [savedAddresses, setSavedAddresses] = useState<SavedAddressDto[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [saveAddressChecked, setSaveAddressChecked] = useState(false);
  // Guest checkout: shown after checking mobile/email when no existing account is found (checked by default)
  const [createAccountChecked, setCreateAccountChecked] = useState(true);
  const [accountCheckStatus, setAccountCheckStatus] = useState<'idle' | 'exists' | 'not_found'>('idle');
  const lastCheckedContactRef = useRef<string | null>(null);
  const accountCheckSeqRef = useRef(0);
  const accountCheckAbortRef = useRef<AbortController | null>(null);
  const contactSectionRef = useRef<HTMLDivElement | null>(null);

  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [line1, setLine1] = useState('');
  const [line2, setLine2] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('Telangana');
  const [pincodeDraft, setPincodeDraft] = useState<string | null>(null);
  const [couponCode, setCouponCode] = useState('');
  const [razorpayEnabled, setRazorpayEnabled] = useState(false);
  const [paymentMethodsLoaded, setPaymentMethodsLoaded] = useState(false);
  const [quote, setQuote] = useState<{
    for_key: string;
    shipping_fee_paise: number;
    subtotal_paise: number;
    billable_weight_grams: number;
    free_shipping_threshold_paise?: number | null;
    carrier_label?: string | null;
    distance_km?: number | null;
    error?: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lastAutoFilledPinRef = useRef<string | null>(null);
  const hasHydratedAccountRef = useRef(false);
  const userTouchedFormRef = useRef(false);
  const initialCountryRef = useRef(destination_country_code);
  const lastSubmittedFingerprintRef = useRef<string | null>(null);

  const isExport = destination_country_code !== 'IN';
  const indianPhoneDigits = !isExport ? normalizeIndiaMobileDigits(customerPhone) : '';
  const effectiveCustomerPhone = !isExport
    ? indianPhoneDigits
      ? `+91${indianPhoneDigits}`
      : ''
    : customerPhone.trim();
  const pincode = pincodeDraft ?? (!isExport ? (delivery_pincode ?? '') : '');
  const normalizedDomesticPin = !isExport && /^\d{6}$/.test(pincode.trim()) ? pincode.trim() : '';
  const currentQuoteKey = `${destination_country_code}|${normalizedDomesticPin}`;
  const activeQuote = quote?.for_key === currentQuoteKey ? quote : null;
  const domesticPinIncomplete = !isExport && !normalizedDomesticPin;

  const subtotalPaise = useMemo(
    () => items.reduce((sum, i) => sum + i.unit_price_paise * i.quantity, 0),
    [items],
  );

  const applySavedAddressToForm = useCallback(
    (addr: SavedAddressDto) => {
      setSelectedAddressId(addr.id);
      setCustomerName(addr.recipient_name);
      setCustomerPhone(
        destination_country_code === 'IN'
          ? normalizeIndiaMobileDigits(addr.phone_e164)
          : addr.phone_e164,
      );
      setLine1(addr.line1);
      setLine2(
        [addr.line2, addr.landmark]
          .map((v) => v?.trim())
          .filter(Boolean)
          .join(', '),
      );
      setCity(addr.city);
      setStateName(addr.state);
      setPincodeDraft(addr.pincode);
      setSaveAddressChecked(false);

      // Prevent the shipping quote auto-fill from clobbering the user's saved city/state
      if (/^\d{6}$/.test(addr.pincode.trim())) {
        lastAutoFilledPinRef.current = addr.pincode.trim();
        if (destination_country_code === 'IN') {
          setDeliveryLocation({
            destination_country_code: 'IN',
            delivery_pincode: addr.pincode.trim(),
          });
        }
      }
    },
    [destination_country_code, setDeliveryLocation],
  );

  // Always refresh live cart from server on mount so post-login redirects trigger guest->user cart merge
  useEffect(() => {
    void hydrateFromServer({ force: true });
  }, [hydrateFromServer]);

  // Load live Razorpay checkout availability from Admin Store Settings
  useEffect(() => {
    const ctrl = new AbortController();
    fetch('/api/checkout/payment-methods', {
      credentials: 'include',
      cache: 'no-store',
      signal: ctrl.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { ok?: boolean; razorpay_enabled?: boolean } | null) => {
        if (ctrl.signal.aborted) return;
        setRazorpayEnabled(Boolean(data?.ok && data.razorpay_enabled));
        setPaymentMethodsLoaded(true);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setPaymentMethodsLoaded(true);
      });
    return () => ctrl.abort();
  }, []);

  // Auto-populate customer profile details & saved addresses for logged-in users
  useEffect(() => {
    if (hasHydratedAccountRef.current) return;

    const ctrl = new AbortController();
    const initialCountry = initialCountryRef.current;

    fetch('/api/account/addresses', {
      credentials: 'include',
      cache: 'no-store',
      signal: ctrl.signal,
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as AccountAddressesPayload;
      })
      .then((data) => {
        if (ctrl.signal.aborted) return;
        hasHydratedAccountRef.current = true;
        setAuthLoaded(true);
        if (!data?.ok) {
          setIsAuthenticated(false);
          return;
        }
        setIsAuthenticated(true);
        setSavedAddresses(data.addresses);

        // Never overwrite fields if the shopper already started typing
        if (userTouchedFormRef.current) return;

        if (data.profile.email) {
          setCustomerEmail((prev) => prev || data.profile.email || '');
        }

        const preferredSaved =
          initialCountry === 'IN'
            ? (data.addresses.find((a) => /^\d{6}$/.test(a.pincode.trim())) ?? null)
            : (data.addresses.find(
                (a) => !a.phone_e164.startsWith('+91') || !/^\d{6}$/.test(a.pincode.trim()),
              ) ?? null);

        if (preferredSaved) {
          applySavedAddressToForm(preferredSaved);
          return;
        }

        // Fallback to profile contact fields + last order shipping (if same country)
        if (data.profile.name) {
          setCustomerName((prev) => prev || data.profile.name);
        }
        if (data.profile.phone_e164) {
          const formatted =
            initialCountry === 'IN'
              ? normalizeIndiaMobileDigits(data.profile.phone_e164)
              : data.profile.phone_e164;
          setCustomerPhone((prev) => prev || formatted);
        }

        const last = data.last_order_shipping;
        if (last && last.destination_country_code === initialCountry) {
          if (last.recipient_name) setCustomerName((prev) => prev || last.recipient_name);
          if (last.phone_e164) {
            const formattedLast =
              initialCountry === 'IN'
                ? normalizeIndiaMobileDigits(last.phone_e164)
                : last.phone_e164;
            setCustomerPhone((prev) => prev || formattedLast);
          }
          setLine1((prev) => prev || last.line1);
          setLine2((prev) => prev || last.line2 || '');
          if (last.city) setCity((prev) => prev || last.city);
          if (last.state) setStateName((prev) => (prev === 'Telangana' || !prev ? last.state : prev));
          if (last.pincode) {
            setPincodeDraft((prev) => prev ?? last.pincode);
            if (/^\d{6}$/.test(last.pincode.trim())) {
              lastAutoFilledPinRef.current = last.pincode.trim();
            }
          }
        }

        // First-time address saver: default checkbox ON so logged-in users save effortlessly
        if (data.addresses.length === 0) {
          setSaveAddressChecked(true);
        }
      })
      .catch(() => {
        if (ctrl.signal.aborted) return;
        hasHydratedAccountRef.current = true;
        setAuthLoaded(true);
      });

    return () => {
      ctrl.abort();
    };
  }, [applySavedAddressToForm]);

  useEffect(() => {
    if (items.length === 0 || domesticPinIncomplete) return;
    const ctrl = new AbortController();
    fetch('/api/shipping/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        destination_country_code,
        pincode: normalizedDomesticPin || undefined,
        items: items.map((i) => ({ variant_id: i.variant_id, quantity: i.quantity })),
      }),
      signal: ctrl.signal,
    })
      .then((r) => r.json())
      .then((data) => {
        if (data.serviceable) {
          setQuote({
            for_key: currentQuoteKey,
            shipping_fee_paise: data.shipping_fee_paise,
            subtotal_paise: data.subtotal_paise,
            billable_weight_grams: data.billable_weight_grams,
            free_shipping_threshold_paise:
              typeof data.free_shipping_threshold_paise === 'number'
                ? data.free_shipping_threshold_paise
                : null,
            carrier_label: data.carrier_label ?? null,
            distance_km: typeof data.distance_km === 'number' ? data.distance_km : null,
          });
          if (data.pincode_info && normalizedDomesticPin && lastAutoFilledPinRef.current !== normalizedDomesticPin) {
            lastAutoFilledPinRef.current = normalizedDomesticPin;
            setCity(data.pincode_info.city);
            setStateName(data.pincode_info.state);
          }
        } else {
          setQuote({
            for_key: currentQuoteKey,
            shipping_fee_paise: 0,
            subtotal_paise: subtotalPaise,
            billable_weight_grams: 0,
            error: data.error ?? 'Delivery is not available for this location.',
          });
        }
      })
      .catch(() => {
        if (ctrl.signal.aborted) return;
        setQuote({
          for_key: currentQuoteKey,
          shipping_fee_paise: 0,
          subtotal_paise: subtotalPaise,
          billable_weight_grams: 0,
          error: 'Could not verify delivery right now. Please check your connection and try again.',
        });
      });
    return () => ctrl.abort();
  }, [
    items,
    destination_country_code,
    normalizedDomesticPin,
    domesticPinIncomplete,
    currentQuoteKey,
    subtotalPaise,
  ]);

  const selectedAddress = useMemo(
    () => savedAddresses.find((a) => a.id === selectedAddressId) ?? null,
    [savedAddresses, selectedAddressId],
  );

  const isEditingSelectedAddress = useMemo(() => {
    if (!selectedAddress) return false;
    const savedLine2 = [selectedAddress.line2, selectedAddress.landmark]
      .map((v) => v?.trim())
      .filter(Boolean)
      .join(', ');
    return (
      customerName.trim() !== selectedAddress.recipient_name.trim() ||
      effectiveCustomerPhone !== selectedAddress.phone_e164.trim() ||
      line1.trim() !== selectedAddress.line1.trim() ||
      line2.trim() !== savedLine2 ||
      city.trim() !== selectedAddress.city.trim() ||
      stateName.trim() !== selectedAddress.state.trim() ||
      pincode.trim() !== selectedAddress.pincode.trim()
    );
  }, [
    selectedAddress,
    customerName,
    effectiveCustomerPhone,
    line1,
    line2,
    city,
    stateName,
    pincode,
  ]);

  async function persistCurrentAddress(): Promise<SavedAddressDto | null> {
    if (!isAuthenticated) return null;
    if (
      customerName.trim().length < 2 ||
      effectiveCustomerPhone.length < 8 ||
      line1.trim().length < 3 ||
      city.trim().length < 2 ||
      stateName.trim().length < 2 ||
      pincode.trim().length < 3
    ) {
      return null;
    }

    try {
      const res = await fetch('/api/account/addresses', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          label: selectedAddress?.label ?? 'Home',
          recipient_name: customerName.trim(),
          phone: effectiveCustomerPhone,
          line1: line1.trim(),
          line2: line2.trim() || null,
          city: city.trim(),
          state: stateName.trim(),
          pincode: pincode.trim(),
          is_default: savedAddresses.length === 0,
          upsert_matching: true,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        address?: SavedAddressDto;
      };
      if (!res.ok || !data.ok || !data.address) return null;
      const saved = data.address;
      setSavedAddresses((prev) => [saved, ...prev.filter((a) => a.id !== saved.id)]);
      setSelectedAddressId(saved.id);
      return saved;
    } catch {
      return null;
    }
  }

  function handleUseDifferentAddress() {
    userTouchedFormRef.current = true;
    setSelectedAddressId(null);
    setLine1('');
    setLine2('');
    setCity('');
    setStateName(isExport ? '' : 'Telangana');
    setPincodeDraft('');
    lastAutoFilledPinRef.current = null;
    setSaveAddressChecked(false);
  }

  const checkGuestContactExists = useCallback(
    async (nextPhone: string, nextEmail: string, countryCode: string) => {
      if (!authLoaded || isAuthenticated) return;
      const cleanPhone = nextPhone.trim();
      const cleanEmail = nextEmail.trim().toLowerCase();
      const digits = cleanPhone.replace(/[^\d]/g, '');
      const hasCheckablePhone =
        countryCode === 'IN'
          ? (digits.length === 10 && /^[6-9]/.test(digits)) ||
            (digits.length === 12 && digits.startsWith('91') && /^[6-9]/.test(digits.slice(2)))
          : digits.length >= 8 && digits.length <= 15;
      const hasCheckableEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail);
      if (!hasCheckablePhone && !hasCheckableEmail) {
        accountCheckAbortRef.current?.abort();
        setAccountCheckStatus('idle');
        lastCheckedContactRef.current = null;
        return;
      }

      const key = `${countryCode}|${hasCheckablePhone ? cleanPhone : ''}|${hasCheckableEmail ? cleanEmail : ''}`;
      if (lastCheckedContactRef.current === key) return;
      lastCheckedContactRef.current = key;

      accountCheckAbortRef.current?.abort();
      const ctrl = new AbortController();
      accountCheckAbortRef.current = ctrl;
      const seq = ++accountCheckSeqRef.current;

      try {
        const res = await fetch('/api/checkout/check-account', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phone: hasCheckablePhone ? cleanPhone : null,
            email: hasCheckableEmail ? cleanEmail : null,
            destination_country_code: countryCode,
          }),
          signal: ctrl.signal,
        });
        if (!res.ok || ctrl.signal.aborted || seq !== accountCheckSeqRef.current) return;
        const data = (await res.json().catch(() => ({}))) as { requires_login?: boolean };
        if (ctrl.signal.aborted || seq !== accountCheckSeqRef.current) return;
        setAccountCheckStatus(data.requires_login ? 'exists' : 'not_found');
      } catch {
        // Non-blocking: create-order still enforces the hard server gate
      }
    },
    [authLoaded, isAuthenticated],
  );

  // Debounced live contact check so guests see existing-account or create-account promptly without needing blur
  useEffect(() => {
    if (!authLoaded || isAuthenticated) return;
    const timer = setTimeout(() => {
      void checkGuestContactExists(effectiveCustomerPhone, customerEmail, destination_country_code);
    }, 450);
    return () => clearTimeout(timer);
  }, [
    authLoaded,
    isAuthenticated,
    effectiveCustomerPhone,
    customerEmail,
    destination_country_code,
    checkGuestContactExists,
  ]);

  async function loadRazorpayScript(): Promise<boolean> {
    if (window.Razorpay) return true;
    return new Promise((resolve) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (items.length === 0) return;

    if (!isExport && !/^[6-9]\d{9}$/.test(indianPhoneDigits)) {
      setError('Please enter a valid 10-digit Indian mobile number.');
      contactSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (isExport && effectiveCustomerPhone.replace(/[^\d]/g, '').length < 8) {
      setError('Please enter a valid mobile number with country code.');
      contactSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    const fingerprint = JSON.stringify({
      items: items.map((i) => [i.variant_id, i.quantity]),
      coupon: couponCode.trim().toUpperCase(),
      country: destination_country_code,
      name: customerName.trim(),
      phone: effectiveCustomerPhone,
      email: customerEmail.trim().toLowerCase(),
      line1: line1.trim(),
      line2: line2.trim(),
      city: city.trim(),
      state: stateName.trim(),
      pincode: pincode.trim(),
      gift: gift_mode_draft,
      giftMsg: gift_mode_draft ? gift_message_draft : null,
    });

    // If the shopper dismissed Razorpay and changed cart/coupon/address, rotate the idempotency key
    // so they never get reopened on a stale Razorpay order total.
    let key = idempotency_key;
    if (
      lastSubmittedFingerprintRef.current &&
      lastSubmittedFingerprintRef.current !== fingerprint
    ) {
      resetCheckout();
      key = useCheckoutStore.getState().idempotency_key;
    }
    lastSubmittedFingerprintRef.current = fingerprint;

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/checkout/create-order', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotency_key: key,
          customer_name: customerName,
          customer_email: customerEmail || null,
          customer_phone: effectiveCustomerPhone,
          destination_country_code,
          shipping_address: {
            line1,
            line2: line2 || null,
            city,
            state: stateName,
            pincode,
          },
          coupon_code: couponCode.trim() || null,
          is_gift: gift_mode_draft,
          gift_message: gift_mode_draft ? gift_message_draft : null,
          create_account:
            !isAuthenticated && accountCheckStatus === 'not_found' && createAccountChecked,
          items: items.map((i) => ({ variant_id: i.variant_id, quantity: i.quantity })),
        }),
      });

      const data = (await res.json()) as {
        order_id?: string;
        order_number?: string;
        payment_status?: string;
        payment_mode?: 'RAZORPAY' | 'WALLET';
        amount_due_paise?: number;
        currency?: string;
        razorpay_order_id?: string | null;
        razorpay_key_id?: string | null;
        code?: string;
        error?: string;
      };

      if (!res.ok || !data.order_id) {
        if (data.code === 'EXISTING_ACCOUNT_LOGIN_REQUIRED') {
          setAccountCheckStatus('exists');
          setError(null);
          contactSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          return;
        }
        // Refresh idempotency key on closed/server failures so retries don't collide with a FAILED order
        if (res.status === 409 || res.status >= 500) {
          resetCheckout();
        }
        setError(data.error ?? 'Unable to create order. Please review your details.');
        return;
      }

      // Persist address for logged-in user if opted in (non-blocking — never interrupts order flow)
      if (isAuthenticated && saveAddressChecked) {
        await persistCurrentAddress();
      }

      // 100% wallet paid -> redirect straight to order confirmation page
      if (data.payment_status === 'PAID' || (data.amount_due_paise ?? 0) === 0) {
        await clearCartOnServer();
        resetCheckout();
        router.push(`/order-success/${data.order_id}`);
        return;
      }

      if (!data.razorpay_order_id || !data.razorpay_key_id) {
        setError('Payment gateway is not configured yet. Please try again shortly.');
        return;
      }

      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        setError('Could not load Razorpay checkout. Please check your connection.');
        return;
      }

      const rzp = new window.Razorpay({
        key: data.razorpay_key_id,
        amount: data.amount_due_paise,
        currency: data.currency ?? 'INR',
        name: 'First Rain Farms',
        description: `Order ${data.order_number}`,
        order_id: data.razorpay_order_id,
        prefill: {
          name: customerName,
          email: customerEmail || undefined,
          contact: effectiveCustomerPhone,
        },
        theme: { color: '#1E3F32' },
        modal: {
          ondismiss: () => {
            setIsSubmitting(false);
          },
        },
        handler: async (response?: {
          razorpay_order_id?: string;
          razorpay_payment_id?: string;
          razorpay_signature?: string;
        }) => {
          setIsSubmitting(true);
          lastSubmittedFingerprintRef.current = null;
          // Tamper-proof instant server verification (HMAC signature + direct Razorpay API lookup).
          // Even if the network hiccups here, /order-success polls webhook + ?sync=1 recovery.
          if (
            response?.razorpay_order_id &&
            response?.razorpay_payment_id &&
            response?.razorpay_signature
          ) {
            await fetch('/api/checkout/verify-razorpay', {
              method: 'POST',
              credentials: 'include',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                order_id: data.order_id,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              }),
            }).catch(() => null);
          }
          await clearCartOnServer();
          resetCheckout();
          router.push(`/order-success/${data.order_id}`);
        },
      });
      rzp.on?.('payment.failed', (resp) => {
        const desc = resp?.error?.description;
        setError(
          desc
            ? `Payment could not be completed (${desc}). You can retry below — no duplicate order will be charged.`
            : 'Payment was not completed. Please try again.',
        );
      });
      rzp.open();
    } catch {
      setError('Network error while creating your order. Your card was not charged.');
    } finally {
      setIsSubmitting(false);
    }
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <h1 className="font-heading text-3xl font-bold text-frf-forest">Your cart is empty</h1>
        <p className="mt-2 text-sm text-frf-forest/75">
          Add fresh village harvests before checking out.
        </p>
        <Link
          href="/shop"
          className="mt-6 inline-flex min-h-12 items-center rounded-full bg-frf-forest px-6 text-sm font-semibold text-frf-cream hover:bg-frf-terracotta"
        >
          Shop Village Harvests
        </Link>
      </div>
    );
  }

  const hasQuoteError = Boolean(activeQuote?.error);
  const hasVerifiedQuote = Boolean(activeQuote && !activeQuote.error && !domesticPinIncomplete);
  const shippingFee = hasVerifiedQuote ? activeQuote!.shipping_fee_paise : 0;
  const estTotal = subtotalPaise + shippingFee;
  const freeAboveForPin = hasVerifiedQuote
    ? (activeQuote!.free_shipping_threshold_paise ?? null)
    : null;
  const quotePendingOrBlocked = !hasVerifiedQuote;
  const showSaveAddressPanel =
    isAuthenticated && (!selectedAddressId || isEditingSelectedAddress);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-frf-terracotta">
            Prepaid-Only Secure Checkout
          </p>
          <h1 className="mt-1 font-heading text-3xl font-bold text-frf-forest">
            Complete Your Village Order
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {authLoaded && !isAuthenticated && (
            <Link
              href="/login?next=/checkout"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-frf-forest/20 bg-white px-3.5 text-xs font-semibold text-frf-forest transition hover:border-frf-terracotta hover:text-frf-terracotta sm:px-4"
            >
              <UserCheck className="h-3.5 w-3.5 text-frf-terracotta" />
              <span>
                Sign in to auto-fill<span className="hidden sm:inline"> saved details</span>
              </span>
            </Link>
          )}
          <ShareCartButton variant="pill" />
        </div>
      </div>

      <form onSubmit={handleSubmit} className="grid gap-8 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          {error && (
            <div className="flex items-start gap-2 rounded-2xl border border-frf-terracotta/40 bg-frf-terracotta/10 p-4 text-sm text-frf-terracotta">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Destination & Contact */}
          <div ref={contactSectionRef} className="frf-paper-card space-y-4 rounded-3xl p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-heading text-lg font-bold text-frf-forest">
                1. Contact &amp; Destination
              </h2>
              <select
                aria-label="Shipping country"
                value={destination_country_code}
                onChange={(e) => {
                  userTouchedFormRef.current = true;
                  const nextCountry = e.target.value;
                  const validIndianPin = /^\d{6}$/.test(pincode.trim()) ? pincode.trim() : null;
                  setSelectedAddressId(null);
                  setPincodeDraft(nextCountry === 'IN' ? null : '');
                  setCustomerPhone((prev) =>
                    nextCountry === 'IN'
                      ? normalizeIndiaMobileDigits(prev)
                      : prev && /^\d{10}$/.test(prev)
                        ? `+91${prev}`
                        : prev,
                  );
                  setAccountCheckStatus('idle');
                  lastCheckedContactRef.current = null;
                  setDeliveryLocation({
                    destination_country_code: nextCountry,
                    delivery_pincode: nextCountry === 'IN' ? validIndianPin : null,
                  });
                }}
                className="min-h-10 max-w-full rounded-full border border-frf-forest/20 bg-white px-3 py-1.5 text-xs font-semibold text-frf-forest"
              >
                <option value="IN">India (Domestic)</option>
                <option value="US">United States (Weekly Export)</option>
                <option value="GB">United Kingdom (Weekly Export)</option>
                <option value="AE">UAE (Weekly Export)</option>
                <option value="CA">Canada (Weekly Export)</option>
                <option value="SG">Singapore (Weekly Export)</option>
              </select>
            </div>

            {isExport && (
              <p className="flex items-center gap-2 rounded-xl bg-frf-forest/5 px-3 py-2 text-xs text-frf-forest">
                <Globe className="h-4 w-4 shrink-0 text-frf-terracotta" />
                Zero-Rated LUT Export (0% GST). Joins Friday’s consolidated air shipment.
              </p>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <input
                required
                autoComplete="name"
                value={customerName}
                onChange={(e) => {
                  userTouchedFormRef.current = true;
                  setCustomerName(e.target.value);
                }}
                placeholder="Full name"
                className="h-11 rounded-xl border border-frf-forest/20 bg-white px-3.5 text-sm text-frf-forest focus:border-frf-terracotta focus:outline-none"
              />
              {!isExport ? (
                <div className="flex h-11 items-center overflow-hidden rounded-xl border border-frf-forest/20 bg-white focus-within:border-frf-terracotta">
                  <span
                    aria-hidden="true"
                    className="flex h-full shrink-0 select-none items-center border-r border-frf-forest/15 bg-frf-cream/65 px-3 font-mono text-sm font-semibold text-frf-forest"
                  >
                    +91
                  </span>
                  <input
                    required
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    maxLength={16}
                    pattern="[6-9][0-9]{9}"
                    title="Enter a 10-digit Indian mobile number"
                    aria-label="10-digit Indian mobile number"
                    value={indianPhoneDigits}
                    onChange={(e) => {
                      userTouchedFormRef.current = true;
                      const digits = normalizeIndiaMobileDigits(e.target.value, indianPhoneDigits);
                      setCustomerPhone(digits);
                      setAccountCheckStatus('idle');
                      lastCheckedContactRef.current = null;
                    }}
                    onBlur={() =>
                      void checkGuestContactExists(
                        effectiveCustomerPhone,
                        customerEmail,
                        destination_country_code,
                      )
                    }
                    placeholder="10-digit mobile *"
                    className="h-full min-w-0 flex-1 bg-transparent px-3 text-sm text-frf-forest focus:outline-none"
                  />
                </div>
              ) : (
                <input
                  required
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  aria-label="Mobile number with country code"
                  value={customerPhone}
                  onChange={(e) => {
                    userTouchedFormRef.current = true;
                    setCustomerPhone(e.target.value);
                    setAccountCheckStatus('idle');
                    lastCheckedContactRef.current = null;
                  }}
                  onBlur={() =>
                    void checkGuestContactExists(
                      effectiveCustomerPhone,
                      customerEmail,
                      destination_country_code,
                    )
                  }
                  placeholder="+1 555 123 4567 *"
                  className="h-11 rounded-xl border border-frf-forest/20 bg-white px-3.5 text-sm text-frf-forest focus:border-frf-terracotta focus:outline-none"
                />
              )}
            </div>
            <input
              type="email"
              autoComplete="email"
              value={customerEmail}
              onChange={(e) => {
                userTouchedFormRef.current = true;
                setCustomerEmail(e.target.value);
                setAccountCheckStatus('idle');
                lastCheckedContactRef.current = null;
              }}
              onBlur={() =>
                void checkGuestContactExists(
                  effectiveCustomerPhone,
                  customerEmail,
                  destination_country_code,
                )
              }
              placeholder="Email for invoice & tracking (optional)"
              className="h-11 w-full rounded-xl border border-frf-forest/20 bg-white px-3.5 text-sm text-frf-forest focus:border-frf-terracotta focus:outline-none"
            />

            {!isAuthenticated && accountCheckStatus === 'exists' && (
              <div
                role="alert"
                className="rounded-2xl border border-frf-terracotta/35 bg-[#FDF6F1] p-4 text-xs text-frf-forest"
              >
                <p className="font-heading text-sm font-bold text-frf-forest">
                  Account already exists — please sign in first
                </p>
                <p className="mt-1 leading-relaxed text-frf-forest/80">
                  We found an existing First Rain Farms account for this mobile number or email.
                  Sign in to continue — your current cart is saved and your details will auto-fill.
                </p>
                <Link
                  href="/login?next=/checkout"
                  className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-frf-forest px-5 text-xs font-semibold text-frf-cream transition hover:bg-frf-terracotta"
                >
                  <span>Sign In &amp; Continue Checkout</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}

            {!isAuthenticated && accountCheckStatus === 'not_found' && (
              <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-frf-forest/15 bg-frf-cream/55 px-4 py-3 text-xs text-frf-forest">
                <input
                  type="checkbox"
                  checked={createAccountChecked}
                  onChange={(e) => setCreateAccountChecked(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-frf-forest/30 accent-frf-forest"
                />
                <span>
                  <strong className="font-semibold text-frf-forest">
                    Create an account &amp; save this address
                  </strong>
                  <span className="mt-0.5 block text-[11px] text-frf-forest/70">
                    No password needed — sign in anytime with OTP or Google.
                  </span>
                </span>
              </label>
            )}
          </div>

          {/* Shipping Address */}
          <div className="frf-paper-card space-y-4 rounded-3xl p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-heading text-lg font-bold text-frf-forest">2. Delivery Address</h2>
              {isAuthenticated && (
                <Link
                  href="/account/profile#saved-addresses"
                  className="text-xs font-semibold text-frf-terracotta hover:underline"
                >
                  Manage saved addresses
                </Link>
              )}
            </div>

            {/* Saved Address Picker for Logged-In Users */}
            {isAuthenticated && savedAddresses.length > 0 && (
              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-frf-forest/75">
                  Choose a saved address or enter a new one:
                </p>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {savedAddresses.map((addr) => {
                    const isSelected = selectedAddressId === addr.id;
                    return (
                      <button
                        key={addr.id}
                        type="button"
                        onClick={() => {
                          userTouchedFormRef.current = true;
                          applySavedAddressToForm(addr);
                        }}
                        className={`flex min-h-14 flex-col justify-between rounded-2xl border p-3.5 text-left transition ${
                          isSelected
                            ? 'border-frf-forest bg-frf-forest/[0.04] ring-1 ring-frf-forest'
                            : 'border-frf-forest/15 bg-white hover:border-frf-terracotta/50'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-frf-forest">
                              <MapPin className="h-3.5 w-3.5 shrink-0 text-frf-terracotta" />
                              {addr.recipient_name}
                            </span>
                            {addr.is_default && (
                              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                                Default
                              </span>
                            )}
                          </div>
                          {isSelected && (
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-frf-forest text-frf-cream">
                              <Check className="h-3 w-3" />
                            </span>
                          )}
                        </div>
                        <p className="mt-1 font-mono text-[11px] font-medium text-frf-forest/75">
                          {addr.phone_e164}
                        </p>
                        <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-frf-forest/75">
                          {addr.line1}
                          {addr.line2 ? `, ${addr.line2}` : ''}, {addr.city}, {addr.state} –{' '}
                          <span className="font-mono font-semibold">{addr.pincode}</span>
                        </p>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={handleUseDifferentAddress}
                    className={`flex min-h-14 items-center justify-center gap-2 rounded-2xl border border-dashed p-3.5 text-xs font-semibold transition ${
                      selectedAddressId === null
                        ? 'border-frf-terracotta bg-frf-terracotta/5 text-frf-terracotta'
                        : 'border-frf-forest/25 bg-white text-frf-forest/75 hover:border-frf-terracotta hover:text-frf-terracotta'
                    }`}
                  >
                    <Plus className="h-4 w-4" />
                    Use a different address
                  </button>
                </div>
              </div>
            )}

            <input
              required
              autoComplete="address-line1"
              value={line1}
              onChange={(e) => {
                userTouchedFormRef.current = true;
                setLine1(e.target.value);
              }}
              placeholder="House / Flat, Street, Locality"
              className="h-11 w-full rounded-xl border border-frf-forest/20 bg-white px-3.5 text-sm text-frf-forest focus:border-frf-terracotta focus:outline-none"
            />
            <input
              autoComplete="address-line2"
              value={line2}
              onChange={(e) => {
                userTouchedFormRef.current = true;
                setLine2(e.target.value);
              }}
              placeholder="Apartment, landmark (optional)"
              className="h-11 w-full rounded-xl border border-frf-forest/20 bg-white px-3.5 text-sm text-frf-forest focus:border-frf-terracotta focus:outline-none"
            />
            <div className="grid gap-3 sm:grid-cols-3">
              <input
                required
                inputMode={isExport ? 'text' : 'numeric'}
                autoComplete="postal-code"
                maxLength={isExport ? 10 : 6}
                value={pincode}
                onChange={(e) => {
                  userTouchedFormRef.current = true;
                  setPincodeDraft(e.target.value);
                }}
                placeholder={isExport ? 'ZIP / Postal code' : '6-digit PIN'}
                className="h-11 rounded-xl border border-frf-forest/20 bg-white px-3.5 text-sm text-frf-forest focus:border-frf-terracotta focus:outline-none"
              />
              <input
                required
                value={city}
                onChange={(e) => {
                  userTouchedFormRef.current = true;
                  setCity(e.target.value);
                }}
                placeholder="City"
                className="h-11 rounded-xl border border-frf-forest/20 bg-white px-3.5 text-sm text-frf-forest focus:border-frf-terracotta focus:outline-none"
              />
              <input
                required
                value={stateName}
                onChange={(e) => {
                  userTouchedFormRef.current = true;
                  setStateName(e.target.value);
                }}
                placeholder="State / Province"
                className="h-11 rounded-xl border border-frf-forest/20 bg-white px-3.5 text-sm text-frf-forest focus:border-frf-terracotta focus:outline-none"
              />
            </div>

            {/* Logged-In Save Address Checkbox (Delivery Section — Logged-In Users Only) */}
            {showSaveAddressPanel && (
              <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-frf-forest/12 bg-frf-cream/45 px-4 py-3 text-xs font-semibold text-frf-forest">
                <input
                  type="checkbox"
                  checked={saveAddressChecked}
                  onChange={(e) => setSaveAddressChecked(e.target.checked)}
                  className="h-4 w-4 shrink-0 rounded border-frf-forest/30 accent-frf-forest"
                />
                <span>Save address</span>
              </label>
            )}

            {activeQuote?.error && (
              <p className="text-xs font-medium text-frf-terracotta">{activeQuote.error}</p>
            )}
            {domesticPinIncomplete && (
              <p className="text-xs text-frf-forest/65">
                Enter your 6-digit Indian PIN code to verify delivery and calculate exact km-based
                shipping.
              </p>
            )}
          </div>

          {/* Coupon */}
          <div className="frf-paper-card rounded-3xl p-6">
            <h2 className="font-heading text-base font-bold text-frf-forest">
              3. Promo Code (Optional)
            </h2>
            <input
              value={couponCode}
              onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
              placeholder="Enter coupon code"
              className="mt-3 h-11 w-full rounded-xl border border-frf-forest/20 bg-white px-3.5 text-sm uppercase text-frf-forest focus:border-frf-terracotta focus:outline-none"
            />
          </div>

          {/* Online checkout pause alert when Razorpay is disabled or unconfigured */}
          {paymentMethodsLoaded && !razorpayEnabled && (
            <div
              role="alert"
              className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-medium text-rose-900"
            >
              Online checkout payments are temporarily paused. Please reach out on WhatsApp or try
              again shortly.
            </div>
          )}
        </div>

        {/* Right Summary */}
        <div className="lg:col-span-5">
          <div className="frf-paper-card sticky top-24 rounded-3xl p-6">
            <h2 className="font-heading text-lg font-bold text-frf-forest">Order Summary</h2>
            <ul className="mt-4 divide-y divide-frf-forest/10 text-sm">
              {items.map((item) => (
                <li key={item.variant_id} className="flex justify-between gap-3 py-2.5">
                  <div>
                    <p className="font-semibold text-frf-forest">{item.title}</p>
                    <p className="text-xs text-frf-forest/65">
                      {item.variant_label} × {item.quantity}
                    </p>
                  </div>
                  <p className="font-semibold tabular-nums text-frf-forest">
                    {formatInrFromPaise(item.unit_price_paise * item.quantity)}
                  </p>
                </li>
              ))}
            </ul>

            {gift_mode_draft && (
              <p className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-frf-ochre/15 px-3 py-1.5 text-xs font-semibold text-frf-forest">
                <Gift className="h-3.5 w-3.5 text-frf-terracotta" />
                Gift Mode active (prices hidden on printed packing slip)
              </p>
            )}

            <div className="mt-4 space-y-2 border-t border-frf-forest/10 pt-4 text-sm">
              <div className="flex justify-between">
                <span className="text-frf-forest/75">Subtotal</span>
                <span className="font-semibold tabular-nums">
                  {formatInrFromPaise(subtotalPaise)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-frf-forest/75">
                  Shipping (
                  {domesticPinIncomplete
                    ? 'Enter 6-digit PIN'
                    : hasQuoteError
                      ? 'Not serviceable'
                      : isExport
                        ? 'Weekly Friday Air'
                        : activeQuote?.carrier_label
                          ? `${activeQuote.carrier_label}${activeQuote.distance_km != null ? ` · ${activeQuote.distance_km} km` : ''}`
                          : 'Calculating…'}
                  )
                </span>
                <span className="font-semibold tabular-nums">
                  {domesticPinIncomplete || hasQuoteError
                    ? '—'
                    : !hasVerifiedQuote
                      ? '…'
                      : shippingFee === 0
                        ? 'Free'
                        : formatInrFromPaise(shippingFee)}
                </span>
              </div>
              {!isExport &&
                hasVerifiedQuote &&
                shippingFee > 0 &&
                freeAboveForPin != null &&
                freeAboveForPin > subtotalPaise && (
                  <p className="text-[11px] text-frf-terracotta">
                    Add {formatInrFromPaise(freeAboveForPin - subtotalPaise)} more for free delivery
                    to {normalizedDomesticPin}.
                  </p>
                )}
              <div className="flex justify-between border-t border-frf-forest/10 pt-3 text-base font-bold text-frf-forest">
                <span>Total (Server-Verified)</span>
                <span className="font-heading text-xl tabular-nums">
                  {domesticPinIncomplete || hasQuoteError
                    ? '—'
                    : !hasVerifiedQuote
                      ? '…'
                      : formatInrFromPaise(estTotal)}
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={
                isSubmitting ||
                quotePendingOrBlocked ||
                !paymentMethodsLoaded ||
                !razorpayEnabled ||
                (!isAuthenticated && accountCheckStatus === 'exists')
              }
              className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-frf-forest px-6 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-frf-terracotta disabled:cursor-not-allowed disabled:bg-frf-forest/35"
            >
              <Lock className="h-4 w-4" />
              {isSubmitting
                ? 'Placing Your Order…'
                : !isAuthenticated && accountCheckStatus === 'exists'
                  ? 'Please Sign In First'
                  : 'Pay Securely (UPI / Cards)'}
            </button>

            {!isAuthenticated && accountCheckStatus === 'exists' && (
              <p className="mt-2.5 text-center text-xs font-medium text-frf-terracotta">
                Account found for this mobile/email.{' '}
                <Link href="/login?next=/checkout" className="font-bold underline">
                  Sign in to continue
                </Link>
              </p>
            )}

            <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-frf-forest/65">
              <ShieldCheck className="h-3.5 w-3.5 text-frf-sage" />
              Razorpay UPI · Cards · Netbanking · Seller of Record: First Rain Farms
            </p>
          </div>
        </div>
      </form>
    </div>
  );
}
