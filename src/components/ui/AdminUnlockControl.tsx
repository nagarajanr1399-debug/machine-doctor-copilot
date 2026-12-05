import React, { useCallback, useEffect, useState } from "react";
import { KeyRound, Loader2, Lock, Unlock, X } from "lucide-react";
import { PrimaryButton } from "../calm/Buttons";

const ADMIN_STORAGE_KEY = "md_admin_code";
const ADMIN_EVENT_NAME = "md-admin-code-changed";

export function readStoredAdminCode(): string {
  try {
    return sessionStorage.getItem(ADMIN_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

export function writeStoredAdminCode(code: string): void {
  try {
    if (code) {
      sessionStorage.setItem(ADMIN_STORAGE_KEY, code);
    } else {
      sessionStorage.removeItem(ADMIN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage failures in restricted contexts
  }
  window.dispatchEvent(new CustomEvent(ADMIN_EVENT_NAME));
}

export function useAdminSession() {
  const [adminCode, setAdminCode] = useState<string>(() => readStoredAdminCode());

  useEffect(() => {
    const sync = () => setAdminCode(readStoredAdminCode());
    window.addEventListener(ADMIN_EVENT_NAME, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(ADMIN_EVENT_NAME, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const unlockWithCode = useCallback((code: string) => {
    writeStoredAdminCode(code.trim());
  }, []);

  const lockAdmin = useCallback(() => {
    writeStoredAdminCode("");
  }, []);

  return {
    adminCode,
    isAdminUnlocked: adminCode.length > 0,
    unlockWithCode,
    lockAdmin,
  };
}

interface AdminUnlockControlProps {
  onStatusChange?: (unlocked: boolean) => void;
}

export const AdminUnlockControl: React.FC<AdminUnlockControlProps> = ({ onStatusChange }) => {
  const { isAdminUnlocked, unlockWithCode, lockAdmin } = useAdminSession();
  const [modalOpen, setModalOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const candidate = draft.trim();
    if (!candidate) {
      setErrorText("Enter the admin code to unlock admin actions.");
      return;
    }
    setVerifying(true);
    setErrorText(null);
    try {
      const res = await fetch("/api/admin/verify", {
        method: "POST",
        headers: { "x-admin-code": candidate },
      });
      if (!res.ok) {
        const payload = (await res.json().catch(() => ({}))) as { error?: string };
        setErrorText(payload.error || "Invalid admin code.");
        return;
      }
      unlockWithCode(candidate);
      setDraft("");
      setModalOpen(false);
      onStatusChange?.(true);
    } catch {
      setErrorText("Could not reach server to verify admin code.");
    } finally {
      setVerifying(false);
    }
  };

  return (
    <>
      {isAdminUnlocked ? (
        <PrimaryButton
          variant="secondary"
          active
          onClick={() => {
            lockAdmin();
            onStatusChange?.(false);
          }}
          title="Admin unlocked for this browser tab — click to lock"
        >
          <Unlock className="w-4 h-4 text-[#22C55E] shrink-0" />
          <span>Admin unlocked</span>
        </PrimaryButton>
      ) : (
        <PrimaryButton
          variant="secondary"
          onClick={() => {
            setErrorText(null);
            setModalOpen(true);
          }}
          title="Unlock admin actions (resets and manual uploads)"
        >
          <Lock className="w-4 h-4 text-[#F59E0B] shrink-0" />
          <span>Admin unlock</span>
        </PrimaryButton>
      )}

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Admin unlock"
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !verifying && setModalOpen(false)}
        >
          <form
            onSubmit={(e) => void handleSubmit(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-[20px] border border-[var(--calm-border-strong)] bg-[var(--calm-bg-elevated)] p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-[#F59E0B]">
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Admin Access</span>
                </div>
                <h2 className="text-base font-semibold text-[var(--calm-text)]">
                  Unlock Admin Actions
                </h2>
                <p className="text-xs text-[var(--calm-text-secondary)] leading-relaxed">
                  Enables work order resets, metric clears, and manual uploads for this tab only
                  (stored in sessionStorage).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close admin unlock dialog"
                className="calm-btn min-h-[56px] min-w-[56px] rounded-2xl border border-[var(--calm-border)] flex items-center justify-center text-[var(--calm-text-muted)] hover:text-[var(--calm-text)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="admin-unlock-code"
                className="text-xs font-mono text-[var(--calm-text-muted)]"
              >
                ADMIN_CODE
              </label>
              <input
                id="admin-unlock-code"
                type="password"
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Enter admin code…"
                className="w-full min-h-[56px] px-4 py-2 rounded-2xl border border-[var(--calm-border-strong)] bg-[var(--calm-input-bg)] text-sm font-mono text-[var(--calm-text)] focus:border-[#22D3EE] focus:outline-none"
              />
              {errorText && (
                <div className="text-xs font-mono text-[#EF4444]" role="alert">
                  {errorText}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2">
              <PrimaryButton
                type="button"
                variant="ghost"
                disabled={verifying}
                onClick={() => setModalOpen(false)}
              >
                Cancel
              </PrimaryButton>
              <PrimaryButton type="submit" variant="gradient" disabled={verifying}>
                {verifying ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <Unlock className="w-4 h-4 shrink-0" />
                )}
                <span>{verifying ? "Verifying…" : "Unlock"}</span>
              </PrimaryButton>
            </div>
          </form>
        </div>
      )}
    </>
  );
};
