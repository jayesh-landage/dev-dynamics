import {
  ArrowRight,
  Bot,
  Bug,
  Check,
  Code2,
  FolderTree,
  GitBranch,
  MessageSquare,
  MousePointer2,
  Play,
  Terminal,
  Users,
} from 'lucide-react';
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Container } from '../components/layout/Container.jsx';
import { Footer } from '../components/layout/Footer.jsx';
import { Navbar } from '../components/layout/Navbar.jsx';
import { Badge } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { useAuth } from '../hooks/useAuth.js';

const FEATURES = [
  {
    icon: Users,
    title: 'Live collaborative editing',
    description:
      'Edit files simultaneously with conflict-free Yjs CRDT synchronization and automatic MongoDB persistence.',
  },
  {
    icon: MousePointer2,
    title: 'Cursors and presence',
    description:
      'See live colored cursors, selections, typing indicators, and follow teammates across files in one click.',
  },
  {
    icon: FolderTree,
    title: 'Multi-file projects',
    description:
      'Organize nested folders, drag-and-drop files, switch editor tabs, and download the full project as a ZIP.',
  },
  {
    icon: MessageSquare,
    title: 'Live chat',
    description:
      'Discuss changes in real time with emoji reactions, unread badges, and one-click code snippet insertion.',
  },
  {
    icon: Terminal,
    title: 'Run code in the browser',
    description:
      'Execute JavaScript and Python in an isolated Web Worker sandbox with custom stdin and shareable output.',
  },
  {
    icon: Bug,
    title: 'Shared debugger',
    description:
      'Set breakpoints, step through execution traces together, and inspect call stacks and variables live.',
  },
  {
    icon: Bot,
    title: 'AI assistant with citations',
    description:
      'Ask questions grounded in your room files, jump to cited lines, and apply diff-backed edits in one click.',
  },
  {
    icon: GitBranch,
    title: 'Version history',
    description:
      'Capture manual and automatic snapshots, compare file diffs side-by-side, and restore safely anytime.',
  },
];

const HOW_IT_WORKS = [
  {
    step: '01',
    title: 'Create or pick a template',
    description:
      'Spin up an Express API, Python script, React playground, or blank workspace in seconds.',
  },
  {
    step: '02',
    title: 'Invite your team',
    description:
      'Share a short room link with owner, editor, or viewer permissions and optional password protection.',
  },
  {
    step: '03',
    title: 'Code, run, debug & ship',
    description:
      'Edit simultaneously, execute in isolated sandboxes, step-debug together, and export your project.',
  },
];

const TECH_STACK = ['React', 'Node.js', 'Yjs', 'MongoDB', 'Monaco'];

