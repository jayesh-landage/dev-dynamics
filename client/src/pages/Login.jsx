import { zodResolver } from '@hookform/resolvers/zod';
import { Code2 } from 'lucide-react';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import toast from 'react-hot-toast';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { Input } from '../components/ui/Input.jsx';
import { useAuth } from '../hooks/useAuth.js';
import { loginSchema } from '../utils/validators.js';

export function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = location.state?.from?.pathname || '/dashboard';

  useEffect(() => {
    document.title = 'Sign In — DevDynamics';
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(loginSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: {
      email: '',
      password: '',
      rememberMe: false,
    },
  });

  const onSubmit = async (values) => {
    try {
      await login(values);
      toast.success('Welcome back!');
      navigate(redirectTo, { replace: true });
    } catch (error) {
      const message = error.response?.data?.message || 'Unable to sign in. Please try again.';
      toast.error(message);
    }
  };

  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center bg-app-bg px-4 py-12 ">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,rgba(99,102,241,0.14),transparent_60%)]"
      />

      <Link
        to="/"
        className="mb-8 flex items-center gap-2.5 text-content transition-colors hover:text-indigo-600  "
      >
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-md shadow-indigo-500/20 dark:shadow-indigo-950/60">
          <Code2 className="h-5 w-5 text-white" aria-hidden="true" />
        </span>
        <span className="text-xl font-semibold tracking-tight">DevDynamics</span>
      </Link>

      <Card className="w-full max-w-md border-border-default bg-surface p-7   sm:p-8">
        <div className="mb-6">
          <h1
            id="login-heading"
            className="text-2xl font-bold tracking-tight text-content"
          >
            Sign in to your account
          </h1>
          <p className="mt-1.5 text-sm text-content-muted">
            Enter your credentials to access your collaborative workspace.
          </p>
        </div>

        <form
          onSubmit={handleSubmit(onSubmit)}
          noValidate
          aria-labelledby="login-heading"
          className="space-y-5"
        >
          <Input
            label="Email address"
            type="email"
            autoComplete="username"
            spellCheck={false}
            autoCapitalize="none"
            enterKeyHint="next"
            placeholder="you@example.com"
            required
            error={errors.email?.message}
            {...register('email')}
          />

          <Input
            label="Password"
            type="password"
            autoComplete="current-password"
            enterKeyHint="done"
            placeholder="Enter your password"
            required
            error={errors.password?.message}
            {...register('password')}
          />

          <label className="flex cursor-pointer items-center gap-2.5 text-sm text-content-muted select-none">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-border-strong bg-surface accent-indigo-500"
              {...register('rememberMe')}
            />
            <span>Remember me for 30 days</span>
          </label>

          <Button type="submit" size="lg" isLoading={isSubmitting} className="w-full">
            Sign in
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-content-muted">
          Don&apos;t have an account?{' '}
          <Link
            to="/register"
            state={location.state}
            className="font-medium text-accent hover:text-accent-hover"
          >
            Create one
          </Link>
        </p>
      </Card>
    </main>
  );
}

