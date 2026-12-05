/* Facebook Group Remover v0.1.0 | MIT | See README.md */
(() => {
    "use strict";
    if (location.origin !== "https://www.facebook.com" || !/^\/groups\/joins\/?$/.test(location.pathname))
        throw Error("Open https://www.facebook.com/groups/joins/ on desktop first.");
    if (window.fbGroupRemover)
        throw Error("Already installed. Use the existing panel or refresh the same tab.");
    const norm = s => String(s || "").replace(/\s+/g, " ").trim().toLowerCase();
    const STORAGE = "facebook-group-remover:beta1";
    const approved = new Map(), inventory = new Map(), done = new Map();
    let running = false, stopping = false, scanning = false, scanComplete = false, scannedThisPage = false, reported = null;
    function validGroup(g) { return !!g && typeof g.id === "string" && /^[a-z0-9._-]+$/i.test(g.id) && typeof g.name === "string" && g.name.trim().length > 0 && ["eligible", "managed", "pending_or_unknown"].includes(g.status); }
    function eligible(g) { return g?.status === "eligible"; }
    function restore() {
        const raw = sessionStorage.getItem(STORAGE);
        if (!raw)
            return;
        const state = JSON.parse(raw);
        if (!Array.isArray(state.inventory) || !Array.isArray(state.selected) || !Array.isArray(state.journal) || !state.inventory.every(validGroup))
            throw Error("Invalid saved session. Review or clear it manually.");
        for (const g of state.inventory) {
            const id = norm(g.id);
            if (inventory.has(id))
                throw Error("Duplicate group in saved session.");
            inventory.set(id, g);
        }
        for (const id of state.selected) {
            const g = inventory.get(id);
            if (!eligible(g))
                throw Error("Invalid saved selection.");
        }
        // A new page session requires a fresh scan and selection.
        for (const r of state.journal) {
            if (!r || typeof r.id !== "string" || typeof r.name !== "string" || typeof r.result !== "string")
                throw Error("Invalid saved journal.");
            done.set(norm(r.id), r);
        }
        reported = Number.isInteger(state.reported) ? state.reported : null;
        scanComplete = state.complete === true;
    }
    function persist() { sessionStorage.setItem(STORAGE, JSON.stringify({ inventory: [...inventory.values()], selected: [], journal: [...done.values()], reported, complete: scanComplete })); }
    restore();
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const visible = e => !!e && e.isConnected && e.getClientRects().length > 0 &&
        getComputedStyle(e).visibility !== "hidden" && !e.closest('[aria-hidden="true"]');
    const label = e => norm(e.innerText || e.textContent);
    const all = (root, sel) => [...root.querySelectorAll(sel)].filter(visible);
    const matches = (root, sel, t) => all(root, sel).filter(e => label(e) === norm(t));
    const main = () => document.querySelector('[role="main"]');
    const dialogs = () => all(document, '[role="dialog"]');
    const menus = () => all(document, '[role="menu"]');
    const opts = () => all(document, '[role="menu"][aria-label="Additional group options"]');
    function idOf(a) {
        try {
            const u = new URL(a.href, location.href);
            return u.origin === location.origin ? norm(u.pathname.match(/^\/groups\/([^/]+)\/?$/)?.[1]) : "";
        }
        catch {
            return "";
        }
    }
    function count() {
        const m = main();
        if (!m)
            return null;
        const h = all(m, 'h1,h2,h3,[role="heading"]').map(e => label(e)).find(t => /^all groups you['’]ve joined\s*\(/.test(t));
        const n = h?.match(/\(([\d,]+)\)/)?.[1];
        return n ? Number(n.replace(/,/g, "")) : null;
    }
    // Protect all currently visible managed groups, and refuse a collapsed list.
    function managed() {
        const hs = all(document, '[role="heading"],h1,h2,h3');
        const a = hs.find(e => label(e) === "groups you manage");
        const b = hs.find(e => label(e) === "groups you've joined");
        if (!b)
            throw Error("Cannot identify the groups sidebar. Use the full desktop layout.");
        if (!a)
            return new Set();
        let root = a.parentElement;
        while (root && !root.contains(b))
            root = root.parentElement;
        if (!root)
            throw Error("Cannot delimit managed groups.");
        const between = e => !!(a.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING) &&
            !!(e.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
        if (all(root, 'button,[role="button"],a').some(e => between(e) && label(e) === "see more"))
            throw Error("Expand 'See more' under Groups you manage, then retry.");
        const ids = new Set(all(root, 'a[href]').filter(between).map(idOf).filter(Boolean));
        if (!ids.size)
            throw Error("Managed groups are present but could not be identified.");
        return ids;
    }
    function rows() {
        const m = main();
        if (!m)
            throw Error("Group list missing.");
        return all(m, '[role="list"] [role="listitem"]');
    }
    function candidates() {
        const admin = managed(), out = [];
        for (const row of rows()) {
            const links = all(row, 'a[href]');
            const view = links.filter(a => label(a) === "view group" && idOf(a));
            if (view.length !== 1)
                continue;
            const id = idOf(view[0]), g = approved.get(id);
            if (!g || admin.has(id) || done.has(id))
                continue;
            if (!links.some(a => idOf(a) === id && label(a) === norm(g.name)))
                continue;
            const more = all(row, '[role="button"][aria-label="More"],button[aria-label="More"]');
            if (more.length === 1)
                out.push({ id, g, row, more: more[0] });
        }
        return out;
    }
    function check() { if (stopping)
        throw Error("Stopped by user."); if (!/^\/groups\/joins\/?$/.test(location.pathname))
        throw Error("Page changed."); }
    function checkRestriction() {
        const notices = all(document, '[role="dialog"],[role="alert"],[role="alertdialog"]');
        if (notices.some(e => /temporarily blocked|temporarily restricted|you(?:'|’)re temporarily blocked|you can(?:not|'t|’t) use this feature right now|we limit how often|you(?:'|’)re going too fast|action blocked|try again later|confirm (?:that )?you(?:'|’)re human|security check/i.test(label(e))))
            throw Error("Facebook restriction or error notice detected. Stop and inspect.");
    }
    async function foreground() {
        while (document.hidden) {
            check();
            await sleep(500);
        }
        check();
        checkRestriction();
    }
    class UiTimeout extends Error {
    }
    async function wait(fn, ms = 12000) {
        let elapsed = 0, previous = performance.now(), wasHidden = document.hidden;
        while (elapsed < ms) {
            check();
            const now = performance.now(), hidden = document.hidden;
            if (!hidden && !wasHidden)
                elapsed += Math.min(1000, now - previous);
            previous = now;
            wasHidden = hidden;
            if (!hidden) {
                checkRestriction();
                const x = fn();
                if (x)
                    return x;
            }
            await sleep(200);
        }
        throw new UiTimeout("Expected UI or verification not found.");
    }
    function same(t) {
        if (!approved.has(t.id) || managed().has(t.id))
            throw Error("Protected group.");
        if (!t.row.isConnected || !t.row.contains(t.more) || !visible(t.more) || !all(t.row, 'a[href]').some(a => idOf(a) === t.id && label(a) === norm(t.g.name)) || !all(t.row, 'a[href]').some(a => idOf(a) === t.id && label(a) === "view group"))
            throw Error("Target card changed.");
    }
    function record(t, result, error, extra = {}) { done.set(t.id, { id: t.g.id, name: t.g.name, result, ...(error ? { error } : {}), ...extra }); persist(); updateCounts(); status(result + ": " + t.g.name); }
    function correctDialog(d, g) {
        const text = label(d), name = norm(g.name);
        if (!name)
            return false;
        const questions = ["do you want to leave ", "are you sure you want to leave "];
        const headings = ["leave group? ", "are you sure? ", ""];
        const suffixes = [
            "", " cancel leave group",
            " you can also turn off notifications for new posts or report this group.",
            " you can also turn off notifications for new posts or report this group. cancel leave group",
            " prevent people from inviting you to join this group again cancel leave group"
        ];
        const endings = /[!?.]$/.test(name) ? ["?", ""] : ["?"];
        return headings.some(heading => questions.some(prefix => endings.some(end => suffixes.some(suffix => text === heading + prefix + name + end + suffix))));
    }
    function isOptionalReport(d) {
        const text = label(d);
        return text.startsWith("left group") && text.includes("do you want to report this group?");
    }
    function hasRow(id) { return rows().some(r => all(r, 'a[href]').some(a => idOf(a) === id)); }
    function changedMembershipAction(t) {
        const matching = rows().filter(r => all(r, 'a[href]').some(a => idOf(a) === t.id && label(a) === norm(t.g.name)));
        if (matching.length !== 1)
            return null;
        const actions = all(matching[0], 'a,button,[role="button"]').map(e => norm(e.getAttribute("aria-label") || e.innerText || e.textContent));
        if (actions.includes("view group"))
            return null;
        return ["answer questions", "update responses", "join group"].find(a => actions.includes(a)) || null;
    }
    async function process(t) {
        await foreground();
        same(t);
        if (menus().length || dialogs().length)
            throw Error("Close existing menu or dialog.");
        const before = count();
        if (before === null)
            throw Error("Group count unavailable.");
        t.more.scrollIntoView({ block: "center" });
        await sleep(250);
        await foreground();
        same(t);
        if (menus().length || dialogs().length)
            throw Error("Unexpected overlay before menu.");
        t.more.click();
        const menu = await wait(() => opts().length === 1 && menus().length === 1 ? opts()[0] : null);
        const leave = matches(menu, '[role="menuitem"]', 'Leave group');
        if (!leave.length) {
            if (!matches(menu, '[role="menuitem"]', 'Your content').length ||
                !matches(menu, '[role="menuitem"]', 'Report group').length)
                throw Error("Unrecognized group menu.");
            const h = all(main(), 'h1,h2,h3,[role="heading"]').find(e => /^all groups you['’]ve joined/.test(label(e)));
            if (!h)
                throw Error("Close menu manually.");
            h.click();
            await wait(() => menus().length === 0);
            record(t, "no_leave_option");
            return;
        }
        if (leave.length !== 1)
            throw Error("Ambiguous leave action.");
        await foreground();
        same(t);
        if (opts().length !== 1 || opts()[0] !== menu || !visible(leave[0]))
            throw Error("Menu changed.");
        leave[0].click();
        const dialog = await wait(() => {
            const ds = dialogs();
            if (ds.length !== 1)
                return null;
            const d = ds[0];
            if (!correctDialog(d, t.g))
                return null;
            const bs = all(d, 'button,[role="button"]').filter(e => label(e) === "leave group" || norm(e.getAttribute("aria-label")) === "leave group");
            return bs.length === 1 ? { d, b: bs[0] } : null;
        });
        await foreground();
        if (!approved.has(t.id) || managed().has(t.id) || dialogs().length !== 1 ||
            dialogs()[0] !== dialog.d || !correctDialog(dialog.d, t.g) || !visible(dialog.b) || dialog.b.disabled || dialog.b.getAttribute("aria-disabled") === "true")
            throw Error("Confirmation guard failed.");
        record(t, "confirmation_clicked_unverified", null, { beforeCount: before });
        dialog.b.click();
        // Close the post-departure prompt without submitting a report.
        let reportDismissAttempted = false, reportSeen = false, settleStart = null;
        const ack = await wait(() => {
            const ds = dialogs();
            if (ds.length === 1 && isOptionalReport(ds[0]) && !reportDismissAttempted) {
                reportSeen = true;
                reportDismissAttempted = true;
                const d = ds[0];
                const close = all(d, 'button,[role="button"]').filter(e => ["close", "dismiss"].includes(norm(e.getAttribute("aria-label"))) ||
                    ["close", "dismiss"].includes(label(e)));
                if (close.length === 1) {
                    close[0].click();
                    status("Dismissed optional report prompt: " + t.g.name);
                }
                else if (close.length === 0) {
                    const target = d.contains(document.activeElement) ? document.activeElement : d;
                    target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, which: 27, bubbles: true, cancelable: true }));
                    status("Optional reporting prompt: press Esc manually if still visible.");
                }
                else
                    status("Optional reporting prompt: close manually; do not report.");
            }
            if (dialogs().length || menus().length) {
                settleStart = null;
                return null;
            }
            const current = count(), action = changedMembershipAction(t);
            if (current === null) {
                settleStart = null;
                return null;
            }
            // A group-specific UI acknowledgement can explain an unchanged or delayed count.
            // A generic counter decrease alone is only accepted when it is exactly one.
            const signal = reportSeen ? "left_group_prompt_pending_audit" : action ? "membership_ui_changed_pending_audit" : current === before - 1 ? "count_decreased_pending_audit" : null;
            if (!signal) {
                settleStart = null;
                return null;
            }
            const key = signal + ":" + current + ":" + action;
            if (settleStart?.key !== key) {
                settleStart = { key, at: performance.now() };
                return null;
            }
            // Allow delayed counter updates to settle before the next request.
            if (performance.now() - settleStart.at < (current === before - 1 ? 1800 : 10000))
                return null;
            return { signal, action, current, reportSeen };
        }, 90000);
        await foreground();
        if (dialogs().length || menus().length || count() === null)
            throw Error("Unexpected state after confirmation.");
        record(t, ack.signal, null, { beforeCount: before, afterCount: count(), cardStillVisible: hasRow(t.id), membershipAction: ack.action, reportSeen: ack.reportSeen });
    }
    function scroller() {
        let e = rows()[0]?.parentElement || main();
        while (e && e !== document.body) {
            if (/auto|scroll|overlay/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 10)
                return e;
            e = e.parentElement;
        }
        return document.scrollingElement;
    }
    async function next() {
        let found = candidates()[0];
        if (found)
            return found;
        const deadline = performance.now() + 25000;
        let lastBottom = null, stalls = 0;
        while (performance.now() < deadline) {
            await foreground();
            const el = scroller();
            if (!el)
                break;
            const max = el.scrollHeight - el.clientHeight;
            if (el.scrollTop < max - 4) {
                el.scrollTop += Math.max(150, el.clientHeight * .75);
                await sleep(600);
                stalls = 0;
            }
            else {
                rows().at(-1)?.scrollIntoView({ block: "end" });
                await sleep(1800);
                const key = el.scrollHeight + ":" + rows().length;
                stalls = key === lastBottom ? stalls + 1 : 0;
                lastBottom = key;
                if (stalls >= 3)
                    break;
            }
            found = candidates()[0];
            if (found)
                return found;
        }
        return null;
    }
    const MAX_CONSECUTIVE_UNCERTAIN = 3;
    const INTER_GROUP_DELAY = 4000;
    function mayDefer(error, prior, overlays, currentCount) {
        return error instanceof UiTimeout && prior?.result === "confirmation_clicked_unverified" &&
            prior.beforeCount != null && !overlays && currentCount !== null;
    }
    async function run(n = 5) {
        if (running)
            return;
        if (!Number.isInteger(n) || n < 1 || n > approved.size)
            throw Error("Invalid batch size.");
        if (menus().length || dialogs().length) {
            status("Close existing menu/dialog first.");
            return;
        }
        running = true;
        stopping = false;
        render();
        let uncertainStreak = 0, deferredThisRun = 0, completed = 0, endReason = "Batch finished";
        try {
            await foreground();
            managed();
            scroller().scrollTop = 0;
            await sleep(600);
            for (let i = 0; i < n && !stopping; i++) {
                await foreground();
                const t = await next();
                if (!t) {
                    endReason = "No more eligible cards found; scan again to audit remaining entries";
                    break;
                }
                status("Checking " + t.g.name + " | " + remaining() + " selected targets unattempted");
                try {
                    await process(t);
                    completed++;
                    uncertainStreak = 0;
                }
                catch (e) {
                    const prior = done.get(t.id);
                    const submitted = prior?.result === "confirmation_clicked_unverified";
                    // Do not recover from a stop request, restriction, or unknown overlay.
                    if (mayDefer(e, prior, menus().length + dialogs().length, count()) && !stopping) {
                        // Recheck the page and restriction notices after the timeout.
                        await foreground();
                        await sleep(2500);
                        await foreground();
                        if (!menus().length && !dialogs().length && count() !== null) {
                            record(t, "deferred_confirmation_pending_audit", e.message, { beforeCount: prior.beforeCount, observedCount: count() });
                            deferredThisRun++;
                            uncertainStreak++;
                            if (uncertainStreak >= MAX_CONSECUTIVE_UNCERTAIN) {
                                endReason = "Stopped: repeated uncertain outcomes; audit before continuing";
                                break;
                            }
                            status("Deferred for audit; no retry: " + t.g.name);
                        }
                        else {
                            record(t, prior.result, e.message, { beforeCount: prior.beforeCount });
                            endReason = "Stopped: unexpected overlay or missing count — " + t.g.name;
                            break;
                        }
                    }
                    else {
                        record(t, submitted ? prior.result : "needs_review", e.message, prior?.beforeCount != null ? { beforeCount: prior.beforeCount } : {});
                        endReason = "Stopped: " + e.message + " — " + t.g.name;
                        break;
                    }
                }
                await sleep(INTER_GROUP_DELAY);
            }
            if (stopping)
                endReason = "Stopped by user";
        }
        catch (e) {
            endReason = "Stopped: " + e.message;
        }
        finally {
            running = false;
            render();
            status(endReason + " | " + completed + " acknowledged/handled, " + deferredThisRun + " deferred this run; " + remaining() + " selected targets unattempted. Audit pending.");
            console.table([...done.values()]);
        }
    }
    const panel = document.createElement("section");
    panel.setAttribute("aria-label", "Facebook Group Remover");
    panel.style.cssText = "position:fixed;top:80px;right:16px;z-index:2147483647;width:min(420px,90vw);max-height:80vh;overflow:auto;background:#202124;color:#f1f3f4;padding:16px;border:1px solid #80868b;border-radius:12px;font:14px/1.5 system-ui;box-shadow:0 6px 24px #0005";
    panel.innerHTML = `<h2 style="font:600 19px system-ui;margin:0 0 8px">Facebook Group Remover</h2>
  <div data-status role="status" style="margin-bottom:8px;white-space:pre-wrap"></div>
  <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px">
    <button data-scan>Scan / audit</button><button data-run>Run selected</button><button data-stop>Stop</button><button data-export>Export report</button>
  </div><div data-count></div>
  <div style="display:flex;gap:6px;margin:8px 0"><button data-all>Select all eligible</button><button data-none>Clear selection</button></div>
  <input data-search placeholder="Search group names" aria-label="Search group names" style="width:100%;box-sizing:border-box;padding:6px;background:#303134;color:white;border:1px solid #888">
  <div data-list style="max-height:35vh;overflow:auto;margin-top:8px"></div>
  <small>Checked = leave. Unchecked = keep. Managed and unknown/pending entries are excluded. Results require a fresh audit.</small>`;
    document.body.append(panel);
    const q = s => panel.querySelector(s);
    const start = q('[data-run]'), scanButton = q('[data-scan]'), stopButton = q('[data-stop]'), selectAll = q('[data-all]'), clear = q('[data-none]'), search = q('[data-search]'), list = q('[data-list]');
    for (const b of panel.querySelectorAll('button'))
        b.style.cssText = "background:#3c4043;color:#fff;border:1px solid #80868b;border-radius:5px;padding:5px 8px;cursor:pointer;font:inherit";
    const status = t => { q('[data-status]').textContent = t; console.log('[Group Remover]', t); };
    const remaining = () => [...approved.keys()].filter(id => !done.has(id)).length;
    function updateCounts() {
        q('[data-count]').textContent = `${inventory.size} scanned${reported === null ? '' : ` / ${reported} reported`}${scanComplete ? ' (count matched)' : ' (not a complete scan)'} · ${approved.size} selected · ${remaining()} unattempted · ${done.size} journal entries`;
    }
    function render() {
        const busy = running || scanning;
        start.disabled = busy || !scannedThisPage || !remaining();
        scanButton.disabled = busy;
        stopButton.disabled = !busy;
        selectAll.disabled = busy || !scannedThisPage || !inventory.size;
        clear.disabled = busy;
        search.disabled = busy;
        updateCounts();
        const position = list.scrollTop;
        list.replaceChildren();
        const filter = norm(search.value);
        for (const [id, g] of inventory) {
            if (filter && !norm(g.name).includes(filter))
                continue;
            const row = document.createElement('label');
            row.style.cssText = "display:flex;gap:8px;padding:6px 0;border-bottom:1px solid #4b4d50;align-items:flex-start";
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = approved.has(id);
            cb.disabled = busy || !scannedThisPage || !eligible(g) || done.has(id);
            cb.addEventListener('change', () => { if (running || scanning || !scannedThisPage || !eligible(g) || done.has(id))
                return; if (cb.checked)
                approved.set(id, g);
            else
                approved.delete(id); persist(); render(); });
            const span = document.createElement('span');
            span.textContent = g.name + (done.has(id) ? ' — recorded; audit required' : g.status === 'managed' ? ' — managed' : !eligible(g) ? ' — pending/unknown' : '');
            row.append(cb, span);
            list.append(row);
        }
        list.scrollTop = position;
    }
    function scanRow(row, admin) {
        const links = all(row, 'a[href]').filter(a => idOf(a));
        const ids = [...new Set(links.map(idOf))];
        if (ids.length !== 1)
            return null;
        const id = ids[0];
        const names = links.map(a => (a.innerText || a.textContent || '').trim()).filter(t => t && !/^(view group|answer questions|update responses|join group)$/i.test(t));
        if (!names.length || new Set(names.map(norm)).size !== 1)
            return null;
        const name = names[0];
        const views = links.filter(a => label(a) === 'view group');
        const actionLabels = all(row, 'a,button,[role="button"]').map(e => norm(e.getAttribute('aria-label') || e.innerText || e.textContent));
        const more = all(row, '[role="button"][aria-label="More"],button[aria-label="More"]');
        const status = admin.has(id) ? 'managed' : views.length === 1 && more.length === 1 && !actionLabels.some(x => ['answer questions', 'update responses', 'join group'].includes(x)) ? 'eligible' : 'pending_or_unknown';
        return { id, name, status };
    }
    async function scan() {
        if (running || scanning)
            return;
        if (menus().length || dialogs().length) {
            status('Close existing menus or dialogs first.');
            return;
        }
        scanning = true;
        stopping = false;
        scannedThisPage = false;
        approved.clear();
        inventory.clear();
        scanComplete = false;
        reported = null;
        persist();
        render();
        const found = new Map();
        let error = null, expected = null;
        try {
            await foreground();
            expected = count();
            if (expected === null)
                throw Error('Group count unavailable.');
            managed();
            const first = scroller();
            first.scrollTop = 0;
            await sleep(600);
            let stalled = 0, lastSize = -1;
            for (let step = 0; step < 1000 && !stopping; step++) {
                await foreground();
                const admin = managed();
                for (const row of rows()) {
                    const g = scanRow(row, admin);
                    if (g)
                        found.set(g.id, g);
                }
                status(`Scanning: ${found.size} / ${expected} entries`);
                if (found.size >= expected)
                    break;
                const el = scroller();
                const max = el.scrollHeight - el.clientHeight;
                if (el.scrollTop < max - 5) {
                    el.scrollTop += Math.max(150, el.clientHeight * .75);
                    await sleep(500);
                    stalled = 0;
                }
                else {
                    rows().at(-1)?.scrollIntoView({ block: 'end' });
                    el.scrollTop = el.scrollHeight;
                    await sleep(2000);
                    stalled = found.size === lastSize ? stalled + 1 : 0;
                    lastSize = found.size;
                    if (stalled >= 8)
                        break;
                }
            }
        }
        catch (e) {
            error = e.message;
        }
        finally {
            // A new scan is read-only and never retains prior removal selections.
            // Keep the journal to avoid automatically resubmitting prior requests.
            for (const [id, g] of found)
                inventory.set(id, g);
            reported = expected;
            scanComplete = !error && !stopping && expected !== null && count() === expected && found.size === expected;
            persist();
            scannedThisPage = !error && !stopping && scanComplete;
            scanning = false;
            render();
            status(error ? `Scan stopped: ${error}. Scan again before selecting groups.` : scanComplete ? 'Scan complete. Check the groups you want to leave.' : 'Scan incomplete or stopped. Scan again before selecting groups.');
        }
    }
    function runSelected() {
        if (running || scanning || !scannedThisPage || !remaining())
            return;
        try {
            checkRestriction();
            managed();
        }
        catch (e) {
            status(e.message);
            return;
        }
        if (!window.confirm(`Leave up to ${remaining()} selected groups on your current Facebook account? This may require reapplying to rejoin. All unchecked and managed groups are excluded. Continue?`))
            return;
        return run(remaining());
    }
    function report() { return { version: '0.1.0', reportedCount: count(), scanReportedCount: reported, scanComplete, inventory: [...inventory.values()].map(g => ({ ...g, selected: approved.has(norm(g.id)) })), journal: [...done.values()] }; }
    function exportReport() { const blob = new Blob([JSON.stringify(report(), null, 2)], { type: 'application/json' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'facebook-group-remover-report.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000); }
    scanButton.onclick = () => scan();
    start.onclick = () => runSelected();
    stopButton.onclick = () => { stopping = true; status('Stop requested. An already-submitted action cannot be undone.'); };
    selectAll.onclick = () => { if (running || scanning || !scannedThisPage)
        return; for (const [id, g] of inventory)
        if (eligible(g) && !done.has(id))
            approved.set(id, g); persist(); render(); };
    clear.onclick = () => { if (running || scanning)
        return; approved.clear(); persist(); render(); };
    search.oninput = render;
    q('[data-export]').onclick = exportReport;
    window.fbGroupRemover = { scan, runSelected, stop: () => { stopping = true; }, report, log: () => [...done.values()], preview: () => { console.table([...inventory.values()].map(g => ({ ...g, selected: approved.has(norm(g.id)) }))); return report(); } };
    render();
    status(inventory.size ? 'Saved journal restored. Scan again before selecting groups.' : 'Ready. Click Scan / audit. No memberships will change until you select and confirm.');
})();
