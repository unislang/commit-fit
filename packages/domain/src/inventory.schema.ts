/** @file Define project inventory records and configurable language and tooling discovery rules. */

import { z } from 'zod'

const text = z.string().trim().min(1)
const rules = z.record(text, z.array(text))
export const discoverySchema = z.strictObject({
  languages: rules.default({
    TypeScript: ['*.ts', '*.tsx', '*.mts', '*.cts'],
    JavaScript: ['*.js', '*.jsx', '*.mjs', '*.cjs'],
    Java: ['*.java'],
    Kotlin: ['*.kt', '*.kts'],
    Scala: ['*.scala'],
    Python: ['*.py', '*.pyi'],
    Go: ['*.go'],
    Rust: ['*.rs'],
    'C#': ['*.cs'],
    FSharp: ['*.fs'],
    PHP: ['*.php'],
    Ruby: ['*.rb'],
    Swift: ['*.swift'],
    Dart: ['*.dart'],
    SQL: ['*.sql'],
    Shell: ['*.sh', '*.ps1'],
    C: ['*.c', '*.h'],
    'C++': ['*.cpp', '*.hpp', '*.cc'],
    Elixir: ['*.ex', '*.exs'],
    Vue: ['*.vue'],
    CSS: ['*.css', '*.scss'],
    HTML: ['*.html'],
  }),
  manifests: rules.default({
    Node: ['package.json'],
    JVM: ['pom.xml', 'build.gradle', 'build.gradle.kts', 'build.sbt'],
    Python: ['pyproject.toml', 'setup.py', 'requirements*.txt', 'Pipfile'],
    Go: ['go.mod'],
    Rust: ['Cargo.toml'],
    '.NET': ['*.csproj', '*.fsproj', '*.vbproj'],
    PHP: ['composer.json'],
    Ruby: ['Gemfile'],
    Swift: ['Package.swift'],
    Dart: ['pubspec.yaml'],
    Elixir: ['mix.exs'],
    Native: ['CMakeLists.txt', 'vcpkg.json', 'conanfile.*'],
  }),
  managers: z
    .array(
      z.strictObject({
        ecosystem: text,
        manager: text,
        markers: z.array(text).min(1),
      }),
    )
    .default([
      {
        ecosystem: 'Node',
        manager: 'pnpm',
        markers: ['pnpm-lock.yaml', 'pnpm-workspace.yaml'],
      },
      {
        ecosystem: 'Node',
        manager: 'npm',
        markers: ['package-lock.json', 'npm-shrinkwrap.json'],
      },
      {
        ecosystem: 'Node',
        manager: 'Yarn',
        markers: ['yarn.lock', '.yarnrc.yml'],
      },
      { ecosystem: 'Node', manager: 'Bun', markers: ['bun.lock', 'bun.lockb'] },
      { ecosystem: 'JVM', manager: 'Maven', markers: ['pom.xml'] },
      {
        ecosystem: 'JVM',
        manager: 'Gradle',
        markers: ['build.gradle*', 'settings.gradle*'],
      },
      { ecosystem: 'JVM', manager: 'sbt', markers: ['build.sbt'] },
      { ecosystem: 'Python', manager: 'pip', markers: ['requirements*.txt'] },
      { ecosystem: 'Python', manager: 'Poetry', markers: ['poetry.lock'] },
      { ecosystem: 'Python', manager: 'uv', markers: ['uv.lock'] },
      { ecosystem: 'Python', manager: 'Pipenv', markers: ['Pipfile*'] },
      { ecosystem: 'Python', manager: 'PDM', markers: ['pdm.lock'] },
      { ecosystem: 'Go', manager: 'Go modules', markers: ['go.mod', 'go.sum'] },
      { ecosystem: 'Rust', manager: 'Cargo', markers: ['Cargo.toml'] },
      {
        ecosystem: '.NET',
        manager: 'NuGet',
        markers: ['*.csproj', '*.fsproj', '*.vbproj', 'packages.config'],
      },
      { ecosystem: 'PHP', manager: 'Composer', markers: ['composer.json'] },
      { ecosystem: 'Ruby', manager: 'Bundler', markers: ['Gemfile'] },
      { ecosystem: 'Swift', manager: 'SwiftPM', markers: ['Package.swift'] },
      { ecosystem: 'Dart', manager: 'Pub', markers: ['pubspec.yaml'] },
      { ecosystem: 'Elixir', manager: 'Mix', markers: ['mix.exs'] },
      { ecosystem: 'Native', manager: 'vcpkg', markers: ['vcpkg.json'] },
      { ecosystem: 'Native', manager: 'Conan', markers: ['conanfile.*'] },
    ]),
  tools: rules.default({
    TypeScript: ['tsconfig*.json'],
    ESLint: ['eslint.config.*', '.eslintrc*'],
    Prettier: ['.prettierrc*', 'prettier.config.*'],
    Vitest: ['vitest.config.*'],
    Vite: ['vite.config.*'],
    Docker: ['Dockerfile*', 'compose.y*ml'],
    Terraform: ['*.tf'],
    Nx: ['nx.json'],
    Turborepo: ['turbo.json'],
    Bazel: ['BUILD.bazel', 'WORKSPACE.bazel'],
    'GitHub Actions': ['**/.github/workflows/*'],
    Jenkins: ['Jenkinsfile'],
    Make: ['Makefile'],
    Ruff: ['ruff.toml'],
    pytest: ['pytest.ini'],
  }),
  batchFiles: z.int().positive().max(1000).default(64),
  maxBytes: z.int().positive().default(500000),
  trailerKeys: z
    .array(text)
    .default([
      'Task',
      'Refs',
      'Issue',
      'Reviewed-by',
      'Assisted-by',
      'Agent',
      'Component',
    ]),
})
export type Discovery = z.infer<typeof discoverySchema>
export const projectSchema = z.object({
  root: text,
  ecosystems: z.array(text),
  managers: z.array(text),
  manifests: z.array(text),
  tools: z.array(text),
  libraries: z.array(text),
  unparsed: z.array(text),
})
export type Project = z.infer<typeof projectSchema>
