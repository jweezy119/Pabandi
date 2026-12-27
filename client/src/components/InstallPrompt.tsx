import { useEffect, useState } from 'react';

export default function InstallPrompt() {
  const [visible, setVisible] = useState(false);
  const [ios, setIos] = useState(false);
  const [prompt, setPrompt] = useState<any>(null);

  useEffect(() => {
    try {
      if (localStorage.getItem('pabandi_install_prompt_dismissed') === '1') return;
      if (window.matchMedia('(display-mode: standalone)').matches || (window as any).navigator?.standalone) return;
      setVisible(true);
      const isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent);
      setIos(isIos);
      const onPrompt = (event: Event) => {
        event.preventDefault();
        setPrompt(event);
      };
      window.addEventListener('beforeinstallprompt', onPrompt);
      return () => window.removeEventListener('beforeinstallprompt', onPrompt);
    } catch {
      setVisible(false);
    }
  }, []);

  function dismiss() {
    try {
      localStorage.setItem('pabandi_install_prompt_dismissed', '1');
    } catch {
      // Ignore private-mode storage failures.
    }
    setVisible(false);
  }

  async function install() {
    if (prompt) {
      prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice?.outcome === 'accepted') dismiss();
      return;
    }
    const isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (isIos) {
      setIos(true);
      return;
    }
    dismiss();
  }

  if (!visible) return null;

  return (
    <div className="fixed bottom-4 left-1/2 z-50 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 rounded-2xl border border-white/15 bg-[#101a24] p-4 text-sm text-white shadow-2xl">
      <div className="flex items-start gap-3">
        <div className="flex-1">
          <p className="font-semibold">Add Pabandi Salon to your Home Screen</p>
          <p className="mt-1 text-xs text-white/60">
            {ios
              ? 'On iPhone: share the page, then Choose “Add to Home Screen”.'
              : 'Use your browser’s “Add to Home Screen” option for one-tap access without the app bar.'}
          </p>
        </div>
        <button type="button" onClick={dismiss} aria-label="Dismiss" className="text-white/50 hover:text-white">×</button>
      </div>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={install} className="flex-1 rounded-full bg-emerald-400 px-3 py-2 text-xs font-bold text-black">
          Add to Home Screen
        </button>
        <button type="button" onClick={dismiss} className="rounded-full border border-white/15 px-3 py-2 text-xs">Not now</button>
      </div>
    </div>
  );
}