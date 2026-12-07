import { createContext, useCallback, useContext, useState } from 'react';
import Icon from './Icon.jsx';

const ToastContext = createContext(() => {});

/** toast('Saved', 'success' | 'error' | 'info') shows a message for a few seconds. */
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const dismiss = useCallback((id) => {
    setItems((list) => list.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    setTimeout(() => setItems((list) => list.filter((t) => t.id !== id)), 250);
  }, []);
  const toast = useCallback(
    (message, kind = 'success') => {
      const id = Math.random().toString(36).slice(2);
      setItems((list) => [...list.slice(-3), { id, message, kind }]);
      setTimeout(() => dismiss(id), 3800);
    },
    [dismiss]
  );
  const icon = { success: 'check', error: 'alert', info: 'sparkles' };
  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast toast-${t.kind} ${t.leaving ? 'leaving' : ''}`}>
            <span className="toast-icon"><Icon name={icon[t.kind]} size={16} strokeWidth={2.5} /></span>
            <span>{t.message}</span>
            <button className="toast-close" onClick={() => dismiss(t.id)} aria-label="Dismiss"><Icon name="x" size={14} /></button>
            <span className="toast-timer" />
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
