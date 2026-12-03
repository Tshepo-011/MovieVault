import { useEffect, useState, type FormEvent } from 'react';
import {
  browserPopupRedirectResolver,
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  sendEmailVerification,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { X } from 'lucide-react';
import { auth, googleOAuthClientId, googleProvider } from '../firebase';

interface AuthModalProps {
  onClose: () => void;
}

interface GoogleTokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface GoogleOAuth2Api {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    callback: (response: GoogleTokenResponse) => void;
    error_callback?: (error: { type?: string; message?: string }) => void;
  }) => {
    requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
  };
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: GoogleOAuth2Api;
      };
    };
  }
}

function loadGsiScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window unavailable'));
  }
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  const existing = document.querySelector<HTMLScriptElement>(
    'script[src="https://accounts.google.com/gsi/client"]'
  );
  if (existing) {
    return new Promise((resolve, reject) => {
      const checkInterval = window.setInterval(() => {
        if (window.google?.accounts?.oauth2) {
          window.clearInterval(checkInterval);
          resolve();
        }
      }, 50);
      window.setTimeout(() => {
        window.clearInterval(checkInterval);
        reject(new Error('Google sign-in script timed out.'));
      }, 6000);
    });
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Google Sign-In script.'));
    document.head.appendChild(script);
  });
}

function formatAuthError(err: unknown, context: 'google' | 'email'): string {
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/popup-closed-by-user') {
    return 'Sign-in popup was closed before completing.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Sign-in popup was blocked by your browser. Please allow popups for this site and try again.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'This app domain is not authorized in Firebase Authentication > Settings > Authorized domains.';
  }
  if (code === 'auth/operation-not-allowed') {
    return context === 'email'
      ? 'Email/Password sign-in is not enabled on this Firebase project. Use Continue with Google above, or enable Email/Password in Firebase Console > Authentication > Sign-in method.'
      : 'Google sign-in is not enabled on this Firebase project. Enable Google in Firebase Console > Authentication > Sign-in method.';
  }
  if (code === 'auth/internal-error') {
    return context === 'email'
      ? 'Email/Password authentication is unavailable on this Firebase project right now. Please use Continue with Google above, or verify Email/Password is enabled in Firebase Console.'
      : 'Browser privacy settings blocked the standard Google auth helper. Click "Retry with Direct Google Sign-In" below to sign in directly.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
    return 'Incorrect email or password.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account with this email already exists. Try signing in.';
  }
  if (code === 'auth/weak-password') {
    return 'Password must be at least 6 characters.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many attempts. Please wait a moment before trying again.';
  }
  return err instanceof Error ? err.message : 'Authentication failed.';
}

