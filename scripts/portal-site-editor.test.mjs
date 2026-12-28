/**
 * Rules behind the Site editor box: which colors and pictures a client may
 * change, what a draft's pull request must look like before it is merged, and
 * what the GitHub client sends.
 *   npm run portal:test
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import './support/site-modules.mjs';

const {
  AI_APPS,
  SITE_EDITOR_LIMITS,
  applyColors,
  colorLabel,
  fullHex,
  imageKindOf,
  imageProblem,
  onlyColorsChanged,
  parseColorChanges,
  parseSiteSettings,
  parseSummary,
  pullProblem,
  pullText,
  readColors,
  siteEditorView,
  sniffImage,
  summaryCount,
  summaryLines,
} = await import('../lib/portal/site-editor.ts');
const { GitHubError, blobSha, fromBase64, gitHub, toBase64 } =
  await import('../lib/portal/github.ts');
const { CLIENT_BOXES } = await import('../lib/portal/balance.ts');

const CSS = [
  '/* :root { --ghost:#000000; } */',
  '@font-face { font-family:"Body"; src:url(/fonts/body.woff2); }',
  ':root {',
  '  --navy:#1A4262; --navy-deep:#002C48;',
  '  --white:#fff;',
  '  /* --old:#123456; */',
  '  --font:"Body {#aaaaaa}", sans-serif;',
  '  --shade:rgb(0 0 0 / 0.2);',
  '  --loud:#FF0000 !important;',
  '  --size:1.5rem;',
  '  --last:#abcdef',
  '}',
  ':root { --second:#111111; }',
  'a { color:#222222; }',
  '',
].join('\n');

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2]);
const WEBP = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 1,
]);

test('the Site editor box and the AI apps are listed', () => {
  assert.ok(CLIENT_BOXES.some((box) => box.id === 'site-editor'));
  assert.deepEqual(
    AI_APPS.map((app) => app.id),
    ['claude', 'chatgpt', 'gemini', 'grok', 'muse'],
  );
});

test('only hex colors in the first :root block can be changed', () => {
  assert.deepEqual(readColors(CSS), [
    { name: 'navy', value: '#1A4262' },
    { name: 'navy-deep', value: '#002C48' },
    { name: 'white', value: '#fff' },
    { name: 'last', value: '#abcdef' },
  ]);
  assert.deepEqual(readColors('body { color:#000000; }'), []);
  assert.equal(fullHex('#fff'), '#FFFFFF');
  assert.equal(fullHex('#abcdef'), '#ABCDEF');
  assert.equal(colorLabel('navy-deep'), 'Navy deep');
});

test('a color inside a nested rule in :root is not offered and not rewritten', () => {
  const nested = [
    ':root {',
    '  --bg:#ffffff;',
    '  @media (prefers-color-scheme: dark) { --bg:#000000; --only-dark:#111111; }',
    '  &.dark { --bg:#222222; }',
    '  --ink:#1E1B16;',
    '  --odd:#333333 { color:red };',
    '}',
    '',
  ].join('\n');
  assert.deepEqual(readColors(nested), [
    { name: 'bg', value: '#ffffff' },
    { name: 'ink', value: '#1E1B16' },
  ]);

  // The value the client saw is the top-level one, and only it changes.
  const result = applyColors(nested, [
    { name: 'bg', from: '#FFFFFF', to: '#FAFAFA' },
  ]);
  assert.ok(result.ok);
  assert.equal(
    result.value.css,
    nested.replace('--bg:#ffffff', '--bg:#FAFAFA'),
  );
  assert.equal(
    applyColors(nested, [{ name: 'bg', from: '#000000', to: '#FF0000' }]).ok,
    false,
  );
  assert.equal(
    applyColors(nested, [{ name: 'only-dark', from: '#111111', to: '#FF0000' }])
      .ok,
    false,
  );
  // A change inside the nested rule is a change outside the colors.
  assert.equal(
    onlyColorsChanged(nested, nested.replace('--bg:#000000', '--bg:#FF0000')),
    false,
  );
});

