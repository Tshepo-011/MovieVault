import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { Check, Crown, RefreshCw, X } from 'lucide-react';
import type { MembershipPlan, PremierePricing } from '../types/movie';

const EMBED_PLAN_IDS: Record<BillingCycle, string> = {
  weekly: 'plan_ptC579J5X3eh4',
  monthly: 'plan_0si4b7bcEAHiI',
  annual: 'plan_eQuubSwyIVJxX',
};
const WHOP_ELEMENTS_SCRIPT_SRC = 'https://cdn.whop.com/elements/amber/elements.js';

interface WhopCheckoutInstance {
  create: (elementType: 'checkout') => {
    mount: (selectorOrElement: string | HTMLElement) => void;
    unmount?: () => void;
  };
}

interface WhopElementsClient {
  checkout: {
    create: (options: {
      plan: string;
      metadata?: Record<string, string>;
      returnUrl?: string;
      onComplete?: (event?: unknown) => void;
    }) => WhopCheckoutInstance;
  };
}

declare global {
  interface Window {
    WhopElements?: () => WhopElementsClient;
  }
}

function ensureWhopElementsLoaded(): Promise<() => WhopElementsClient> {
  if (typeof window.WhopElements === 'function') {
    return Promise.resolve(window.WhopElements);
  }

  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-whop-elements]');
    if (existing) {
      const startedAt = Date.now();
      const poll = window.setInterval(() => {
        if (typeof window.WhopElements === 'function') {
          window.clearInterval(poll);
          resolve(window.WhopElements);
        } else if (Date.now() - startedAt > 10000) {
          window.clearInterval(poll);
          reject(new Error('Timed out waiting for Whop checkout script.'));
        }
      }, 100);
      return;
    }

    const script = document.createElement('script');
    script.src = WHOP_ELEMENTS_SCRIPT_SRC;
    script.setAttribute('data-whop-elements', '');
    script.async = true;
    script.onload = () => {
      if (typeof window.WhopElements === 'function') {
        resolve(window.WhopElements);
      } else {
        reject(new Error('WhopElements failed to initialize.'));
      }
    };
    script.onerror = () => reject(new Error('Failed to load Whop checkout script.'));
    document.head.appendChild(script);
  });
}

interface PremiereSectionProps {
  user: User | null;
  userPlan: MembershipPlan;
  isAdmin: boolean;
  pricing?: PremierePricing;
  standalone?: boolean;
  onOpenAuth: () => void;
  onUpdatePlan?: (nextPlan: MembershipPlan) => Promise<void>;
  onToast?: (message: string) => void;
}

const DEFAULT_PRICING: PremierePricing = {
  weeklyPrice: 2.49,
  monthlyPrice: 6.99,
  annualPrice: 59.99,
  currencySymbol: 'ZAR',
};

type BillingCycle = 'weekly' | 'monthly' | 'annual';

interface WhopStatus {
  checkoutConfigured: boolean;
  configuredPlans: Record<BillingCycle, boolean>;
}

