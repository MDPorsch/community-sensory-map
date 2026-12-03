// The guard against printing process environments (which carry the local session token): what it refuses, and what stays allowed.
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const hook = resolve(import.meta.dirname, '../../.claude/hooks/no-process-env-dump.sh');
const run = (command: string): { code: number | null; err: string } => {
  const r = spawnSync('bash', [hook], { input: JSON.stringify({ tool_name: 'Bash', tool_input: { command } }), encoding: 'utf8' });
  return { code: r.status, err: r.stderr };
};

describe('commands that would print process or shell environments are refused', () => {
  for (const cmd of ['pgrep -fl wrangler', 'pgrep -lf wrangler', 'pgrep -f node -l', 'pgrep -af node', 'echo x; pgrep -fl vitest | head', 'ps -E', 'ps eww -p 1', 'ps auxeww', 'ps -ww -p 4', 'ps -o args= -p 4', 'ps -p 4 -o command', 'printenv', 'env', 'env | grep CLAUDE', 'set', 'export -p', 'declare -x', 'cat /proc/self/environ', 'sysctl kern.procargs2.1', 'cd /tmp && printenv']) {
    it(`refuses: ${cmd}`, () => {
      const r = run(cmd);
      expect(r.code).toBe(2);
      expect(r.err).toContain('Blocked');
      expect(r.err).toContain('npm run proc');
    });
  }
});

describe('ordinary and safe process commands stay allowed', () => {
  for (const cmd of ['pgrep -f wrangler >/dev/null && echo running', 'pgrep -f "vitest|playwright"', 'ps -Ao pid,pcpu,etime,comm', 'ps -p 1 -o comm=', 'npm run proc wrangler', 'env FOO=1 node script.js', 'set -e; node x.js', 'export NODE_ENV=test; npm test', 'echo environment is fine', 'git status', 'ls -la .claude']) {
    it(`allows: ${cmd}`, () => {
      expect(run(cmd).code, cmd).toBe(0);
    });
  }
  it('allows a call with no command at all', () => {
    const r = spawnSync('bash', [hook], { input: '{}', encoding: 'utf8' });
    expect(r.status).toBe(0);
  });
});
