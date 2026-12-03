import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Crown, LogOut, Menu, User as UserIcon, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { AppView, MembershipPlan } from '../types/movie';

interface NavbarProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  user: User | null;
  userDisplayName?: string;
  userPlan: MembershipPlan;
  onOpenAuth: () => void;
  onSignOut: () => void;
}

export function Navbar({
  currentView,
  onNavigate,
  user,
  userDisplayName,
  userPlan,
  onOpenAuth,
  onSignOut,
}: NavbarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileContainerRef = useRef<HTMLDivElement>(null);

  const navItems: { id: AppView; label: string }[] = [
    { id: 'home', label: 'Home' },
    { id: 'browse', label: 'Browse' },
    { id: 'premiere', label: 'Premiere' },
    { id: 'admin', label: 'Admin' },
  ];

  const resolvedName =
    userDisplayName?.trim() ||
    user?.displayName?.trim() ||
    user?.email?.split('@')[0] ||
    'Member';

  useEffect(() => {
    if (!profileOpen) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (
        profileContainerRef.current &&
        !profileContainerRef.current.contains(e.target as Node)
      ) {
        setProfileOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setProfileOpen(false);
      }
    };

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [profileOpen]);

  useEffect(() => {
    if (!user) {
      setProfileOpen(false);
    }
  }, [user]);

  const handleNav = (view: AppView) => {
    onNavigate(view);
    setMobileMenuOpen(false);
    setProfileOpen(false);
  };

  const handleSignOutClick = () => {
    setProfileOpen(false);
    onSignOut();
  };

  return (
    <header className="sticky top-0 z-40 bg-[#151515] border-b border-[#262626]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="font-display text-2xl font-bold tracking-tight text-[#FFFFFF] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E50914] rounded"
        >
          MovieVault
        </button>

        {/* Zone 2: Clean single-line text links */}
        <nav className="hidden md:flex items-center gap-7" aria-label="Primary navigation">
          {navItems.map((item) => {
            const active = currentView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`py-1 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E50914] ${
                  active
                    ? 'text-[#FFFFFF] border-[#E50914]'
                    : 'text-[#BDBDBD] border-transparent hover:text-[#FFFFFF]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center gap-3 shrink-0">
          {user ? (
            <div className="relative" ref={profileContainerRef}>
              <button
                type="button"
                onClick={() => setProfileOpen((prev) => !prev)}
                aria-haspopup="dialog"
                aria-expanded={profileOpen}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E50914] ${
                  profileOpen
                    ? 'bg-[#2A2A2A] text-[#FFFFFF] border-[#E50914]'
                    : 'bg-[#202020] hover:bg-[#2C2C2C] text-[#FFFFFF] border-[#333333]'
                }`}
              >
                <span className="w-5 h-5 rounded-md bg-[#E50914] text-[#FFFFFF] inline-flex items-center justify-center text-[11px] font-bold uppercase shrink-0">
                  {resolvedName.charAt(0)}
                </span>
                <span>Profile</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-[#BDBDBD] transition-transform ${
                    profileOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {profileOpen && (
                <div
                  role="dialog"
                  aria-label="Member Profile"
                  className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-2rem)] bg-[#151515] border border-[#2B2B2B] rounded-xl shadow-2xl p-4 z-50 flex flex-col gap-4"
                >
                  {/* Name & Email */}
                  <div className="flex items-center gap-3 pb-3 border-b border-[#262626]">
                    <div className="w-10 h-10 rounded-lg bg-[#202020] border border-[#333333] flex items-center justify-center text-[#FFFFFF] shrink-0">
                      <UserIcon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#FFFFFF] truncate">
                        {resolvedName}
                      </p>
                      {user.email && (
                        <p className="text-xs text-[#BDBDBD] truncate">
                          {user.email}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Membership Plan Status: Premiere or Free */}
                  <div className="bg-[#202020] border border-[#2C2C2C] rounded-lg px-3.5 py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-[11px] uppercase tracking-wider font-semibold text-[#BDBDBD]">
                        Account Plan
                      </p>
                      <p className="text-xs text-[#FFFFFF] mt-0.5 font-medium">
                        {userPlan === 'premiere' ? 'Premiere Membership' : 'Free Plan'}
                      </p>
                    </div>
                    {userPlan === 'premiere' ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#E50914] text-[#FFFFFF] text-[11px] font-bold rounded uppercase tracking-wide shrink-0">
                        <Crown className="w-3 h-3" />
                        Premiere
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2.5 py-1 bg-[#2A2A2A] border border-[#3A3A3A] text-[#FFFFFF] text-[11px] font-semibold rounded uppercase tracking-wide shrink-0">
                        Free
                      </span>
                    )}
                  </div>

                  {userPlan === 'free' && (
                    <button
                      type="button"
                      onClick={() => handleNav('premiere')}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 bg-[#E50914] hover:bg-[#C40711] text-[#FFFFFF] text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                    >
                      <Crown className="w-3.5 h-3.5" />
                      Remove Ads with Premiere
                    </button>
                  )}

                  {/* Log Out */}
                  <button
                    type="button"
                    onClick={handleSignOutClick}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#202020] hover:bg-[#E50914] text-[#FFFFFF] text-xs font-semibold rounded-lg border border-[#333333] hover:border-[#E50914] transition-colors cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Log Out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-4 py-2 text-xs font-semibold text-[#FFFFFF] bg-[#E50914] hover:bg-[#C40711] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#FFFFFF]"
            >
              Sign In
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen((prev) => !prev);
              setProfileOpen(false);
            }}
            className="md:hidden p-2 text-[#FFFFFF] bg-[#202020] rounded-lg cursor-pointer min-w-[40px] min-h-[40px] flex items-center justify-center"
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden bg-[#151515] border-t border-[#262626] px-4 py-3 flex flex-col gap-1">
          {navItems.map((item) => {
            const active = currentView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#202020] text-[#FFFFFF]'
                    : 'text-[#BDBDBD] hover:bg-[#202020] hover:text-[#FFFFFF]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      )}
    </header>
  );
}
