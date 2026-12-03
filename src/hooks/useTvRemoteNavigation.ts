import { useEffect } from 'react';

interface UseTvRemoteNavigationOptions {
  enabled?: boolean;
  onBack?: () => void;
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[role="button"][tabindex="0"]',
  '[role="tab"]:not([disabled])',
].join(', ');

function isElementVisible(el: HTMLElement): boolean {
  if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function getActiveScope(): ParentNode {
  const dialogs = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).filter(
    isElementVisible
  );
  if (dialogs.length > 0) {
    return dialogs[dialogs.length - 1];
  }
  return document;
}

function isTextEditable(el: Element | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLInputElement) {
    const nonTextTypes = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'range']);
    return !nonTextTypes.has(el.type);
  }
  return (el as HTMLElement).isContentEditable;
}

export function useTvRemoteNavigation({
  enabled = true,
  onBack,
}: UseTvRemoteNavigationOptions) {
  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const active = document.activeElement as HTMLElement | null;

      // Support TV remote Back keys outside editable fields
      if (
        (e.key === 'Backspace' || e.key === 'BrowserBack' || e.key === 'GoBack') &&
        !isTextEditable(active)
      ) {
        if (onBack) {
          e.preventDefault();
          onBack();
        }
        return;
      }

      if (
        e.key !== 'ArrowUp' &&
        e.key !== 'ArrowDown' &&
        e.key !== 'ArrowLeft' &&
        e.key !== 'ArrowRight'
      ) {
        return;
      }

      // Preserve native cursor/slider/select behavior
      if (active instanceof HTMLSelectElement) return;
      if (active instanceof HTMLInputElement && active.type === 'range') return;
      if (isTextEditable(active) && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        return;
      }
      if (active instanceof HTMLTextAreaElement) return;
      if (active?.dataset.tvSeekTarget === 'true' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        return;
      }

      const scope = getActiveScope();
      const candidates = Array.from(scope.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        isElementVisible
      );

      if (candidates.length === 0) return;

      // If nothing inside the active scope is focused yet, focus the primary element
      if (!active || !candidates.includes(active)) {
        e.preventDefault();
        const first = candidates[0];
        first.focus({ preventScroll: false });
        first.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
        return;
      }

      const currentRect = active.getBoundingClientRect();
      const cx = currentRect.left + currentRect.width / 2;
      const cy = currentRect.top + currentRect.height / 2;

      let bestCandidate: HTMLElement | null = null;
      let bestScore = Number.POSITIVE_INFINITY;

      for (const candidate of candidates) {
        if (candidate === active) continue;
        const rect = candidate.getBoundingClientRect();
        const tx = rect.left + rect.width / 2;
        const ty = rect.top + rect.height / 2;

        const dx = tx - cx;
        const dy = ty - cy;

        let isMatch = false;
        let primaryDist = 0;
        let orthogonalDist = 0;

        if (e.key === 'ArrowRight') {
          isMatch = dx > 8;
          primaryDist = dx;
          orthogonalDist = Math.abs(dy);
        } else if (e.key === 'ArrowLeft') {
          isMatch = dx < -8;
          primaryDist = -dx;
          orthogonalDist = Math.abs(dy);
        } else if (e.key === 'ArrowDown') {
          isMatch = dy > 8;
          primaryDist = dy;
          orthogonalDist = Math.abs(dx);
        } else if (e.key === 'ArrowUp') {
          isMatch = dy < -8;
          primaryDist = -dy;
          orthogonalDist = Math.abs(dx);
        }

        if (!isMatch) continue;

        // Strongly favor elements aligned along the travel axis
        const score = primaryDist + orthogonalDist * 2.4;
        if (score < bestScore) {
          bestScore = score;
          bestCandidate = candidate;
        }
      }

      if (bestCandidate) {
        e.preventDefault();
        bestCandidate.focus({ preventScroll: false });
        bestCandidate.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled, onBack]);
}
