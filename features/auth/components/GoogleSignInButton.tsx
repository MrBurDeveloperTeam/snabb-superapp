import React, { useEffect, useRef } from 'react';

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
const GIS_SRC = 'https://accounts.google.com/gsi/client';

type GoogleId = {
  initialize: (config: { client_id: string; callback: (r: { credential?: string }) => void }) => void;
  renderButton: (el: HTMLElement, options: Record<string, unknown>) => void;
};
const googleId = () => (window as unknown as { google?: { accounts?: { id?: GoogleId } } }).google?.accounts?.id;

export const googleSignInEnabled = Boolean(GOOGLE_CLIENT_ID);

export interface GoogleSignInResult { login: string; password: string }

/**
 * Asks our server (POST /api/auth/google) to check a Google ID token. On success it returns the
 * login plus a one-time "password" that goes through the normal login route, so the caller signs
 * in exactly as it would with a typed password.
 */
export async function googleAuth(
  credential: string,
  options: { mode: 'signin' | 'signup'; invoiceId?: number; accessToken?: string | null },
): Promise<GoogleSignInResult> {
  const response = await fetch('/api/auth/google', {
    method: 'POST', credentials: 'include',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      credential, mode: options.mode, invoice_id: options.invoiceId, access_token: options.accessToken,
    }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.ok) throw new Error(body?.error || 'Google sign-in failed. Try again.');
  return { login: body.login, password: body.password };
}

/** Google's own button. Renders nothing when VITE_GOOGLE_CLIENT_ID is not set. */
export default function GoogleSignInButton({ text = 'signin_with', width = 240, disabled = false, onCredential }: {
  text?: 'signin_with' | 'signup_with' | 'continue_with';
  width?: number;
  disabled?: boolean;
  onCredential: (credential: string) => void;
}) {
  const slot = useRef<HTMLDivElement>(null);
  const callback = useRef(onCredential);
  callback.current = onCredential;

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;
    let cancelled = false;
    const render = () => {
      const gid = googleId();
      if (cancelled || !gid || !slot.current) return;
      gid.initialize({ client_id: GOOGLE_CLIENT_ID, callback: r => { if (r.credential) callback.current(r.credential); } });
      slot.current.replaceChildren();
      gid.renderButton(slot.current, { type: 'standard', theme: 'outline', size: 'large', text, shape: 'pill', width });
    };
    if (googleId()) render();
    else {
      let script = document.querySelector<HTMLScriptElement>(`script[src="${GIS_SRC}"]`);
      if (!script) {
        script = document.createElement('script');
        script.src = GIS_SRC; script.async = true;
        document.head.appendChild(script);
      }
      script.addEventListener('load', render);
    }
    return () => { cancelled = true; };
  }, [text, width]);

  if (!GOOGLE_CLIENT_ID) return null;
  return <div ref={slot} aria-label="Google" aria-disabled={disabled}
    className={`min-h-10 ${disabled ? 'pointer-events-none opacity-60' : ''}`} />;
}
