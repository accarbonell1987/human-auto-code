import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const GATE = join(dirname(fileURLToPath(import.meta.url)), 'stop-gate.sh');

const git = (cwd, ...args) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, encoding: 'utf8' }).trim();

const write = (root, path, text) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};

const features = (passes) =>
  JSON.stringify({ features: [{ id: 'F001', titulo: 'Uno', passes }] }, null, 2);

/** Repo with one finished feature, an approval for HEAD and autonomous mode on. */
const createRepo = (t, { passes = true } = {}) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'gate con espacio-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  git(root, 'init', '-q', '-b', 'main');
  write(root, '.gitignore', '.auto-code/\n.claude/\n');
  write(root, 'app.js', 'uno\n');
  write(root, 'docs/auto-code/features.json', features(passes));
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'base');
  activate(root);
  return root;
};

const activate = (root) => write(root, '.auto-code/state/autonomo', 'hoy\n');

const approve = (root, { sha = git(root, 'rev-parse', 'HEAD'), title = 'F001 · final' } = {}) =>
  write(root, 'docs/auto-code/qa/APROBADO.md', `## APROBADO · ${title}\n\nFecha: 2026-12-23\nCommit: ${sha}\n`);

const run = (projectDir, cwd = projectDir) => {
  const result = spawnSync('bash', [GATE], {
    cwd: projectDir,
    input: JSON.stringify({ session_id: 'x', cwd, hook_event_name: 'Stop' }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: projectDir },
    encoding: 'utf8',
  });
  return { code: result.status, err: result.stderr };
};

const isActive = (root) => existsSync(join(root, '.auto-code/state/autonomo'));

test('does nothing without autonomous mode', (t) => {
  const root = createRepo(t, { passes: false });
  rmSync(join(root, '.auto-code'), { recursive: true });
  assert.equal(run(root).code, 0);
});

test('blocks while features are pending', (t) => {
  const root = createRepo(t, { passes: false });
  const { code, err } = run(root);
  assert.equal(code, 2);
  assert.match(err, /Quedan 1 funcionalidades/);
});

test('releases when the final approval matches the current code', (t) => {
  const root = createRepo(t);
  approve(root);
  assert.equal(run(root).code, 0);
  assert.equal(isActive(root), false);
});

test('docs committed after the approval keep it valid', (t) => {
  const root = createRepo(t);
  approve(root);
  write(root, 'docs/auto-code/estado.md', 'listo\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'docs');
  assert.equal(run(root).code, 0);
});

test('a later code change voids the approval', async (t) => {
  const changes = {
    committed: (root) => {
      write(root, 'app.js', 'dos\n');
      git(root, 'commit', '-qam', 'cambio');
    },
    uncommitted: (root) => write(root, 'app.js', 'dos\n'),
    'new file': (root) => write(root, 'nuevo.js', 'x\n'),
    'criteria edited': (root) => write(root, 'docs/auto-code/features.json', `${features(true)}\n\n`),
  };
  for (const [name, change] of Object.entries(changes)) {
    await t.test(name, (t2) => {
      const root = createRepo(t2);
      approve(root);
      change(root);
      const { code, err } = run(root);
      assert.equal(code, 2);
      assert.match(err, /ya no vale/);
      assert.equal(isActive(root), true);
    });
  }
});

test('rejects approvals that are not final or name no commit', (t) => {
  const root = createRepo(t);
  approve(root, { title: 'F001' });
  assert.match(run(root).err, /no es la evaluación final/);
  approve(root, { sha: 'deadbeef1' });
  assert.match(run(root).err, /no indica un commit/);
});

test('only the last entry counts', (t) => {
  const root = createRepo(t);
  approve(root);
  const path = join(root, 'docs/auto-code/qa/APROBADO.md');
  writeFileSync(path, `${readFileSync(path, 'utf8')}\n## APROBADO · F001\nCommit: ${git(root, 'rev-parse', 'HEAD')}\n`);
  assert.equal(run(root).code, 2);
});

test('works in a worktree while the project dir is the main checkout', (t) => {
  const root = createRepo(t, { passes: false });
  rmSync(join(root, '.auto-code'), { recursive: true });
  const tree = join(root, '.claude/worktrees/tarea');
  git(root, 'worktree', 'add', '-q', '-b', 'tarea', tree);
  activate(tree);
  mkdirSync(join(tree, 'src'));
  assert.equal(run(root, join(tree, 'src')).code, 2);

  write(tree, 'docs/auto-code/features.json', features(true));
  git(tree, 'commit', '-qam', 'lista');
  approve(tree);
  assert.equal(run(root, tree).code, 0);
  assert.equal(isActive(tree), false);
});

test('gives up after five failed verifications and leaves a note', (t) => {
  const root = createRepo(t);
  write(root, 'scripts/verify.sh', '#!/bin/bash\necho roto\nexit 1\n');
  execFileSync('chmod', ['+x', join(root, 'scripts/verify.sh')]);
  for (let i = 0; i < 5; i += 1) assert.equal(run(root).code, 2);
  assert.equal(run(root).code, 0);
  assert.match(readFileSync(join(root, 'docs/auto-code/BLOQUEO.md'), 'utf8'), /después de 5 intentos/);
});
