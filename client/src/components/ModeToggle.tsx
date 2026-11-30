import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useQueryClient } from 'react-query';
import { useAuthStore } from '../store/authStore';
import { useModeTransition } from '../hooks/useModeTransition';

export function ModeToggle() {
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, toggleMode } = useAuthStore();

  const currentMode = user?.preferredMode || 'business';
  const isBusiness = currentMode === 'business';

  const { startTransition } = useModeTransition();
  const [failed, setFailed] = useState(false);

  const handleToggle = async () => {
    setIsLoading(true);
    setFailed(false);
    try {
      const newMode = isBusiness ? 'personal' : 'business';

      await startTransition(async () => {
        await toggleMode(newMode);
        // Trust Sync: the mode switch has a different identity context (personal
        // passport vs business tenant). Drop the cached stats of BOTH views so the
        // dashboard on the other side fetches fresh aggregates on mount instead of
        // flashing one mode's numbers with another mode's cache.
        queryClient.removeQueries('meDashboardStats');
        queryClient.removeQueries('businessDashboardStats');
        if (newMode === 'business') {
          navigate('/contact');
        } else {
          navigate('/me');
        }
      });

    } catch (err) {
      console.error('Failed to toggle mode:', err);
      setFailed(true);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
    <motion.button
      onClick={handleToggle}
      disabled={isLoading}
      title={isBusiness ? 'Switch to Personal mode (Trust Passport, Wallet, Sessions)' : 'Switch to Business mode (CRM)'}
      className="flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold border transition-all"
      style={{
        background: isBusiness ? 'var(--pab-accent)' : 'var(--sage)',
        color: 'var(--pab-on-accent)',
        borderColor: isBusiness ? 'var(--clay)' : 'var(--sage)',
      }}
      whileTap={{ scale: 0.95 }}
    >
      <span>{isBusiness ? 'Business' : 'Personal'}</span>
      <span className="opacity-80">→</span>
      <span>{isBusiness ? 'Personal' : 'Business'}</span>
    </motion.button>
    {failed && (
      <span role="alert" className="text-xs" style={{ color: 'var(--terracotta)' }}>
        Could not switch account. Try again.
      </span>
    )}
    </>
  );
}