export function PremiereSection({
  user,
  userPlan,
  isAdmin,
  pricing = DEFAULT_PRICING,
  standalone = false,
  onOpenAuth,
  onUpdatePlan,
  onToast,
}: PremiereSectionProps) {
  const [selectedCycle, setSelectedCycle] = useState<BillingCycle>('monthly');
  const [updatingPlan, setUpdatingPlan] = useState(false);
  const [syncingMembership, setSyncingMembership] = useState(false);
  const [embedCycle, setEmbedCycle] = useState<BillingCycle | null>(null);
  const [embedError, setEmbedError] = useState<string | null>(null);
  const [billingNotice, setBillingNotice] = useState<string | null>(null);
  const [whopStatus, setWhopStatus] = useState<WhopStatus>({
    checkoutConfigured: false,
    configuredPlans: { weekly: true, monthly: true, annual: true },
  });
  const whopCheckoutRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    void fetch('/api/whop/status')
      .then((res) => (res.ok ? (res.json() as Promise<WhopStatus>) : null))
      .then((data) => {
        if (active && data) {
          setWhopStatus(data);
        }
      })
      .catch(() => {
        // Ignore network errors on status check
      });
    return () => {
      active = false;
    };
  }, []);

  const isPremiere = userPlan === 'premiere';

  const handleVerifyMembership = useCallback(async () => {
    if (!user) {
      onOpenAuth();
      return;
    }
    setBillingNotice(null);
    setSyncingMembership(true);
    try {
      const token = await user.getIdToken();
      const resp = await fetch('/api/whop/sync', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const data = (await resp.json().catch(() => null)) as {
        active?: boolean;
        error?: string;
      } | null;

      if (!resp.ok) {
        setBillingNotice(data?.error || 'Could not verify Whop membership right now.');
        return;
      }

      if (data?.active) {
        setEmbedCycle(null);
        setBillingNotice('Whop payment verified — Premiere ad-free streaming is now active.');
        onToast?.('Premiere activated — ads removed on your account.');
      } else {
        setBillingNotice(
          'No active Whop Premiere membership found for your account yet. Complete checkout or wait a moment for confirmation.'
        );
      }
    } catch {
      setBillingNotice('Unable to reach the verification server. Please try again.');
    } finally {
      setSyncingMembership(false);
    }
  }, [onOpenAuth, onToast, user]);

  useEffect(() => {
    if (!embedCycle || !user || isPremiere) return;
    const container = whopCheckoutRef.current;
    if (!container) return;

    const activeCycle = embedCycle;
    const planId = EMBED_PLAN_IDS[activeCycle];
    let cancelled = false;
    let mountedElement: { unmount?: () => void } | null = null;
    setEmbedError(null);

    void ensureWhopElementsLoaded()
      .then((WhopElements) => {
        if (cancelled || !whopCheckoutRef.current) return;
        whopCheckoutRef.current.replaceChildren();
        const checkout = WhopElements().checkout.create({
          plan: planId,
          metadata: {
            firebaseUid: user.uid,
            planCycle: activeCycle,
          },
          returnUrl: `${window.location.origin}/?view=premiere&whop_return=1`,
          onComplete: () => {
            void handleVerifyMembership();
          },
        });
        const element = checkout.create('checkout');
        mountedElement = element;
        element.mount('#whop-checkout');
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setEmbedError(
            error instanceof Error ? error.message : 'Unable to load Whop embedded checkout.'
          );
        }
      });

    return () => {
      cancelled = true;
      try {
        mountedElement?.unmount?.();
      } catch {
        // Ignore cleanup errors
      }
      if (container) {
        container.replaceChildren();
      }
    };
  }, [embedCycle, handleVerifyMembership, isPremiere, user]);

  useEffect(() => {
    if (!embedCycle || !user || isPremiere) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setEmbedCycle(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [embedCycle, isPremiere, user]);

  const rawSym = pricing.currencySymbol?.trim();
  const sym = rawSym && rawSym !== '$' ? rawSym : 'ZAR';
  const prefix = /^[A-Za-z]{2,}$/.test(sym) ? `${sym} ` : sym;
  const weeklyValue = Math.max(0, Number(pricing.weeklyPrice) || 0);
  const monthlyValue = Math.max(0, Number(pricing.monthlyPrice) || 0);
  const annualValue = Math.max(0, Number(pricing.annualPrice) || 0);
  const annualBaseline = monthlyValue * 12;
  const annualSavings = Math.max(0, annualBaseline - annualValue);
  const savingsPercent =
    annualBaseline > 0 ? Math.max(0, Math.round((annualSavings / annualBaseline) * 100)) : 0;

  const plans: {
    id: BillingCycle;
    title: string;
    eyebrow: string;
    price: string;
    period: string;
    note: string;
  }[] = [
    {
      id: 'weekly',
      title: 'Premiere Weekly',
      eyebrow: 'Short-Term Pass',
      price: `${prefix}${weeklyValue.toFixed(2)}`,
      period: '/ week',
      note: 'Billed weekly · Cancel anytime · Instant ad removal',
    },
    {
      id: 'monthly',
      title: 'Premiere Monthly',
      eyebrow: 'Most Popular',
      price: `${prefix}${monthlyValue.toFixed(2)}`,
      period: '/ month',
      note: 'Billed monthly · Cancel anytime · Instant ad removal',
    },
    {
      id: 'annual',
      title: 'Premiere Annual',
      eyebrow: savingsPercent > 0 ? `Save ${savingsPercent}%` : 'Best Value',
      price: `${prefix}${annualValue.toFixed(2)}`,
      period: '/ year',
      note:
        annualSavings > 0
          ? `${prefix}${(annualValue / 12).toFixed(2)}/mo billed annually · Save ${prefix}${annualSavings.toFixed(2)} a year`
          : `${prefix}${(annualValue / 12).toFixed(2)}/mo billed annually · Instant ad removal`,
    },
  ];

  const handleAdminToggle = async () => {
    if (!user || !isAdmin || !onUpdatePlan) return;
    setBillingNotice(null);
    setUpdatingPlan(true);
    try {
      await onUpdatePlan(isPremiere ? 'free' : 'premiere');
    } finally {
      setUpdatingPlan(false);
    }
  };

  const handlePremiereAction = (cycle: BillingCycle) => {
    setSelectedCycle(cycle);
    setBillingNotice(null);

    if (!user) {
      onOpenAuth();
      return;
    }

    setEmbedCycle(cycle);
  };

  return (
    <section
      aria-label="MovieVault Premiere Ad-Free Plans"
      className={
        standalone
          ? 'max-w-[1440px] mx-auto px-4 sm:px-8 py-10 sm:py-14'
          : 'border-t border-[#1E1E1E] pt-12'
      }
    >
      {/* Header Row */}
      <div className="mb-8 pb-5 border-b border-[#1E1E1E] flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#E50914] mb-2">
            Ad-Free Membership
          </p>
          {standalone ? (
            <h1 className="font-display text-3xl sm:text-5xl font-bold text-[#FFFFFF] tracking-tight">
              Watch Every Film Without Ads
            </h1>
          ) : (
            <h2 className="font-display text-2xl sm:text-4xl font-bold text-[#FFFFFF] tracking-tight">
              Go Ad-Free with Premiere
            </h2>
          )}
          <p className="mt-2 text-sm sm:text-base text-[#BDBDBD] leading-relaxed">
            Remove all pre-roll and mid-roll advertisements across the entire MovieVault catalog with transparent weekly, monthly, and annual plans.
          </p>
        </div>

        {user && !isPremiere && whopStatus.checkoutConfigured && (
          <button
            type="button"
            disabled={syncingMembership}
            onClick={() => void handleVerifyMembership()}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#202020] hover:bg-[#2C2C2C] border border-[#333333] text-[#FFFFFF] text-xs font-semibold rounded-lg transition-colors cursor-pointer self-start md:self-auto shrink-0 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingMembership ? 'animate-spin' : ''}`} />
            <span>{syncingMembership ? 'Checking Payment...' : 'Check Payment Status'}</span>
          </button>
        )}
      </div>

      {/* Expanded Premiere Plans: Weekly, Monthly, Annual */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
        {plans.map((plan) => {
          const isSelected = selectedCycle === plan.id;
          return (
            <div
              key={plan.id}
              onClick={() => setSelectedCycle(plan.id)}
              className={`bg-[#151515] rounded-xl p-6 sm:p-7 flex flex-col justify-between gap-6 border transition-colors cursor-pointer ${
                isSelected
                  ? 'border-[#E50914]'
                  : 'border-[#262626] hover:border-[#404040]'
              }`}
            >
              <div>
                <div className="flex items-baseline justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Crown className="w-4 h-4 text-[#E50914] shrink-0" aria-hidden="true" />
                    <h3 className="font-display text-xl sm:text-2xl font-bold text-[#FFFFFF]">
                      {plan.title}
                    </h3>
                  </div>
                  <span className="text-xs font-semibold text-[#E50914] shrink-0">
                    {user && isPremiere ? 'Active Plan' : plan.eyebrow}
                  </span>
                </div>

                <div className="mt-4 flex flex-wrap items-baseline gap-2 tabular-nums">
                  <span className="font-display text-4xl font-bold text-[#FFFFFF]">
                    {plan.price}
                  </span>
                  <span className="text-sm text-[#BDBDBD]">{plan.period}</span>
                </div>
                <p className="mt-2 text-xs text-[#BDBDBD] tabular-nums leading-relaxed">
                  {plan.note}
                </p>

                <ul className="mt-6 pt-5 border-t border-[#242424] flex flex-col gap-3 text-sm text-[#FFFFFF]">
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#E50914] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>Zero pre-roll or mid-roll ads</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#E50914] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>Instant playback with no breaks</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#E50914] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>Ad-free across web, mobile &amp; TV</span>
                  </li>
                </ul>
              </div>

              <div className="pt-2">
                {!user ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedCycle(plan.id);
                      onOpenAuth();
                    }}
                    className={`w-full px-5 py-3 text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#E50914] hover:bg-[#C40711] text-[#FFFFFF]'
                        : 'bg-[#202020] hover:bg-[#2C2C2C] border border-[#333333] text-[#FFFFFF]'
                    }`}
                  >
                    Sign In — {plan.price} {plan.period}
                  </button>
                ) : isPremiere ? (
                  <div className="w-full px-5 py-3 bg-[#202020] border border-[#E50914] text-[#FFFFFF] text-sm font-semibold rounded-lg text-center">
                    Premiere Active
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={updatingPlan}
                    onClick={(e) => {
                      e.stopPropagation();
                      handlePremiereAction(plan.id);
                    }}
                    className={`w-full px-5 py-3 disabled:opacity-60 text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#E50914] hover:bg-[#C40711] text-[#FFFFFF]'
                        : 'bg-[#202020] hover:bg-[#2C2C2C] border border-[#333333] text-[#FFFFFF]'
                    }`}
                  >
                    {updatingPlan
                      ? 'Activating Premiere...'
                      : `Checkout ${plan.title.replace('Premiere ', '')} — ${plan.price}`}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Full-Screen Embedded Whop Checkout for Premiere Weekly, Monthly & Annual */}
      {embedCycle && user && !isPremiere && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Premiere ${embedCycle === 'weekly' ? 'Weekly' : embedCycle === 'monthly' ? 'Monthly' : 'Annual'} Checkout`}
          className="fixed inset-0 z-50 bg-[#080808] flex flex-col"
        >
          <div className="bg-[#151515] border-b border-[#262626] px-4 sm:px-8 py-4 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3">
              <Crown className="w-5 h-5 text-[#E50914] shrink-0" aria-hidden="true" />
              <div>
                <h3 className="font-display text-xl sm:text-2xl font-bold text-[#FFFFFF]">
                  Premiere {embedCycle === 'weekly' ? 'Weekly' : embedCycle === 'monthly' ? 'Monthly' : 'Annual'} Checkout
                </h3>
                <p className="text-xs text-[#BDBDBD]">
                  Complete your payment below. Your Premiere membership activates automatically once verified.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={syncingMembership}
                onClick={() => void handleVerifyMembership()}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#202020] hover:bg-[#2C2C2C] border border-[#333333] text-[#FFFFFF] text-xs font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingMembership ? 'animate-spin' : ''}`} />
                <span>{syncingMembership ? 'Verifying...' : "I've Paid — Verify"}</span>
              </button>
              <button
                type="button"
                onClick={() => setEmbedCycle(null)}
                aria-label="Close embedded checkout"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#202020] hover:bg-[#E50914] border border-[#333333] hover:border-[#E50914] text-[#FFFFFF] text-xs font-semibold rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
                <span>Close</span>
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-8 pb-12">
            {embedError ? (
              <div className="max-w-xl mx-auto my-8 p-6 bg-[#2A1215] border border-[#E50914] rounded-xl text-sm text-[#FFFFFF]">
                {embedError}
              </div>
            ) : (
              <div
                id="whop-checkout"
                ref={whopCheckoutRef}
                className="w-full max-w-4xl mx-auto rounded-xl bg-[#151515] border border-[#262626]"
              />
            )}
          </div>
        </div>
      )}

      {isAdmin && onUpdatePlan && user && (
        <div className="mt-5 flex justify-end">
          <button
            type="button"
            disabled={updatingPlan}
            onClick={() => void handleAdminToggle()}
            className="text-xs font-medium text-[#BDBDBD] hover:text-[#FFFFFF] underline underline-offset-4 cursor-pointer disabled:opacity-60"
          >
            {updatingPlan
              ? 'Updating Admin Plan...'
              : isPremiere
                ? 'Admin: Switch Account Back to Free'
                : 'Admin: Activate Premiere Directly (Test)'}
          </button>
        </div>
      )}

      {billingNotice && (
        <p
          role="status"
          className="mt-5 px-4 py-3 bg-[#202020] border border-[#2F2F2F] rounded-lg text-xs text-[#BDBDBD]"
        >
          {billingNotice}
        </p>
      )}
    </section>
  );
}
