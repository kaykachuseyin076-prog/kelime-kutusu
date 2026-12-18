import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Button, Sheet } from './components';

interface ConfirmOpts { title: string; message?: ReactNode; okText?: string; cancelText?: string; danger?: boolean }
interface Ctx { toast: (msg: string) => void; confirm: (o: ConfirmOpts) => Promise<boolean> }

const UICtx = createContext<Ctx>({ toast: () => {}, confirm: async () => false });

/** useUI().toast('Kaydedildi') ve await useUI().confirm({...}) */
export function useUI() {
  return useContext(UICtx);
}

export function UIProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const [dlg, setDlg] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);

  const toast = useCallback((m: string) => {
    setMsg(m);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMsg(null), 2400);
  }, []);

  const confirm = useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => setDlg({ ...o, resolve })), []);

  const close = (v: boolean) => {
    dlg?.resolve(v);
    setDlg(null);
  };

  return (
    <UICtx.Provider value={{ toast, confirm }}>
      {children}
      {msg && (
        <div className="toast-wrap"><div className="toast" role="status">{msg}</div></div>
      )}
      <Sheet open={!!dlg} onClose={() => close(false)} title={dlg?.title}>
        {dlg?.message && <div className="muted">{dlg.message}</div>}
        <div className="dialog-actions">
          <Button variant="secondary" onClick={() => close(false)}>{dlg?.cancelText ?? 'Vazgeç'}</Button>
          <Button variant={dlg?.danger ? 'danger' : 'primary'} onClick={() => close(true)}>{dlg?.okText ?? 'Tamam'}</Button>
        </div>
      </Sheet>
    </UICtx.Provider>
  );
}
