import { create } from 'zustand';

interface ModeTransitionState {
  isTransitioning: boolean;
  phase: 'idle' | 'obscuring' | 'revealing';
  startTransition: (callback: () => Promise<void> | void) => Promise<void>;
}

export const useModeTransition = create<ModeTransitionState>((set) => ({
  isTransitioning: false,
  phase: 'idle',
  startTransition: async (callback) => {
    // The overlay renders with display:none, so the old 600ms + 1200ms waits
    // were a 1.8s dead freeze with nothing on screen. Switch immediately and
    // let the theme's own paint transition do the smoothing.
    set({ isTransitioning: true, phase: 'obscuring' });
    try {
      await callback();
    } finally {
      set({ phase: 'revealing' });
      set({ isTransitioning: false, phase: 'idle' });
    }
  }
}));
