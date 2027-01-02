import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';

const ROOT = process.cwd();

function loadLegalHelpersOnly() {
  const out = buildSync({
    entryPoints: ['src/components/LegalPages.jsx'],
    bundle: true,
    format: 'cjs',
    write: false,
    external: ['react'],
  });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', out.outputFiles[0].text)(
    mod,
    mod.exports,
    (id) => (id === 'react' ? { useEffect() {}, createElement: (...a) => a } : createRequire(import.meta.url)(id))
  );
  return mod.exports;
}

test('getLegalPageKind matches /privacy and /terms cleanly (with or without trailing slash)', () => {
  const { getLegalPageKind } = loadLegalHelpersOnly();
  assert.equal(getLegalPageKind('/privacy'), 'privacy');
  assert.equal(getLegalPageKind('/privacy/'), 'privacy');
  assert.equal(getLegalPageKind('/PRIVACY'), 'privacy');
  assert.equal(getLegalPageKind('/terms'), 'terms');
  assert.equal(getLegalPageKind('/terms/'), 'terms');
  assert.equal(getLegalPageKind('/'), null);
  assert.equal(getLegalPageKind('/api/storage/admin'), null);
});

test('Public static HTML pages, vercel.json rewrites, index.html & App login footer comply with Google OAuth Branding & Limited Use without adding Serverless Functions', () => {
  const privacyHtml = fs.readFileSync(path.join(ROOT, 'public/privacy/index.html'), 'utf8');
  const termsHtml = fs.readFileSync(path.join(ROOT, 'public/terms/index.html'), 'utf8');
  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const appJsx = fs.readFileSync(path.join(ROOT, 'src/App.jsx'), 'utf8');
  const vercelJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));

  // 1. Kiểm tra nội dung Chính sách bảo mật trung thực, có Limited Use & drive.file
  assert.match(privacyHtml, /Chính sách bảo mật – EduTest AI/);
  assert.match(privacyHtml, /https:\/\/www\.googleapis\.com\/auth\/drive\.file/);
  assert.match(privacyHtml, /Google API Services User Data Policy/);
  assert.match(privacyHtml, /Limited Use/);
  assert.match(privacyHtml, /Firebase/);
  assert.match(privacyHtml, /IndexedDB/);
  assert.match(privacyHtml, /myaccount\.google\.com\/permissions/);

  // 2. Kiểm tra nội dung Điều khoản sử dụng
  assert.match(termsHtml, /Điều khoản sử dụng – EduTest AI/);
  assert.match(termsHtml, /href="\/privacy"/);
  assert.match(termsHtml, /Kho đề chung/);

  // 3. Kiểm tra liên kết tới /privacy và /terms trên cả index.html và màn hình đăng nhập App.jsx
  assert.match(indexHtml, /href="\/privacy"/);
  assert.match(indexHtml, /href="\/terms"/);
  assert.match(appJsx, /href="\/privacy"/);
  assert.match(appJsx, /href="\/terms"/);

  // 4. Kiểm tra vercel.json rewrite /privacy và /terms trực tiếp không cần đăng nhập
  const sources = vercelJson.routes.filter(r=>r.dest===r.src.slice(1,-1)+'/index.html').map(r=>r.src.slice(1,-1));
  assert.ok(sources.includes('/privacy'));
  assert.ok(sources.includes('/terms'));

  // The two legal pages remain static. Count the exam preview and materials endpoints separately.
  function walkApi(dir, out = []) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (ent.name !== '_lib') walkApi(full, out);
      } else if (ent.name.endsWith('.js')) {
        out.push(full);
      }
    }
    return out;
  }
  const routes = walkApi(path.join(ROOT, 'api'));
  assert.ok(routes.length <= 12);
  const fnCount = routes.filter(file => file !== path.join(ROOT,'api','storage','materials.js') && file !== path.join(ROOT,'api','exam.js')).length;
  assert.equal(fnCount, 10);
});

test('React LegalPage renders /privacy and /terms cleanly without login or Firebase initialization', async () => {
  if (!process.env.STUDIO_TEST_DEPS) return;
  const { buildSync } = await import('esbuild');
  const req = createRequire(process.env.STUDIO_TEST_DEPS + '/index.js');
  const React = req('react');
  const { create, act } = req('react-test-renderer');

  const out = buildSync({
    entryPoints: ['src/components/LegalPages.jsx'],
    bundle: true,
    format: 'cjs',
    write: false,
    external: ['react'],
  });
  const mod = {};
  new Function('module', 'require', out.outputFiles[0].text)(mod, req);
  const LegalPage = mod.exports.default;

  globalThis.document = { title: '' };
  const textOf = (n) => (typeof n === 'string' ? n : (n?.children || []).map(textOf).join(''));

  let tree;
  act(() => {
    tree = create(React.createElement(LegalPage, { kind: 'privacy' }));
  });
  const pText = textOf(tree.root);
  assert.match(pText, /Chính sách bảo mật/);
  assert.match(pText, /Limited Use/);
  assert.match(pText, /drive\.file/);
  act(() => tree.unmount());

  act(() => {
    tree = create(React.createElement(LegalPage, { kind: 'terms' }));
  });
  const tText = textOf(tree.root);
  assert.match(tText, /Điều khoản sử dụng/);
  assert.match(tText, /Trách nhiệm về Tài khoản/);
  act(() => tree.unmount());
});