test('the colors come from the top-level rule that is only :root', () => {
  const names = (css) =>
    readColors(css)
      .map((color) => `${color.name}=${color.value}`)
      .join(' ');
  // A dark-mode :root that comes first is not the site's colors.
  assert.equal(
    names(
      '@media (prefers-color-scheme: dark) { :root { --bg:#000000; } }\n:root { --bg:#ffffff; --a:#111111; }',
    ),
    'bg=#ffffff a=#111111',
  );
  for (const shared of [
    'html, :root { --a:#111111; }',
    'html,:root{ --a:#111111; }',
    ':root, html { --a:#111111; }',
    ':root:not(.x) { --a:#111111; }',
    '.dark :root { --a:#111111; }',
    '@layer base { :root { --a:#111111; } }',
  ]) {
    assert.equal(
      names(`${shared}\n:root { --b:#222222; }`),
      'b=#222222',
      shared,
    );
    assert.equal(names(shared), '', shared);
  }
  assert.equal(names('\uFEFF:root{--a:#111111}'), 'a=#111111');
  assert.equal(names('@charset "utf-8";\n:root { --a:#111111 }'), 'a=#111111');
  assert.equal(names('@import url(a.css); :root { --a:#111111 }'), 'a=#111111');
  assert.equal(names(':ROOT { --a:#111111 }'), '');
});

test('a stylesheet of unclosed quotes or comments is read quickly', () => {
  for (const hostile of [
    `"${'\\"'.repeat(80_000)}`,
    `'${"\\'".repeat(80_000)}`,
    '/* '.repeat(130_000),
    `:root { --a:#111111; } ${'"'.repeat(200_000)}`,
    ':root '.repeat(60_000),
    '{ :root {'.repeat(40_000),
  ]) {
    const started = performance.now();
    readColors(hostile);
    applyColors(hostile, []);
    assert.ok(
      performance.now() - started < 1500,
      `took ${Math.round(performance.now() - started)} ms`,
    );
  }
  // An unclosed comment hides everything after it, as in a browser.
  assert.deepEqual(readColors('/* open :root { --a:#111111; }'), []);
  // An unclosed string ends with its line, and hides what is on that line.
  assert.deepEqual(readColors('a { content:"open\n}\n:root { --a:#111111; }'), [
    { name: 'a', value: '#111111' },
  ]);
  // Here the brace that would close the first rule is inside the string, so
  // the rule never closes and :root is not at the top level.
  assert.deepEqual(
    readColors('a { content:"open }\n:root { --a:#111111; }'),
    [],
  );
});

test('a color change touches the value and nothing else', () => {
  const result = applyColors(CSS, [
    { name: 'navy', from: '#1a4262', to: '#0b1f33' },
    { name: 'white', from: '#FFFFFF', to: '#fafafa' },
  ]);
  assert.ok(result.ok);
  assert.deepEqual(result.value.changed, [
    { name: 'navy', from: '#1A4262', to: '#0B1F33' },
    { name: 'white', from: '#FFFFFF', to: '#FAFAFA' },
  ]);
  assert.equal(
    result.value.css,
    CSS.replace('--navy:#1A4262', '--navy:#0B1F33').replace(
      '--white:#fff',
      '--white:#FAFAFA',
    ),
  );
  assert.ok(onlyColorsChanged(CSS, result.value.css));

  // Line endings and a byte-order mark stay as they were.
  const windows = `\uFEFF${CSS.replace(/\n/g, '\r\n')}`;
  const kept = applyColors(windows, [
    { name: 'last', from: '#ABCDEF', to: '#000001' },
  ]);
  assert.ok(kept.ok);
  assert.equal(kept.value.css, windows.replace('#abcdef', '#000001'));
});

test('a color set to what it already is changes nothing', () => {
  const result = applyColors(CSS, [
    { name: 'white', from: '#fff', to: '#FFFFFF' },
  ]);
  assert.ok(result.ok);
  assert.deepEqual(result.value.changed, []);
  assert.equal(result.value.css, CSS);
});

