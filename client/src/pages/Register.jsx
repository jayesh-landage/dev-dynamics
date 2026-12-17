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
import { registerSchema } from '../utils/validators.js';

export function Register() {
  const { register: registerUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = location.state?.from?.pathname || '/dashboard';

  useEffect(() => {
    document.title = 'Create Account — DevDynamics';
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(registerSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: {
      name: '',
      email: '',
      password: '',
    },
  });

  const onSubmit = async (values) => {
    try {
      await registerUser(values);
      toast.success('Account created!');
      navigate(redirectTo, { replace: true });
    } catch (error) {
      const serverErrors = error.response?.data?.errors;
      const message =
        serverErrors?.[0]?.message ||
        error.response?.data?.message ||
        'Registration failed. Please try again.';
      toast.error(message);
    }
  };

  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center bg-app-bg px-4 py-12 ">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,rgba(139,92,246,0.14),transparent_60%)]"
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
            id="register-heading"
            className="text-2xl font-bold tracking-tight text-content"
          >
            Create your account
          </h1>
          <p className="mt-1.5 text-sm text-content-muted">
            Start collaborating with your team in real time.
          </p>
        </div>

        <form
          onSubmit={handleSubmit(onSubmit)}
          noValidate
          aria-labelledby="register-heading"
          className="space-y-5"
        >
          <Input
            label="Full name"
            type="text"
            autoComplete="name"
            enterKeyHint="next"
            placeholder="Ada Lovelace"
            required
            error={errors.name?.message}
            {...register('name')}
          />

          <Input
            label="Email address"
            type="email"
            autoComplete="username"
            spellCheck={false}
            autoCapitalize="none"
            enterKeyHint="next"
            placeholder="ada@example.com"
            required
            error={errors.email?.message}
            {...register('email')}
          />

          <Input
            label="Password"
            type="password"
            autoComplete="new-password"
            enterKeyHint="done"
            hint="Minimum 8 characters, including at least 1 letter and 1 number."
            placeholder="Create a strong password"
            required
            error={errors.password?.message}
            {...register('password')}
          />

          <Button type="submit" size="lg" isLoading={isSubmitting} className="w-full">
            Create account
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-content-muted">
          Already have an account?{' '}
          <Link
            to="/login"
            state={location.state}
            className="font-medium text-accent hover:text-accent-hover"
          >
            Sign in
          </Link>
        </p>
      </Card>
    </main>
  );
}

