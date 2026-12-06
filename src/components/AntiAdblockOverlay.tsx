import { useCallback, useEffect, useRef, useState } from 'react';
import { ShieldAlert } from 'lucide-react';

export function AntiAdblockOverlay() {
  const [adBlockDetected, setAdBlockDetected] = useState(false);
  const [checking, setChecking] = useState(false);
  const timerRef = useRef<number | null>(null);

  const runAdBlockCheck = useCallback((reloadOnClear: boolean) => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    setChecking(true);
    const bait = document.createElement('div');
    bait.className = 'adsbox ad-banner ad-unit fixed -left-[9999px] w-2.5 h-2.5 pointer-events-none';
    bait.setAttribute('aria-hidden', 'true');
    document.body.appendChild(bait);

    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      let blocked = false;
      try {
        const computed = window.getComputedStyle(bait);
        blocked =
          bait.offsetWidth === 0 ||
          bait.offsetHeight === 0 ||
          computed.display === 'none' ||
          computed.visibility === 'hidden';
      } catch {
        blocked = false;
      } finally {
        bait.remove();
      }

      setChecking(false);
      if (blocked) {
        setAdBlockDetected(true);
      } else {
        setAdBlockDetected(false);
        if (reloadOnClear) {
          window.location.reload();
        }
      }
    }, 100);
  }, []);

  useEffect(() => {
    const startCheck = () => runAdBlockCheck(false);

    if (document.readyState === 'complete') {
      startCheck();
    } else {
      window.addEventListener('load', startCheck, { once: true });
    }

    return () => {
      window.removeEventListener('load', startCheck);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      document
        .querySelectorAll('.adsbox.ad-banner.ad-unit[aria-hidden="true"]')
        .forEach((el) => el.remove());
    };
  }, [runAdBlockCheck]);

  useEffect(() => {
    if (!adBlockDetected) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [adBlockDetected]);

  if (!adBlockDetected) {
    return null;
  }

  return (
    <div
      id="antiAdblock"
      role="dialog"
      aria-modal="true"
      aria-labelledby="anti-adblock-title"
      className="fixed inset-0 z-[9999] bg-[#080808]/95 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-[450px] bg-[#151515] border border-[#2B2B2B] rounded-xl p-7 sm:p-8 text-center shadow-2xl flex flex-col items-center">
        <div className="w-12 h-12 rounded-xl bg-[#202020] border border-[#E50914] flex items-center justify-center mb-4">
          <ShieldAlert className="w-6 h-6 text-[#E50914]" aria-hidden="true" />
        </div>

        <h2
          id="anti-adblock-title"
          className="font-display text-2xl sm:text-3xl font-bold text-[#E50914] tracking-tight"
        >
          Ad Blocker Detected!
        </h2>

        <p className="mt-3 text-sm text-[#FFFFFF] leading-relaxed">
          We noticed that you&apos;re using an ad blocker. Please disable it to continue enjoying our website.
        </p>

        <p className="mt-2 text-xs text-[#BDBDBD] leading-relaxed">
          Ads help us keep this website free.
        </p>

        <button
          type="button"
          disabled={checking}
          onClick={() => runAdBlockCheck(true)}
          className="mt-6 w-full sm:w-auto px-6 py-3 bg-[#E50914] hover:bg-[#C40711] disabled:opacity-60 text-[#FFFFFF] text-sm font-semibold rounded-lg transition-colors cursor-pointer"
        >
          {checking ? 'Checking...' : "I've Disabled My Ad Blocker"}
        </button>
      </div>
    </div>
  );
}
