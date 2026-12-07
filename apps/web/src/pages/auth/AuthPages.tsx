import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { forgotPasswordSchema, loginSchema, resetPasswordSchema, Role, verifyOtpSchema } from '@oms/shared';
import { apiClient } from '../../lib/api';
import { useAuthStore } from '../../store/authStore';

function getHomePath(role: Role): string {
  if (role === Role.ADMIN) return '/admin';
  if (role === Role.EMPLOYEE) return '/employee';
  return '/intern';
}

export function LoginPage() {
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [otpToken, setOtpToken] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
  });

  const otpForm = useForm<{ code: string }>({
    resolver: zodResolver(z.object({ code: verifyOtpSchema.shape.code })),
  });

  const onLogin = async (values: z.infer<typeof loginSchema>) => {
    setErrorMsg(null);
    try {
      const res = await apiClient.login(values);
      if (res.data.requiresOtp && res.data.otpToken) {
        setOtpToken(res.data.otpToken);
        return;
      }
      if (res.data.user && res.data.accessToken) {
        setSession(res.data.user, res.data.accessToken);
        navigate(getHomePath(res.data.user.role));
      }
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const onVerifyOtp = async (values: { code: string }) => {
    if (!otpToken) return;
    setErrorMsg(null);
    try {
      const res = await apiClient.verifyOtp({ otpToken, code: values.code });
      if (res.data.user && res.data.accessToken) {
        setSession(res.data.user, res.data.accessToken);
        navigate(getHomePath(res.data.user.role));
      }
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const fillDemo = (email: string) => {
    setValue('email', email);
    setValue('password', 'Password123!');
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 dark:bg-slate-950">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-600 text-xl font-black text-white">
            O
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Sign in to OMS</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Role-Based Task Management System
          </p>
        </div>

        {errorMsg && (
          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300">
            {errorMsg}
          </div>
        )}

        {!otpToken ? (
          <form onSubmit={handleSubmit(onLogin)} className="space-y-4">
            <div>
              <label className="block text-sm font-medium">Email</label>
              <input
                type="email"
                {...register('email')}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                placeholder="name@oms.company"
              />
              {errors.email && <p className="mt-1 text-xs text-rose-600">{errors.email.message}</p>}
            </div>

            <div>
              <label className="block text-sm font-medium">Password</label>
              <input
                type="password"
                {...register('password')}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                placeholder="••••••••"
              />
              {errors.password && (
                <p className="mt-1 text-xs text-rose-600">{errors.password.message}</p>
              )}
            </div>

            <div className="flex justify-end">
              <Link
                to="/forgot-password"
                className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                Forgot password?
              </Link>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {isSubmitting ? 'Signing in...' : 'Sign In'}
            </button>

            <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                Demo Quick-Fill Accounts
              </p>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => fillDemo('admin@oms.company')}
                  className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  Admin
                </button>
                <button
                  type="button"
                  onClick={() => fillDemo('priya.sharma@oms.company')}
                  className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  Employee
                </button>
                <button
                  type="button"
                  onClick={() => fillDemo('kabir.intern@oms.company')}
                  className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  Intern
                </button>
              </div>
            </div>
          </form>
        ) : (
          <form onSubmit={otpForm.handleSubmit(onVerifyOtp)} className="space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Enter the 6-digit Admin 2FA OTP code to complete login.
            </p>
            <input
              {...otpForm.register('code')}
              maxLength={6}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-center text-lg tracking-widest dark:border-slate-700 dark:bg-slate-950"
              placeholder="000000"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Verify OTP
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const { register, handleSubmit } = useForm<z.infer<typeof forgotPasswordSchema>>({
    resolver: zodResolver(forgotPasswordSchema),
  });

  const onSubmit = async (v: z.infer<typeof forgotPasswordSchema>) => {
    await apiClient.forgotPassword(v.email);
    setSent(true);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 dark:bg-slate-950">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-slate-900">
        <h1 className="text-xl font-bold">Reset your password</h1>
        {sent ? (
          <p className="mt-3 text-sm text-emerald-600">
            If an account exists with that email, reset instructions have been sent.
          </p>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="mt-4 space-y-4">
            <input
              type="email"
              {...register('email')}
              placeholder="Enter your email"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <button className="w-full rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white">
              Send Reset Link
            </button>
          </form>
        )}
        <Link to="/login" className="mt-4 block text-center text-xs text-blue-600 hover:underline">
          Back to login
        </Link>
      </div>
    </div>
  );
}

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const { register, handleSubmit } = useForm<z.infer<typeof resetPasswordSchema>>({
    resolver: zodResolver(resetPasswordSchema),
  });

  const onSubmit = async (v: z.infer<typeof resetPasswordSchema>) => {
    try {
      await apiClient.resetPassword(v);
      navigate('/login');
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 dark:bg-slate-950">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-slate-900">
        <h1 className="text-xl font-bold">Set New Password</h1>
        {errorMsg && <p className="mt-2 text-xs text-rose-600">{errorMsg}</p>}
        <form onSubmit={handleSubmit(onSubmit)} className="mt-4 space-y-4">
          <input
            {...register('token')}
            placeholder="Reset token"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="password"
            {...register('newPassword')}
            placeholder="New strong password"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <button className="w-full rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white">
            Update Password
          </button>
        </form>
      </div>
    </div>
  );
}
