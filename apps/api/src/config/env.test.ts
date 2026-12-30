import { describe, expect, it } from 'vitest';
import { assertLocalOtpAuthPolicy } from './env';

describe('local staff OTP configuration', () => {
  it('is disabled without requiring an OTP by default', () => {
    expect(() =>
      assertLocalOtpAuthPolicy({
        APP_ENV: 'local',
        LOCAL_EMAIL_OTP_AUTH_ENABLED: false,
        LOCAL_STAFF_OTP: undefined,
      }),
    ).not.toThrow();
  });

  it('rejects enabling local OTP outside local without exposing the configured code', () => {
    expect(() =>
      assertLocalOtpAuthPolicy({
        APP_ENV: 'production',
        LOCAL_EMAIL_OTP_AUTH_ENABLED: true,
        LOCAL_STAFF_OTP: '123456',
      }),
    ).toThrow('may only be enabled when APP_ENV=local');
  });

  it('requires a six-digit server code when enabled locally', () => {
    expect(() =>
      assertLocalOtpAuthPolicy({
        APP_ENV: 'local',
        LOCAL_EMAIL_OTP_AUTH_ENABLED: true,
        LOCAL_STAFF_OTP: undefined,
      }),
    ).toThrow('must be a six-digit code');
    expect(() =>
      assertLocalOtpAuthPolicy({
        APP_ENV: 'local',
        LOCAL_EMAIL_OTP_AUTH_ENABLED: true,
        LOCAL_STAFF_OTP: '123456',
      }),
    ).not.toThrow();
  });
});
