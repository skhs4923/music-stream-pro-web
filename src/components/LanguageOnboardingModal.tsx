import React, { useState } from 'react';
import { Globe, X } from 'lucide-react';

export const SUPPORTED_MUSIC_LANGUAGES = [
  'English',
  'Hindi',
  'Tamil',
  'Telugu',
  'Kannada',
  'Malayalam',
  'Punjabi',
  'Bengali',
  'Marathi',
  'Gujarati',
  'Korean',
  'Spanish',
] as const;

const ONBOARDED_KEY = 'msp_languages_onboarded';
const LANGUAGES_KEY = 'msp_preferred_languages';

export function hasCompletedLanguageOnboarding(): boolean {
  try {
    return window.localStorage.getItem(ONBOARDED_KEY) === '1';
  } catch {
    return true;
  }
}

export function getPreferredLanguages(): string[] {
  try {
    const raw = window.localStorage.getItem(LANGUAGES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => String(item || '').trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

export function savePreferredLanguages(languages: string[]): void {
  const cleaned = Array.from(
    new Set(languages.map((l) => l.trim()).filter(Boolean))
  );
  try {
    window.localStorage.setItem(ONBOARDED_KEY, '1');
    window.localStorage.setItem(LANGUAGES_KEY, JSON.stringify(cleaned));
    window.dispatchEvent(new CustomEvent('msp:languages-updated', { detail: cleaned }));
  } catch {
    // ignore storage errors
  }
}

interface LanguageOnboardingModalProps {
  open: boolean;
  initialLanguages?: string[];
  onComplete: (languages: string[]) => void;
}

export const LanguageOnboardingModal: React.FC<LanguageOnboardingModalProps> = ({
  open,
  initialLanguages = [],
  onComplete,
}) => {
  const [selected, setSelected] = useState<string[]>(initialLanguages);

  if (!open) return null;

  const toggleLanguage = (language: string) => {
    setSelected((prev) =>
      prev.includes(language) ? prev.filter((item) => item !== language) : [...prev, language]
    );
  };

  const handleConfirm = () => {
    savePreferredLanguages(selected);
    onComplete(selected);
  };

  const handleSkip = () => {
    savePreferredLanguages([]);
    onComplete([]);
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="language-onboarding-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-[#181818] border border-white/10 shadow-2xl p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-[#1DB954]">
              <Globe className="w-5 h-5" />
              <span className="text-xs font-bold uppercase tracking-wider">Welcome</span>
            </div>
            <h2 id="language-onboarding-title" className="text-xl font-extrabold text-white">
              What music languages do you love?
            </h2>
            <p className="text-xs text-[#B3B3B3]">
              Pick one or more languages to personalize songs on your Home page. We&apos;ll only ask once.
            </p>
          </div>
          <button
            onClick={handleSkip}
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#B3B3B3] hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            aria-label="Skip language selection"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {SUPPORTED_MUSIC_LANGUAGES.map((language) => {
            const active = selected.includes(language);
            return (
              <button
                key={language}
                type="button"
                onClick={() => toggleLanguage(language)}
                className={`px-4 py-2 rounded-full text-sm font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#1DB954] border-[#1DB954] text-black'
                    : 'bg-[#282828] border-[#3E3E3E] text-white hover:bg-[#333333]'
                }`}
              >
                {language}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            onClick={handleSkip}
            className="px-3 py-2 text-sm font-medium text-[#B3B3B3] hover:text-white transition-colors cursor-pointer"
          >
            Skip
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={selected.length === 0}
            className="px-6 py-2.5 rounded-full bg-[#1DB954] text-black text-sm font-bold hover:brightness-110 disabled:bg-[#282828] disabled:text-[#727272] transition-all cursor-pointer disabled:cursor-not-allowed"
          >
            Continue
          </button>
        </div>
      </div>
    </div>
  );
};
