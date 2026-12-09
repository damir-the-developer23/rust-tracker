import { Menu, X } from 'lucide-react';
import { useState } from 'react';
import { RustLogo } from './RustLogo';

export type AppTab = 'overview' | 'stable' | 'beta' | 'history' | 'info';

interface HeaderProps {
  activeTab: AppTab | null;
  onNavigateTab: (tab: AppTab) => void;
}

const NAV_ITEMS: Array<{ id: AppTab; label: string; href: string }> = [
  { id: 'overview', label: 'Обзор', href: '/' },
  { id: 'stable', label: 'Stable', href: '/stable' },
  { id: 'beta', label: 'Beta', href: '/beta' },
  { id: 'history', label: 'История', href: '/history' },
  { id: 'info', label: 'Информация', href: '/info' },
];

export function Header({ activeTab, onNavigateTab }: HeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleNavClick = (tab: AppTab) => {
    setMobileMenuOpen(false);
    onNavigateTab(tab);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#0D0F12]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 sm:gap-8 px-4 py-3 sm:py-3.5 sm:px-6">
        {/* Zone 1: Brand wordmark */}
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            handleNavClick('overview');
          }}
          className="flex items-center gap-2 sm:gap-2.5 text-sm sm:text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F74C00] rounded-md"
        >
          <RustLogo className="w-6 h-6 sm:w-7 sm:h-7 shrink-0" />
          <span className="font-display">Rust Release Tracker</span>
        </a>

        {/* Zone 2: Desktop single-line navigation links */}
        <nav
          aria-label="Основная навигация"
          className="hidden md:flex items-center gap-6 text-sm font-medium"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <a
                key={item.id}
                href={item.href}
                aria-current={isActive ? 'page' : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  handleNavClick(item.id);
                }}
                className={`relative py-1 whitespace-nowrap shrink-0 transition-colors duration-150 ${
                  isActive
                    ? 'text-white font-semibold'
                    : 'text-[#9CA3AF] hover:text-white'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[15px] h-[2px] bg-[#F74C00]"
                  />
                )}
              </a>
            );
          })}
        </nav>

        {/* Mobile menu toggle */}
        <button
          type="button"
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          aria-expanded={mobileMenuOpen}
          aria-label={mobileMenuOpen ? 'Закрыть меню навигации' : 'Открыть меню навигации'}
          className="md:hidden inline-flex items-center justify-center rounded-lg border border-white/[0.12] bg-[#13161B] p-2 text-[#ECEEF2] hover:border-white/[0.24] transition-colors"
        >
          {mobileMenuOpen ? (
            <X className="w-4 h-4" aria-hidden="true" />
          ) : (
            <Menu className="w-4 h-4" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Mobile navigation dropdown */}
      {mobileMenuOpen && (
        <nav
          aria-label="Мобильная навигация"
          className="md:hidden border-t border-white/[0.08] bg-[#13161B] px-4 py-2"
        >
          <div className="flex flex-col divide-y divide-white/[0.06]">
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <a
                  key={item.id}
                  href={item.href}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    handleNavClick(item.id);
                  }}
                  className={`py-2.5 text-sm font-medium flex items-center justify-between ${
                    isActive ? 'text-[#F74C00] font-semibold' : 'text-[#D1D5DB]'
                  }`}
                >
                  <span>{item.label}</span>
                  {isActive && <span className="text-xs">Активно</span>}
                </a>
              );
            })}
          </div>
        </nav>
      )}
    </header>
  );
}
