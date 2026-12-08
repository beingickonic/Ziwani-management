import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { AuthError } from '../api/auth';
import { useAuth } from '../auth/AuthContext';
import { Alert, type AlertStatus } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { PasswordField } from '../components/ui/PasswordField';
import { TextField } from '../components/ui/TextField';
import { applyTheme, getInitialTheme, saveTheme, type Theme } from '../lib/theme';

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Enter your email address.')
    .email('Enter a valid email address.'),
  password: z.string().min(1, 'Enter your password.'),
});

type LoginFormValues = z.infer<typeof loginSchema>;

interface ServerAlertState {
  status: AlertStatus;
  message: string;
}

function mapAuthErrorToAlert(error: unknown): ServerAlertState {
  if (error instanceof AuthError) {
    switch (error.code) {
      case 'INVALID_CREDENTIALS': {
        const remaining = error.attemptsRemaining ?? 0;
        const unit = remaining === 1 ? 'attempt' : 'attempts';
        return {
          status: 'critical',
          message: `Email or password is incorrect. ${remaining} ${unit} left before this account is locked.`,
        };
      }
      case 'ACCOUNT_LOCKED':
        return {
          status: 'critical',
          message: 'This account is locked after 5 failed attempts. Ask an admin to unlock it.',
        };
      case 'ACCOUNT_PENDING':
        return {
          status: 'yolk',
          message: 'Your account is waiting for approval. You can sign in once an admin approves it.',
        };
      case 'ACCOUNT_DISABLED':
        return {
          status: 'critical',
          message: 'This account has been disabled. Contact the farm office.',
        };
      case 'NETWORK':
        return {
          status: 'critical',
          message: "Couldn't reach the server. Check your connection and try again.",
        };
    }
  }

  return {
    status: 'critical',
    message: "Couldn't reach the server. Check your connection and try again.",
  };
}

export function LoginPage() {
  const { isAuthenticated, loading, login } = useAuth();
  const navigate = useNavigate();
  const [theme, setTheme] = useState<Theme>(getInitialTheme);
  const [serverAlert, setServerAlert] = useState<ServerAlertState | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    shouldFocusError: true,
    defaultValues: {
      email: '',
      password: '',
    },
  });

  if (!loading && isAuthenticated) {
    return <Navigate to="/today" replace />;
  }

  const handleToggleTheme = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    applyTheme(next);
    saveTheme(next);
  };

  const onSubmit = async (values: LoginFormValues) => {
    setServerAlert(null);
    try {
      await login(values.email, values.password);
      navigate('/today', { replace: true });
    } catch (error) {
      setValue('password', '', { shouldValidate: false });
      setServerAlert(mapAuthErrorToAlert(error));
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-paper text-ink">
      <header className="flex justify-end px-4 pt-4 sm:px-6 sm:pt-5">
        <Button variant="text" onClick={handleToggleTheme}>
          {theme === 'dark' ? 'Light mode' : 'Dark mode'}
        </Button>
      </header>

      <main className="flex flex-1 items-center justify-center sm:px-4 sm:py-8">
        <section
          aria-labelledby="login-title"
          className="w-full max-w-[400px] bg-surface px-4 py-6 sm:rounded-control sm:border sm:border-rule sm:p-8"
        >
          <div className="mb-6">
            <p className="text-section-title text-ink">Ziwani Farm</p>
            <h1 id="login-title" className="mt-1 text-page-title text-ink">
              Sign in
            </h1>
            <p className="mt-1.5 text-body text-muted">Daily records for the farm in Thika.</p>
          </div>

          {serverAlert ? (
            <div className="mb-5">
              <Alert status={serverAlert.status}>{serverAlert.message}</Alert>
            </div>
          ) : null}

          <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
            <TextField
              label="Email"
              type="email"
              inputMode="email"
              autoComplete="username"
              error={errors.email?.message}
              {...register('email')}
            />

            <PasswordField
              label="Password"
              autoComplete="current-password"
              error={errors.password?.message}
              {...register('password')}
            />

            <div className="pt-1">
              <Button type="submit" fullWidth disabled={isSubmitting}>
                {isSubmitting ? 'Signing in' : 'Sign in'}
              </Button>
            </div>
          </form>

          <div className="mt-6 border-t border-rule pt-4 text-body">
            <p className="text-ink">
              New customer?{' '}
              <Link
                to="/register"
                className="font-medium text-pine underline-offset-4 hover:underline focus-visible:rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pine focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
              >
                Register
              </Link>
            </p>
            <p className="mt-1.5 text-label text-muted">
              Staff accounts are created by an admin.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
