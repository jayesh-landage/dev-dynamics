export const ROOM_TEMPLATE_KEYS = [
  'blank',
  'express-api',
  'python-script',
  'react-playground',
  'cpp-hello',
];

export const ROOM_TEMPLATES = {
  blank: null,
  'express-api': {
    language: 'javascript',
    items: [
      { type: 'folder', path: 'routes', name: 'routes' },
      {
        type: 'file',
        path: 'index.js',
        name: 'index.js',
        language: 'javascript',
        content:
          "import express from 'express';\nimport healthRouter from './routes/health.js';\n\nconst app = express();\napp.use(express.json());\napp.use('/health', healthRouter);\n\nconsole.log('Express API template ready');\n",
      },
      {
        type: 'file',
        path: 'routes/health.js',
        name: 'health.js',
        language: 'javascript',
        content:
          "import { Router } from 'express';\n\nconst router = Router();\nrouter.get('/', (_req, res) => res.json({ status: 'ok' }));\nexport default router;\n",
      },
    ],
  },
  'python-script': {
    language: 'python',
    items: [
      { type: 'folder', path: 'utils', name: 'utils' },
      {
        type: 'file',
        path: 'main.py',
        name: 'main.py',
        language: 'python',
        content:
          "from utils.math_helpers import fibonacci\n\nif __name__ == '__main__':\n    print('Fibonacci(8):', fibonacci(8))\n",
      },
      {
        type: 'file',
        path: 'utils/math_helpers.py',
        name: 'math_helpers.py',
        language: 'python',
        content:
          "def fibonacci(n):\n    a, b = 0, 1\n    for _ in range(n):\n        a, b = b, a + b\n    return a\n",
      },
    ],
  },
  'react-playground': {
    language: 'javascript',
    items: [
      { type: 'folder', path: 'components', name: 'components' },
      {
        type: 'file',
        path: 'App.jsx',
        name: 'App.jsx',
        language: 'javascript',
        content:
          "import { Counter } from './components/Counter.jsx';\n\nexport function App() {\n  return <Counter initial={1} />;\n}\n",
      },
      {
        type: 'file',
        path: 'components/Counter.jsx',
        name: 'Counter.jsx',
        language: 'javascript',
        content:
          "import { useState } from 'react';\n\nexport function Counter({ initial = 0 }) {\n  const [count, setCount] = useState(initial);\n  return <button onClick={() => setCount((c) => c + 1)}>Count: {count}</button>;\n}\n",
      },
    ],
  },
  'cpp-hello': {
    language: 'cpp',
    items: [
      {
        type: 'file',
        path: 'main.cpp',
        name: 'main.cpp',
        language: 'cpp',
        content:
          '#include <iostream>\n#include <vector>\n\nint main() {\n    std::vector<int> nums = {1, 2, 3, 4};\n    int sum = 0;\n    for (int n : nums) sum += n;\n    std::cout << "Sum = " << sum << std::endl;\n    return 0;\n}\n',
      },
    ],
  },
};