test('a color change that is not a plain color is refused', () => {
  const refuse = (change) => {
    const result = applyColors(CSS, [change]);
    assert.equal(result.ok, false, JSON.stringify(change));
  };
  for (const to of [
    'red',
    '#12345',
    '#1234567',
    '#12345G',
    'url(https://example.com/x)',
    '#123456; } body { display:none',
    '',
  ]) {
    refuse({ name: 'navy', from: '#1A4262', to });
  }
  // Not a site color: a comment, a font, a second block, a rule.
  for (const name of [
    'ghost',
    'old',
    'font',
    'shade',
    'loud',
    'size',
    'second',
  ]) {
    refuse({ name, from: '#000000', to: '#111111' });
  }
  // Someone else changed it since the editor was opened.
  refuse({ name: 'navy', from: '#000000', to: '#111111' });
  // Listed twice.
  assert.equal(
    applyColors(CSS, [
      { name: 'navy', from: '#1A4262', to: '#111111' },
      { name: 'navy', from: '#1A4262', to: '#222222' },
    ]).ok,
    false,
  );
});

test('onlyColorsChanged sees any other difference', () => {
  assert.equal(onlyColorsChanged(CSS, `${CSS}body{display:none}`), false);
  assert.equal(
    onlyColorsChanged(CSS, CSS.replace('--size:1.5rem', '--size:9rem')),
    false,
  );
  assert.equal(
    onlyColorsChanged(CSS, CSS.replace('color:#222222', 'color:#333333')),
    false,
  );
  assert.equal(
    onlyColorsChanged(CSS, CSS.replace('--navy:#1A4262', '--navy:#000000')),
    true,
  );
});

test('the colors a browser sends are checked', () => {
  assert.deepEqual(parseColorChanges(null), { ok: true, value: [] });
  assert.deepEqual(
    parseColorChanges('[{"name":"navy","from":" #1A4262","to":"#000000 "}]'),
    { ok: true, value: [{ name: 'navy', from: '#1A4262', to: '#000000' }] },
  );
  for (const raw of [
    '{',
    '{"navy":"#000000"}',
    '[{"name":"navy"}]',
    '[{"name":"na vy","from":"#000000","to":"#000000"}]',
    '[null]',
    JSON.stringify(
      Array.from({ length: SITE_EDITOR_LIMITS.colors + 1 }, (_, i) => ({
        name: `c${i}`,
        from: '#000000',
        to: '#111111',
      })),
    ),
    42,
  ]) {
    assert.equal(parseColorChanges(raw).ok, false, String(raw).slice(0, 40));
  }
});

test('only PNG, JPEG and WebP pictures with plain names can be replaced', () => {
  assert.equal(imageKindOf('share.png'), 'png');
  assert.equal(imageKindOf('owner-portrait.JPG'), 'jpeg');
  assert.equal(imageKindOf('hero.jpeg'), 'jpeg');
  assert.equal(imageKindOf('hero.webp'), 'webp');
  for (const name of [
    'logo.svg',
    'icon.gif',
    'index.html',
    'png',
    '.png',
    '../share.png',
    'a/share.png',
    'a\\share.png',
    'share..png',
    'share.png ',
    '',
  ]) {
    assert.equal(imageKindOf(name), null, name);
  }
});

test('a new picture has to be the same type, by its bytes', () => {
  assert.equal(sniffImage(PNG), 'png');
  assert.equal(sniffImage(JPEG), 'jpeg');
  assert.equal(sniffImage(WEBP), 'webp');
  assert.equal(
    sniffImage(new TextEncoder().encode('<svg onload="x()">')),
    null,
  );

  assert.equal(imageProblem('share.png', PNG), null);
  assert.equal(imageProblem('portrait.jpg', JPEG), null);
  assert.match(imageProblem('share.png', JPEG), /has to be PNG/);
  assert.match(
    imageProblem('share.png', new TextEncoder().encode('<svg></svg>')),
    /has to be PNG/,
  );
  assert.match(imageProblem('share.png', new Uint8Array(0)), /empty/);
  const large = new Uint8Array(SITE_EDITOR_LIMITS.imageBytes + 1);
  large.set(PNG);
  assert.match(imageProblem('share.png', large), /over 2 MB/);
  assert.match(imageProblem('logo.svg', PNG), /cannot be replaced/);
});

