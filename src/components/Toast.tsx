import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";

interface ToastInput {
  message: string;
  action?: { label: string; onClick: () => void };
}

interface ToastItem extends ToastInput {
  id: number;
}

const ToastContext = createContext<((t: ToastInput) => void) | undefined>(undefined);

const DURATION = 5000;

function ToastView({ toast, dismiss }: { toast: ToastItem; dismiss: (id: number) => void }) {
  const onDismiss = useCallback(() => dismiss(toast.id), [dismiss, toast.id]);
  const timer = useRef<number | undefined>(undefined);
  const start = useCallback(() => {
    timer.current = window.setTimeout(onDismiss, DURATION);
  }, [onDismiss]);
  const stop = () => window.clearTimeout(timer.current);

  useEffect(() => {
    start();
    return stop;
  }, [start]);

  return (
    <div
      role="status"
      onMouseEnter={stop}
      onMouseLeave={start}
      className="pointer-events-auto flex items-center gap-3 rounded-xl bg-primary text-primary-foreground shadow-lg pl-4 pr-2 py-2.5 text-sm animate-in fade-in slide-in-from-bottom-2 duration-200"
    >
      <span className="flex-1 min-w-0">{toast.message}</span>
      {toast.action && (
        <button
          onClick={() => {
            toast.action!.onClick();
            onDismiss();
          }}
          className="font-semibold px-2.5 py-1 rounded-md hover:bg-primary-foreground/10 shrink-0"
        >
          {toast.action.label}
        </button>
      )}
      <button onClick={onDismiss} aria-label="Dismiss" className="p-1 rounded-md opacity-70 hover:opacity-100 shrink-0">
        <X size={14} />
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const show = useCallback((t: ToastInput) => {
    const id = nextId.current++;
    // Keep at most 3 on screen.
    setToasts((ts) => [...ts.slice(-2), { ...t, id }]);
  }, []);

  const dismiss = useCallback((id: number) => setToasts((ts) => ts.filter((t) => t.id !== id)), []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[60] flex flex-col gap-2 w-[min(26rem,calc(100vw-2rem))] pointer-events-none"
      >
        {toasts.map((t) => (
          <ToastView key={t.id} toast={t} dismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within a ToastProvider");
  return ctx;
}