export function Landing() {
  const { isAuthenticated } = useAuth();

  useEffect(() => {
    document.title = 'DevDynamics — Code together. In real time.';
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-app-bg text-content">
      <Navbar />

      <main className="flex-1">
        {/* Hero */}
        <section className="relative overflow-hidden border-b border-border-default/70 bg-gradient-to-b from-accent/5 via-transparent to-transparent">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 -top-40 -z-10 flex justify-center blur-3xl"
          >
            <div className="h-96 w-[56rem] rounded-full bg-gradient-to-tr from-indigo-500/20 via-violet-500/15 to-cyan-500/10" />
          </div>

          <Container className="py-20 lg:py-28">
            <div className="grid items-center gap-12 lg:grid-cols-2">
              {/* Left Column */}
              <div className="min-w-0 text-left">
                <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-accent/30 bg-accent/10 px-3.5 py-1.5 text-xs font-medium text-accent">
                  <Code2 className="h-4 w-4" aria-hidden="true" />
                  <span>Real-time Collaborative Engineering Platform</span>
                </div>

                <h1 className="text-5xl font-bold tracking-tight text-content lg:text-6xl">
                  Code together.{' '}
                  <span className="bg-gradient-to-r from-indigo-600 via-violet-600 to-indigo-500 bg-clip-text text-transparent dark:from-indigo-400 dark:via-violet-400 dark:to-indigo-300">
                    In real time.
                  </span>
                </h1>

                <p className="mt-6 max-w-2xl text-lg leading-relaxed text-content-muted">
                  Build, debug, and ship faster in shared browser workspaces powered by live
                  multiplayer CRDT editing, a cited RAG AI assistant, sandboxed execution, and team
                  chat.
                </p>

                <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                  {isAuthenticated ? (
                    <Link to="/dashboard" className="w-full sm:w-auto">
                      <Button
                        variant="primary"
                        size="lg"
                        className="w-full sm:w-auto"
                        rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
                      >
                        Go to Dashboard
                      </Button>
                    </Link>
                  ) : (
                    <>
                      <Link to="/register" className="w-full sm:w-auto">
                        <Button
                          variant="primary"
                          size="lg"
                          className="w-full sm:w-auto"
                          rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
                        >
                          Get Started
                        </Button>
                      </Link>
                      <Link to="/login" className="w-full sm:w-auto">
                        <Button variant="secondary" size="lg" className="w-full sm:w-auto">
                          Login
                        </Button>
                      </Link>
                    </>
                  )}
                </div>

                <ul className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-content-muted">
                  <li className="inline-flex items-center gap-2">
                    <Check className="h-4 w-4 text-success" aria-hidden="true" />
                    <span>Zero local setup</span>
                  </li>
                  <li className="inline-flex items-center gap-2">
                    <Check className="h-4 w-4 text-success" aria-hidden="true" />
                    <span>Sandboxed JS &amp; Python</span>
                  </li>
                  <li className="inline-flex items-center gap-2">
                    <Check className="h-4 w-4 text-success" aria-hidden="true" />
                    <span>Role-based room access</span>
                  </li>
                </ul>
              </div>

              {/* Right Column: Product Mock */}
              <div className="min-w-0 w-full overflow-hidden rounded-2xl border border-border-default bg-surface shadow-2xl">
                {/* Title bar & file tabs */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-default bg-surface-2 px-4 py-2.5 text-xs">
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-1.5" aria-hidden="true">
                      <span className="h-2.5 w-2.5 rounded-full bg-rose-500/80" />
                      <span className="h-2.5 w-2.5 rounded-full bg-amber-500/80" />
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-500/80" />
                    </div>
                    <div className="flex items-center gap-1 font-mono text-[11px]">
                      <span className="rounded-md bg-surface px-2.5 py-1 font-medium text-content shadow-sm">
                        src/server.js
                      </span>
                      <span className="rounded-md px-2.5 py-1 text-content-muted">utils.py</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-success">
                      <Play className="h-3 w-3" aria-hidden="true" />
                      Run
                    </span>
                    <span className="rounded-full bg-accent/15 px-2.5 py-0.5 text-[11px] font-medium text-accent">
                      2 live
                    </span>
                  </div>
                </div>

                {/* Code + Live Chat Split */}
                <div className="grid grid-cols-1 divide-y divide-border-default sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                  <div className="col-span-2 min-w-0 space-y-2 overflow-x-auto bg-code-bg p-5 font-mono text-xs text-code-text">
                    <div>
                      <span className="mr-3 select-none text-content-subtle">1</span>
                      <span className="text-violet-600 dark:text-violet-400">import</span> express{' '}
                      <span className="text-violet-600 dark:text-violet-400">from</span>{' '}
                      <span className="text-emerald-600 dark:text-emerald-400">&apos;express&apos;</span>;
                    </div>
                    <div>
                      <span className="mr-3 select-none text-content-subtle">2</span>
                      <span className="text-violet-600 dark:text-violet-400">const</span> app = express();
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="mr-2 select-none text-content-subtle">3</span>
                      <span>app.get(</span>
                      <span className="text-emerald-600 dark:text-emerald-400">&apos;/api/health&apos;</span>
                      <span>, (req, res) =&gt; res.json(&#123; ok: true &#125;));</span>
                      <span className="ml-1 inline-flex items-center gap-1 rounded bg-indigo-600 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-white">
                        <span className="h-3 w-0.5 bg-white/80" aria-hidden="true" />
                        Ada
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="mr-2 select-none text-content-subtle">4</span>
                      <span>app.listen(3000);</span>
                      <span className="ml-1 inline-flex items-center gap-1 rounded bg-emerald-600 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-white">
                        <span className="h-3 w-0.5 bg-white/80" aria-hidden="true" />
                        Ravi
                      </span>
                    </div>
                    <div className="pt-2 text-[11px] text-content-muted">
                      <span className="mr-3 select-none text-content-subtle">5</span>
                      <span className="text-content-subtle">&#47;&#47; Synced via Yjs CRDT</span>
                    </div>
                  </div>

                  {/* Mini Chat / AI Bubble */}
                  <div className="flex flex-col justify-between gap-3 bg-surface p-4 text-xs">
                    <div className="space-y-2.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-content-muted">
                        Room Chat
                      </div>
                      <div className="rounded-xl border border-border-default bg-surface-2 p-2.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-content">Ada</span>
                          <span className="text-content-subtle">just now</span>
                        </div>
                        <p className="mt-1 text-content-muted">
                          Added `/api/health` — ready to run tests!
                        </p>
                      </div>
                    </div>
                    <div className="rounded-xl border border-accent/25 bg-accent/10 p-2.5">
                      <div className="font-semibold text-accent">DevDynamics AI</div>
                      <p className="mt-1 text-content-muted">
                        Cited <span className="font-mono text-accent">[server.js:3]</span>: returns
                        200 OK.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </Container>
        </section>

        {/* Features */}
        <section id="features" className="py-20 lg:py-28">
          <Container>
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="text-3xl font-bold tracking-tight text-content lg:text-4xl">
                Everything your team needs to build together
              </h2>
              <p className="mt-4 text-base text-content-muted">
                From conflict-free editing and live cursors to browser-sandboxed execution and
                diff-backed AI suggestions.
              </p>
            </div>

            <div className="mt-12 grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
              {FEATURES.map(({ icon: Icon, title, description }) => (
                <Card
                  key={title}
                  className="flex h-full flex-col border-border-default bg-surface p-6 text-left shadow-sm transition-colors hover:border-accent/50"
                >
                  <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-accent/20 bg-accent/10 text-accent">
                    <Icon className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <h3 className="text-base font-semibold text-content">{title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-content-muted">{description}</p>
                </Card>
              ))}
            </div>
          </Container>
        </section>

        {/* How it works */}
        <section id="how-it-works" className="border-t border-border-default/70 bg-surface/40 py-20 lg:py-28">
          <Container>
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="text-3xl font-bold tracking-tight text-content lg:text-4xl">
                How it works
              </h2>
              <p className="mt-4 text-base text-content-muted">
                Go from an empty workspace to live collaborative debugging in three steps.
              </p>
            </div>

            <div className="relative mt-12 grid gap-8 md:grid-cols-3">
              {/* Connecting line on desktop */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-1/6 right-1/6 top-9 hidden h-px bg-border-strong md:block"
              />
              {HOW_IT_WORKS.map((item) => (
                <Card
                  key={item.step}
                  className="relative flex h-full flex-col border-border-default bg-surface p-6 text-left shadow-sm"
                >
                  <span className="inline-flex w-fit items-center rounded-full border border-accent/30 bg-accent/10 px-3 py-1 font-mono text-xs font-bold text-accent">
                    STEP {item.step}
                  </span>
                  <h3 className="mt-4 text-lg font-semibold text-content">{item.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-content-muted">
                    {item.description}
                  </p>
                </Card>
              ))}
            </div>

            {/* Tech strip */}
            <div className="mt-16 flex flex-wrap items-center justify-center gap-3">
              {TECH_STACK.map((tech) => (
                <Badge key={tech} variant="default" size="md" className="px-3.5 py-1.5 text-xs">
                  {tech}
                </Badge>
              ))}
            </div>
          </Container>
        </section>

        {/* Final CTA band */}
        <section className="border-t border-border-default bg-accent/5 py-16 lg:py-20">
          <Container className="text-center">
            <h2 className="text-3xl font-bold tracking-tight text-content lg:text-4xl">
              Ready to code together?
            </h2>
            <p className="mx-auto mt-3 max-w-2xl text-base text-content-muted">
              Create your first collaborative room in seconds and invite your team with a single
              link.
            </p>
            <div className="mt-8 flex justify-center">
              <Link to={isAuthenticated ? '/dashboard' : '/register'}>
                <Button
                  variant="primary"
                  size="lg"
                  rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
                >
                  {isAuthenticated ? 'Open Dashboard' : 'Start Coding Free'}
                </Button>
              </Link>
            </div>
          </Container>
        </section>
      </main>

      <Footer />
    </div>
  );
}
