// Reading and judging the widget Wrangler reports. Staging needs Managed mode and exactly one hostname.
import { describe, expect, it } from 'vitest';
import { parseWidgets, widgetProblem } from '../../scripts/lib/turnstile-widget.ts';

const created = { sitekey: '0x4AAAAAAAxxxx', secret: '0x4AAAAAAAsecret', name: 'sensory-map-staging', domains: ['sensory-map-staging.example.workers.dev'], mode: 'managed' };

describe('reading widget output', () => {
  it('finds a widget however the output is wrapped, and skips any banner text before the JSON', () => {
    for (const text of [JSON.stringify(created), `banner line\n${JSON.stringify({ result: created })}`, JSON.stringify([created]), JSON.stringify({ result: [created, { ...created, sitekey: 'other' }] })]) {
      expect(parseWidgets(text)[0]).toMatchObject({ sitekey: created.sitekey, name: created.name, mode: 'managed', secret: created.secret });
    }
    expect(parseWidgets(JSON.stringify({ result: [created, { ...created, sitekey: 'other' }] }))).toHaveLength(2);
  });
  it('copes with nothing, rubbish and a widget without a secret (a listing never carries one)', () => {
    expect(parseWidgets('')).toEqual([]);
    expect(parseWidgets('No Turnstile widgets found.')).toEqual([]);
    expect(parseWidgets('{broken')).toEqual([]);
    expect(parseWidgets(JSON.stringify([{ sitekey: 'k', name: 'n', domains: ['a'], mode: 'managed' }]))[0]?.secret).toBeNull();
  });
});

describe('judging the widget for staging', () => {
  const host = 'sensory-map-staging.example.workers.dev';
  const facts = parseWidgets(JSON.stringify(created))[0]!;
  it('accepts managed mode on exactly the staging hostname', () => expect(widgetProblem(facts, host)).toBeNull());
  it('refuses another mode, another hostname, or more than one', () => {
    expect(widgetProblem({ ...facts, mode: 'invisible' }, host)).toMatch(/expected managed/);
    expect(widgetProblem({ ...facts, domains: ['sensory-map.example.workers.dev'] }, host)).toMatch(/expected only/);
    expect(widgetProblem({ ...facts, domains: [host, 'sensory-map.example.workers.dev'] }, host)).toMatch(/expected only/);
    expect(widgetProblem({ ...facts, domains: [] }, host)).toMatch(/expected only/);
  });
});