export function AuthModal({ onClose }: AuthModalProps) {
  const [mode, setMode] = useState<'signin' | 'register'>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [gsiReady, setGsiReady] = useState(false);
  const [useDirectGoogleFallback, setUseDirectGoogleFallback] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  useEffect(() => {
    if (googleOAuthClientId) {
      void loadGsiScript()
        .then(() => setGsiReady(true))
        .catch(() => setGsiReady(false));
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const startDirectGoogleSignIn = () => {
    const oauth2 = window.google?.accounts?.oauth2;
    if (!oauth2 || !googleOAuthClientId) {
      setErrorMessage(
        'Direct Google Sign-In is still initializing. Please try again in a second or allow third-party cookies for Firebase Auth.'
      );
      return;
    }

    setErrorMessage(null);
    setInfoMessage(null);
    setSubmitting(true);

    try {
      const client = oauth2.initTokenClient({
        client_id: googleOAuthClientId,
        scope: 'openid email profile',
        callback: (response) => {
          if (response.error || !response.access_token) {
            setSubmitting(false);
            setErrorMessage(
              response.error_description || 'Google Sign-In was cancelled or failed.'
            );
            return;
          }
          const credential = GoogleAuthProvider.credential(null, response.access_token);
          void signInWithCredential(auth, credential)
            .then(() => {
              setSubmitting(false);
              onClose();
            })
            .catch((err) => {
              setSubmitting(false);
              setErrorMessage(formatAuthError(err, 'google'));
            });
        },
        error_callback: (err) => {
          setSubmitting(false);
          setErrorMessage(
            err?.message || 'Google Sign-In popup was closed or blocked by the browser.'
          );
        },
      });
      client.requestAccessToken({ prompt: 'select_account' });
    } catch (err) {
      setSubmitting(false);
      setErrorMessage(formatAuthError(err, 'google'));
    }
  };

  const handleGoogleAuth = async () => {
    if (useDirectGoogleFallback && gsiReady && googleOAuthClientId) {
      startDirectGoogleSignIn();
      return;
    }

    setErrorMessage(null);
    setInfoMessage(null);
    setSubmitting(true);

    try {
      await signInWithPopup(auth, googleProvider, browserPopupRedirectResolver);
      onClose();
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (
        (code === 'auth/internal-error' || code === 'auth/network-request-failed') &&
        googleOAuthClientId
      ) {
        setUseDirectGoogleFallback(true);
        if (!gsiReady) {
          void loadGsiScript()
            .then(() => setGsiReady(true))
            .catch(() => {});
        }
      }
      setErrorMessage(formatAuthError(err, 'google'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmailAuth = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);

    if (!email.trim() || !password) {
      setErrorMessage('Please enter both your email address and password.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'register') {
        if (!displayName.trim()) {
          setErrorMessage('Please enter your display name.');
          setSubmitting(false);
          return;
        }
        const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await updateProfile(credential.user, { displayName: displayName.trim() });
        await sendEmailVerification(credential.user);
        setInfoMessage(
          'Account created. Check your inbox to verify your email, or use Google Sign-In for instant access.'
        );
      } else {
        const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
        if (!credential.user.emailVerified) {
          setInfoMessage(
            'Your email address is not verified yet. Please verify via the link in your inbox to enable cloud watchlist syncing.'
          );
        } else {
          onClose();
        }
      }
    } catch (err) {
      setErrorMessage(formatAuthError(err, 'email'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#080808]/90 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Member Sign In and Registration"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-md bg-[#151515] border border-[#2C2C2C] rounded-xl p-6 sm:p-8 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-3xl font-bold text-[#FFFFFF]">
              {mode === 'signin' ? 'Member Sign In' : 'Create Account'}
            </h2>
            <p className="mt-1 text-sm text-[#BDBDBD]">
              Sync your watchlist and recently watched films across devices.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 bg-[#202020] hover:bg-[#2C2C2C] text-[#BDBDBD] hover:text-[#FFFFFF] rounded-lg cursor-pointer"
            aria-label="Close sign in modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* One-Click Google Sign-In */}
        <button
          type="button"
          disabled={submitting}
          onClick={() => void handleGoogleAuth()}
          className="mt-6 w-full py-3 px-4 bg-[#E50914] hover:bg-[#C40711] disabled:opacity-60 text-[#FFFFFF] text-sm font-semibold rounded-lg transition-colors cursor-pointer"
        >
          {submitting
            ? 'Connecting...'
            : useDirectGoogleFallback && gsiReady
              ? 'Retry with Direct Google Sign-In'
              : 'Continue with Google'}
        </button>

        <div className="my-6 flex items-center gap-3">
          <div className="h-px flex-1 bg-[#2A2A2A]" />
          <span className="text-xs text-[#BDBDBD]">or use email</span>
          <div className="h-px flex-1 bg-[#2A2A2A]" />
        </div>

        {/* Mode Switcher Tabs */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-[#080808] border border-[#262626] rounded-lg mb-5">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setErrorMessage(null);
              setInfoMessage(null);
            }}
            className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              mode === 'signin'
                ? 'bg-[#202020] text-[#FFFFFF]'
                : 'text-[#BDBDBD] hover:text-[#FFFFFF]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setErrorMessage(null);
              setInfoMessage(null);
            }}
            className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              mode === 'register'
                ? 'bg-[#202020] text-[#FFFFFF]'
                : 'text-[#BDBDBD] hover:text-[#FFFFFF]'
            }`}
          >
            Register
          </button>
        </div>

        {errorMessage && (
          <div className="mb-4 p-3 bg-[#2A1215] border border-[#E50914] rounded-lg text-xs text-[#FFFFFF] leading-relaxed">
            {errorMessage}
          </div>
        )}

        {infoMessage && (
          <div className="mb-4 p-3 bg-[#202020] border border-[#444444] rounded-lg text-xs text-[#FFFFFF] leading-relaxed">
            {infoMessage}
          </div>
        )}

        <form onSubmit={(e) => void handleEmailAuth(e)} className="flex flex-col gap-4">
          {mode === 'register' && (
            <div>
              <label htmlFor="auth-name" className="block text-xs font-medium text-[#BDBDBD] mb-1.5">
                Display Name
              </label>
              <input
                id="auth-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={80}
                placeholder="Alex Mercer"
                className="w-full px-3.5 py-2.5 bg-[#080808] border border-[#2E2E2E] focus:border-[#E50914] focus:outline-none rounded-lg text-sm text-[#FFFFFF]"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-medium text-[#BDBDBD] mb-1.5">
              Email Address
            </label>
            <input
              id="auth-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              maxLength={254}
              placeholder="name@example.com"
              className="w-full px-3.5 py-2.5 bg-[#080808] border border-[#2E2E2E] focus:border-[#E50914] focus:outline-none rounded-lg text-sm text-[#FFFFFF]"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-medium text-[#BDBDBD] mb-1.5">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={6}
              placeholder="Minimum 6 characters"
              className="w-full px-3.5 py-2.5 bg-[#080808] border border-[#2E2E2E] focus:border-[#E50914] focus:outline-none rounded-lg text-sm text-[#FFFFFF]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="mt-1 w-full py-2.5 px-4 bg-[#202020] hover:bg-[#2C2C2C] disabled:opacity-60 border border-[#363636] text-[#FFFFFF] text-sm font-semibold rounded-lg transition-colors cursor-pointer"
          >
            {mode === 'signin' ? 'Sign In with Email' : 'Create Member Account'}
          </button>
        </form>
      </div>
    </div>
  );
}