const settings = (extra = {}) => ({
  repo: 'Example-Org/client-site',
  branch: 'main',
  colorsPath: 'public/styles.css',
  imagesPath: 'public/images',
  siteUrl: 'https://client.example.com/some/page',
  imagesWebPath: '/images/',
  publishMode: 'studio',
  autoDeploy: false,
  ...extra,
});

test('site settings are checked', () => {
  const good = parseSiteSettings(settings());
  assert.deepEqual(good, {
    ok: true,
    value: {
      repo: 'Example-Org/client-site',
      branch: 'main',
      colorsPath: 'public/styles.css',
      imagesPath: 'public/images',
      siteUrl: 'https://client.example.com',
      imagesWebPath: '/images',
      publishMode: 'studio',
      autoDeploy: false,
    },
  });
  assert.equal(
    parseSiteSettings(
      settings({ repo: 'https://github.com/Example-Org/client-site.git' }),
    ).value.repo,
    'Example-Org/client-site',
  );
  assert.equal(
    parseSiteSettings(
      settings({ repo: 'https://github.com/Example-Org/client-site.git/' }),
    ).value.repo,
    'Example-Org/client-site',
  );

  for (const extra of [
    { repo: 'client-site' },
    { repo: 'a/b/c' },
    { repo: 'Example-Org/..' },
    { repo: 'Example-Org/.' },
    { repo: 'Example-Org/.git' },
    { branch: 'portal/abc' },
    { branch: 'portal' },
    { branch: '../main' },
    { branch: '' },
    { colorsPath: 'public/styles.js' },
    { colorsPath: '.github/workflows/deploy.css' },
    { colorsPath: '/public/styles.css' },
    { colorsPath: 'public/../wrangler.css' },
    { colorsPath: 'public/images/x.css' },
    { imagesPath: 'public/../src' },
    { imagesPath: '.github' },
    { imagesPath: '' },
    { siteUrl: 'http://client.example.com' },
    { siteUrl: 'https://user:pass@client.example.com' },
    { siteUrl: 'client.example.com' },
    { imagesWebPath: 'images' },
    { imagesWebPath: '/../x' },
    { publishMode: 'anyone' },
  ]) {
    assert.equal(
      parseSiteSettings(settings(extra)).ok,
      false,
      JSON.stringify(extra),
    );
  }
});

const SHA = 'a'.repeat(40);
const change = {
  repo: 'Example-Org/client-site',
  branch: 'main',
  head_ref: 'portal/0b0b0b0b-0000-4000-8000-000000000001',
  head_sha: SHA,
};
const site = {
  repo: 'example-org/Client-Site',
  branch: 'main',
  colors_path: 'public/styles.css',
  images_path: 'public/images',
};
const pull = (extra = {}) => ({
  state: 'open',
  merged: false,
  headRef: change.head_ref,
  headSha: SHA,
  headRepo: 'Example-Org/client-site',
  baseRef: 'main',
  ...extra,
});
const modified = (...names) =>
  names.map((filename) => ({ filename, status: 'modified' }));

test('a draft is published only when it is the commit this server made', () => {
  const check = (input) =>
    pullProblem({ pull: pull(), change, site, ...input });
  assert.equal(
    check({
      files: modified('public/styles.css', 'public/images/share.png'),
    }),
    null,
  );

  const files = modified('public/styles.css');
  for (const extra of [
    { state: 'closed' },
    { merged: true },
    { headSha: 'b'.repeat(40) },
    { headRef: 'portal/other' },
    { headRef: 'main' },
    { headRepo: 'someone/fork' },
    { headRepo: null },
    { baseRef: 'production' },
  ]) {
    assert.notEqual(
      check({ pull: pull(extra), files }),
      null,
      JSON.stringify(extra),
    );
  }

  for (const list of [
    [],
    modified('src/worker.js'),
    modified('public/styles.css', 'wrangler.jsonc'),
    modified('public/app.css'),
    modified('public/images/logo.svg'),
    modified('public/images/deep/share.png'),
    modified('public/images/../../src/worker.js'),
    modified('.github/workflows/deploy.yml'),
    [{ filename: 'public/images/new.png', status: 'added' }],
    [{ filename: 'public/images/share.png', status: 'removed' }],
    [{ filename: 'public/styles.css', status: 'renamed' }],
    modified(
      'public/styles.css',
      ...Array.from(
        { length: SITE_EDITOR_LIMITS.images + 1 },
        (_, i) => `public/images/p${i}.png`,
      ),
    ),
  ]) {
    assert.notEqual(check({ files: list }), null, JSON.stringify(list));
  }

  // The studio pointed the client at another repository or branch since.
  assert.notEqual(
    check({ files, site: { ...site, repo: 'Example-Org/other' } }),
    null,
  );
  assert.notEqual(check({ files, site: { ...site, branch: 'next' } }), null);
});

