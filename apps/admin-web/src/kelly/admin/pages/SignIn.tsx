'use client';

import { Button as KellyButton } from '@/kelly/shared/components/Button';
import { Input as KellyInput } from '@/kelly/shared/components/Input';
import {
  requestEmailOtpResponseSchema,
  staffEmailSchema,
  staffIdentityResponseSchema,
} from '@ecomdy/contracts';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, apiFetch } from '@/lib/api-client';
import { LoginLayout } from '@/kelly/admin/components/LoginLayout';
import { prefetchOverview } from '@/kelly/admin/lib/overview';
import { me } from '@/kelly/admin/lib/me';
import { setAuthenticatedSession, useSession } from '@/kelly/admin/lib/session';
import { useSignInWelcome } from '@/kelly/admin/lib/welcome';
import s from './Login.module.css';

export function SignIn() {
  const { phase, still, play } = useSignInWelcome();
  const session = useSession();
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [step, setStep] = useState<'email' | 'otp'>('email');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [panelArt, setPanelArt] = useState<string>();

  useEffect(() => {
    let active = true;
    void fetch('/login-illustration.svg')
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Could not load sign-in artwork (${response.status}).`);
        }
        return response.text();
      })
      .then((svg) => {
        if (active) {
          setPanelArt(svg.replace(/^\s*<\?xml[^>]*\?>\s*/i, ''));
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          console.error('Could not load Kelly sign-in artwork.', reason);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  async function requestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedEmail = staffEmailSchema.safeParse(email);
    if (!parsedEmail.success) {
      setError('Enter a valid work email.');
      return;
    }

    setPending(true);
    setError('');
    try {
      const response = await apiFetch('/auth/email-otp/challenges', requestEmailOtpResponseSchema, {
        method: 'POST',
        json: { email: parsedEmail.data },
      });
      setEmail(parsedEmail.data);
      setChallengeId(response.data.challengeId);
      setStep('otp');
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setPending(false);
    }
  }

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      const response = await apiFetch('/auth/email-otp/verify', staffIdentityResponseSchema, {
        method: 'POST',
        json: { challengeId, otp },
      });
      if (response.data.side !== 'ECOMDY') {
        if (response.data.role === 'ADMIN') {
          window.location.assign('/partner/accounts');
          return;
        }
        setError('Only the team leader can sign in here for now.');
        return;
      }
      setAuthenticatedSession(response.data);
      play('/ecomdy/overview', prefetchOverview(me));
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setPending(false);
    }
  }

  function changeEmail() {
    setStep('email');
    setChallengeId('');
    setOtp('');
    setError('');
  }

  return (
    <LoginLayout
      panelTitle="Every customer request, in one place."
      panelLine="Your team, your rules."
      panelImage={panelArt ? undefined : '/login-illustration.svg'}
      panelArt={panelArt}
      sideMark={<SupportMark />}
      ecomdyGlow
      welcome={{
        phase,
        name: session?.firstName ?? '',
        logo: (
          <span className={s.brand}>
            <img className={s.brandMark} src="/ecomdy-logo.png" alt="" />
            <span className={s.brandWord}>Ecomdy</span>
          </span>
        ),
        still,
      }}
    >
      <div className={s.stepIn}>
        <div className={s.heading}>
          <h1>Sign in to Support Center</h1>
          <p className={s.lead}>
            {step === 'email'
              ? 'Enter your work email to continue.'
              : 'Enter the six-digit code we sent to your email.'}
          </p>
        </div>
        {step === 'email' ? (
          <form className={s.form} onSubmit={(event) => void requestCode(event)}>
            <KellyInput
              className={s.field}
              label="Work email"
              type="email"
              autoComplete="username"
              placeholder="name@company.com"
              value={email}
              onChange={(event) => setEmail(event.currentTarget.value)}
              required
            />
            {error && (
              <p className={s.formError} role="alert">
                {error}
              </p>
            )}
            <KellyButton type="submit" fullWidth disabled={pending} loading={pending}>
              Continue
            </KellyButton>
          </form>
        ) : (
          <form className={s.form} onSubmit={(event) => void verifyCode(event)}>
            <div className={s.emailRow}>
              <span className={s.emailValue}>{email}</span>
              <KellyButton type="button" variant="link" className={s.change} onClick={changeEmail}>
                Change
              </KellyButton>
            </div>
            <KellyInput
              className={s.field}
              label="One-time code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="123456"
              value={otp}
              onChange={(event) => setOtp(event.currentTarget.value.replace(/\D/g, '').slice(0, 6))}
              pattern="[0-9]{6}"
              maxLength={6}
              required
            />
            {error && (
              <p className={s.formError} role="alert">
                {error}
              </p>
            )}
            <KellyButton
              type="submit"
              fullWidth
              disabled={pending || otp.length !== 6}
              loading={pending}
            >
              Verify and sign in
            </KellyButton>
          </form>
        )}
        {step === 'otp' && (
          <p className={s.needAccess} role="status">
            If this email has access, a code is on its way. It expires in 5 minutes.
          </p>
        )}
      </div>
    </LoginLayout>
  );
}

export default SignIn;

function errorMessage(reason: unknown): string {
  if (reason instanceof ApiError) {
    if (reason.status === 404) return 'Email sign-in is not enabled for this environment.';
    return reason.message;
  }
  return 'Sign-in could not be completed. Try again.';
}

function SupportMark() {
  return (
    <div className={s.supportMark}>
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        focusable="false"
      >
        <path
          d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H11l-4.2 3.6c-.5.4-1.3.1-1.3-.6V16h0A2.5 2.5 0 0 1 4 13.5z"
          fill="#2f2bc6"
        />
        <circle cx="8.5" cy="9.5" r="1.25" fill="#fff" />
        <circle cx="12" cy="9.5" r="1.25" fill="#fff" />
        <circle cx="15.5" cy="9.5" r="1.25" fill="#fff" />
      </svg>
      <span>Support Center</span>
    </div>
  );
}
