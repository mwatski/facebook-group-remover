// Unit tests against functions from the actual public source. No network or browser login.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../facebook-group-remover.js'), 'utf8');
function hooks(saved = null) {
    // Stop before mounting the panel, exposing only internal helpers to this test.
    const instrumented = source.replace('    const panel = document.createElement("section");', '  globalThis.hooks={correctDialog,isOptionalReport,mayDefer,UiTimeout,scanRow,validGroup,eligible,approved,done};return;\n    const panel = document.createElement("section");');
    assert.notEqual(instrumented, source);
    const context = { location: { origin: 'https://www.facebook.com', pathname: '/groups/joins/', href: 'https://www.facebook.com/groups/joins/' }, window: {}, sessionStorage: { getItem: () => saved === null ? null : JSON.stringify(saved) }, URL, getComputedStyle: () => ({ visibility: 'visible' }) };
    vm.runInNewContext(instrumented, context);
    return context.hooks;
}
const el = (text, extra = {}) => ({ innerText: text, textContent: text, isConnected: true, getClientRects: () => [{}], closest: () => null, getAttribute: () => null, ...extra });
function row(id, name, action) {
    const link = '/groups/' + id + '/';
    const links = [el(name, { href: link }), el(action, { href: link, getAttribute: k => k === 'aria-label' ? action : null })];
    const button = el('...', { getAttribute: k => k === 'aria-label' ? 'More' : null });
    return { querySelectorAll: sel => sel === 'a[href]' ? links : sel === 'a,button,[role="button"]' ? [...links, button] : sel.includes('aria-label="More"') ? [button] : [] };
}
test('no default selection or historical journal', () => { const h = hooks(); assert.equal(h.approved.size, 0); assert.equal(h.done.size, 0); });
test('both known confirmation variants and punctuated titles', () => { const h = hooks(); assert.equal(h.correctDialog(el('Leave group?\nDo you want to leave Mock group? You can also turn off notifications for new posts or report this group.\nCancel\nLeave group'), { name: 'Mock group' }), true); assert.equal(h.correctDialog(el('Are you sure?\nAre you sure you want to leave Mock group!\nPrevent people from inviting you to join this group again\nCancel\nLeave group'), { name: 'Mock group!' }), true); });
test('reject mismatched group name and unknown dialog', () => { const h = hooks(); assert.equal(h.correctDialog(el('Do you want to leave Mock other group? You can also turn off notifications'), { name: 'Mock group' }), false); assert.equal(h.correctDialog(el('Report this group?'), { name: 'Mock group' }), false); });
test('only known optional reporting dialog is recognized', () => { const h = hooks(); assert.equal(h.isOptionalReport(el('Left group\nDo you want to report this group?')), true); assert.equal(h.isOptionalReport(el('Report group\nDo you want to report this group?')), false); });
test('scan identifies ordinary, managed and pending group cards', () => { const h = hooks(); assert.equal(h.scanRow(row('mock-leave', 'Mock leave', 'View group'), new Set()).status, 'eligible'); assert.equal(h.scanRow(row('mock-admin', 'Mock managed', 'View group'), new Set(['mock-admin'])).status, 'managed'); assert.equal(h.scanRow(row('mock-pending', 'Mock pending', 'Answer questions'), new Set()).status, 'pending_or_unknown'); });
test('reject noneligible saved selection', () => { assert.throws(() => hooks({ inventory: [{ id: 'mock-admin', name: 'Mock managed', status: 'managed' }], selected: ['mock-admin'], journal: [] }), /Invalid saved selection/); });
test('restore journal but never restore removal approval', () => { const h = hooks({ inventory: [{ id: 'mock-leave', name: 'Mock leave', status: 'eligible' }, { id: 'mock-keep', name: 'Mock keep', status: 'eligible' }], selected: ['mock-leave'], journal: [{ id: 'mock-leave', name: 'Mock leave', result: 'confirmation_clicked_unverified' }] }); assert.equal(h.approved.size, 0); assert.equal(h.approved.has('mock-keep'), false); assert.equal(h.done.has('mock-leave'), true); });
test('defer only submitted confirmation timeout with clear interface', () => { const h = hooks(); const err = new h.UiTimeout('timeout'); const prior = { result: 'confirmation_clicked_unverified', beforeCount: 5 }; assert.equal(h.mayDefer(err, prior, 0, 4), true); assert.equal(h.mayDefer(err, prior, 1, 4), false); assert.equal(h.mayDefer(err, prior, 0, null), false); assert.equal(h.mayDefer(err, { result: 'needs_review' }, 0, 4), false); assert.equal(h.mayDefer(new Error('restriction'), prior, 0, 4), false); });

test('reject a longer or otherwise different group name', () => {
    const h = hooks();
    const text = 'Are you sure? Are you sure you want to leave Mock group? Other title? Cancel Leave group';
    assert.equal(h.correctDialog(el(text), { name: 'Mock group' }), false);
});
test('accept both confirmation wordings with known complete text', () => {
    const h = hooks();
    assert.equal(h.correctDialog(el('Are you sure? Are you sure you want to leave Mock group? Prevent people from inviting you to join this group again Cancel Leave group'), { name: 'Mock group' }), true);
    assert.equal(h.correctDialog(el('Leave group? Do you want to leave Mock group! You can also turn off notifications for new posts or report this group. Cancel Leave group'), { name: 'Mock group!' }), true);
});