test('a change is described in plain lines', () => {
  const summary = {
    colors: [{ name: 'navy-deep', from: '#002C48', to: '#001122' }],
    images: [
      { name: 'share.png', bytes: 370_791 },
      { name: 'hero.webp', bytes: 2_000_000 },
    ],
    note: 'Ask @someone about this',
  };
  assert.deepEqual(summaryLines(summary), [
    'Navy deep: #002C48 to #001122',
    'New picture: share.png (362 KB)',
    'New picture: hero.webp (1.9 MB)',
  ]);
  assert.equal(summaryCount(summary), '1 color and 2 pictures');
  assert.deepEqual(parseSummary(JSON.stringify(summary)), summary);
  assert.equal(parseSummary('not json'), null);
  assert.equal(parseSummary('{"colors":1}'), null);

  // Nothing a client typed reaches GitHub, where it would be read as
  // Markdown: no mention, no "fixes #1", no link.
  const text = pullText({
    ...summary,
    note: 'Ask @someone, fixes #1 [x](https://example.com)',
  });
  assert.equal(text.title, 'Site editor: 1 color and 2 pictures');
  assert.equal(text.commit, text.title);
  for (const typed of ['@', 'someone', 'fixes', 'example.com']) {
    assert.ok(!text.body.includes(typed), `${typed} reached GitHub`);
  }
  assert.ok(text.body.includes('- Navy deep: `#002C48` to `#001122`'));
  assert.ok(text.body.includes('- New picture: `share.png` (362 KB)'));
});

test('the dashboard shows one draft and the latest earlier changes', () => {
  const row = (id, status, at) => ({
    id,
    summary: JSON.stringify({
      colors: [{ name: 'navy', from: '#000000', to: '#111111' }],
      images: [],
      note: null,
    }),
    status,
    decided_at: status === 'open' || status === 'waiting' ? null : at,
    created_at: at,
  });
  const view = siteEditorView(
    {
      site_url: 'https://client.example.com',
      publish_mode: 'client',
      auto_deploy: 0,
    },
    [
      row('1', 'published', '2026-12-01T00:00:00.000Z'),
      row('2', 'discarded', '2026-12-02T00:00:00.000Z'),
      row('3', 'waiting', '2026-12-03T00:00:00.000Z'),
      {
        ...row('4', 'declined', '2026-12-04T00:00:00.000Z'),
        summary: 'broken',
      },
    ],
    true,
  );
  assert.equal(view.publishMode, 'client');
  assert.equal(view.autoDeploy, false);
  assert.equal(view.draft.id, '3');
  assert.equal(view.draft.status, 'waiting');
  assert.deepEqual(view.draft.lines, ['Navy: #000000 to #111111']);
  assert.deepEqual(
    view.history.map((item) => [item.id, item.status]),
    [
      ['4', 'declined'],
      ['2', 'discarded'],
      ['1', 'published'],
    ],
  );
  assert.deepEqual(view.history[0].lines, ['A change to your site.']);
});

test('git blob ids match git', async () => {
  assert.equal(
    await blobSha(new Uint8Array(0)),
    'e69de29bb2d1d6434b8b29ae775ad8c2e48c5391',
  );
  assert.equal(
    await blobSha(new TextEncoder().encode('hello\n')),
    'ce013625030ba8dba906f756967f9e9ca394464a',
  );
  const bytes = new Uint8Array(70_000).map((_, i) => i % 251);
  assert.deepEqual(fromBase64(toBase64(bytes)), bytes);
});

