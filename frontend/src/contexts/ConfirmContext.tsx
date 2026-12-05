import { createContext, useContext, useState, type ReactNode } from "react";
import * as AlertDialog from "@radix-ui/react-alert-dialog";
import { Button } from "@/components/ui/Button";

interface ConfirmOptions {
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
}

interface ConfirmWithInputOptions extends ConfirmOptions {
  inputLabel: string;
  inputPlaceholder?: string;
  minLength?: number;
  maxLength?: number;
}

type PendingConfirmation =
  | {
      kind: "confirm";
      options: ConfirmOptions;
      resolve: (confirmed: boolean) => void;
    }
  | {
      kind: "input";
      options: ConfirmWithInputOptions;
      resolve: (value: string | null) => void;
    };

type ConfirmFunction = ((options: ConfirmOptions) => Promise<boolean>) & {
  withInput: (options: ConfirmWithInputOptions) => Promise<string | null>;
};

const defaultConfirm = Object.assign(
  async (_options: ConfirmOptions) => false,
  { withInput: async (_options: ConfirmWithInputOptions) => null },
);

const ConfirmContext = createContext<ConfirmFunction>(defaultConfirm);

export function useConfirm() {
  return useContext(ConfirmContext);
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<PendingConfirmation | null>(null);
  const [inputValue, setInputValue] = useState("");

  const confirm = Object.assign(
    (options: ConfirmOptions): Promise<boolean> =>
      new Promise<boolean>((resolve) => {
        setInputValue("");
        setPending({ kind: "confirm", options, resolve });
      }),
    {
      withInput: (options: ConfirmWithInputOptions): Promise<string | null> =>
        new Promise<string | null>((resolve) => {
          setInputValue("");
          setPending({ kind: "input", options, resolve });
        }),
    },
  );

  const cancel = () => {
    if (!pending) return;
    if (pending.kind === "confirm") pending.resolve(false);
    else pending.resolve(null);
    setPending(null);
    setInputValue("");
  };

  const accept = () => {
    if (!pending) return;

    if (pending.kind === "confirm") {
      pending.resolve(true);
    } else {
      const value = inputValue.trim();
      if (value.length < (pending.options.minLength ?? 3)) return;
      pending.resolve(value);
    }

    setPending(null);
    setInputValue("");
  };

  const inputIsValid =
    pending?.kind !== "input" ||
    inputValue.trim().length >= (pending.options.minLength ?? 3);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <AlertDialog.Root
        open={Boolean(pending)}
        onOpenChange={(open) => !open && cancel()}
      >
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="fixed inset-0 z-50 bg-bg/70 backdrop-blur-sm" />
          <AlertDialog.Content className="fixed left-1/2 top-1/2 z-50 w-[min(100%-1.5rem,28rem)] -translate-x-1/2 -translate-y-1/2 rounded-card border border-line bg-glass-strong p-5 shadow-glass">
            <AlertDialog.Title className="font-display text-2xl text-fg">
              {pending?.options.title}
            </AlertDialog.Title>
            <AlertDialog.Description className="mt-2 text-sm text-muted">
              {pending?.options.description}
            </AlertDialog.Description>

            {pending?.kind === "input" ? (
              <label className="mt-4 grid gap-1.5 text-sm font-medium text-fg">
                {pending.options.inputLabel}
                <input
                  autoFocus
                  value={inputValue}
                  onChange={(event) => setInputValue(event.target.value)}
                  placeholder={pending.options.inputPlaceholder}
                  minLength={pending.options.minLength ?? 3}
                  maxLength={pending.options.maxLength ?? 1000}
                  className="w-full rounded-control border border-line bg-surface px-3 py-2.5 text-sm font-normal text-fg placeholder:text-faint transition focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                />
                <span className="text-xs font-normal text-muted">
                  Enter at least {pending.options.minLength ?? 3} characters.
                </span>
              </label>
            ) : null}

            <div className="mt-5 flex justify-end gap-2">
              <Button variant="surface" onClick={cancel}>
                Cancel
              </Button>
              <Button
                variant={pending?.options.danger ? "danger" : "primary"}
                onClick={accept}
                disabled={!inputIsValid}
              >
                {pending?.options.confirmLabel ?? "Confirm"}
              </Button>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </ConfirmContext.Provider>
  );
}