test('the GitHub client sends the token to GitHub only, and keeps errors short', async () => {
  const calls = [];
  const fake = async (url, init) => {
    calls.push({ url, init });
    if (url.endsWith('/pulls/7/merge')) {
      return Response.json({ merged: true, sha: SHA });
    }
    if (url.endsWith('/pulls/7')) {
      return Response.json({
        number: 7,
        state: 'closed',
        merged: true,
        merge_commit_sha: SHA,
        mergeable: null,
        head: { ref: 'portal/x', sha: SHA, repo: { full_name: 'o/r' } },
        base: { ref: 'main' },
      });
    }
    if (url.endsWith('/git/trees')) {
      return new Response('{}', {
        status: 403,
        headers: { 'x-ratelimit-remaining': '0' },
      });
    }
    if (url.endsWith('/git/commits')) {
      return new Response('{}', { status: 403 });
    }
    if (url.endsWith('/git/blobs')) {
      return new Response('secret-token-123 is not JSON', { status: 200 });
    }
    if (url.includes('/contents/public/styles.css')) {
      return Response.json({
        type: 'file',
        sha: SHA,
        encoding: 'base64',
        content: `${toBase64(new TextEncoder().encode('a{}')).slice(0, 2)}\n${toBase64(new TextEncoder().encode('a{}')).slice(2)}`,
      });
    }
    return new Response('{"message":"secret-token-123 echoed"}', {
      status: 404,
    });
  };
  const gh = gitHub('secret-token-123', fake);

  const file = await gh.readFile('o/r', 'public/styles.css', SHA);
  assert.equal(new TextDecoder().decode(file.bytes), 'a{}');
  assert.equal(
    calls[0].url,
    `https://api.github.com/repos/o/r/contents/public/styles.css?ref=${SHA}`,
  );
  assert.equal(calls[0].init.headers.Authorization, 'Bearer secret-token-123');

  assert.equal(await gh.mergePull('o/r', 7, { sha: SHA, title: 'T' }), SHA);
  assert.deepEqual(JSON.parse(calls[1].init.body), {
    merge_method: 'squash',
    sha: SHA,
    commit_title: 'T',
    commit_message: 'Made in the client dashboard site editor.',
  });
  assert.equal(calls[1].init.method, 'PUT');

  await assert.rejects(
    () => gh.branchHead('o/r', 'feature/x y'),
    (error) => {
      assert.ok(error instanceof GitHubError);
      assert.equal(error.status, 404);
      assert.ok(!String(error.message).includes('secret-token-123'));
      return true;
    },
  );
  assert.equal(
    calls[2].url,
    'https://api.github.com/repos/o/r/git/ref/heads/feature/x%20y',
  );

  // Closing says what the pull request is afterwards: merged, here.
  const closed = await gh.closePull('o/r', 7);
  assert.equal(calls[3].init.method, 'PATCH');
  assert.deepEqual(JSON.parse(calls[3].init.body), { state: 'closed' });
  assert.deepEqual(
    [closed.merged, closed.headRef, closed.headRepo, closed.mergeable],
    [true, 'portal/x', 'o/r', null],
  );

  // Out of calls is told apart from no access.
  await assert.rejects(
    () => gh.createTree('o/r', SHA, []),
    (error) => error.status === 403 && error.rateLimited === true,
  );
  await assert.rejects(
    () => gh.createCommit('o/r', 'm', SHA, SHA),
    (error) => error.status === 403 && error.rateLimited === false,
  );
  // An answer that cannot be read is not quoted in the error.
  await assert.rejects(
    () => gh.createBlob('o/r', new Uint8Array([1])),
    (error) =>
      error.name === 'GitHubError' &&
      error.status === 200 &&
      !String(error.message).includes('secret'),
  );
  assert.ok(
    calls.every((call) => call.url.startsWith('https://api.github.com/')),
  );
});
