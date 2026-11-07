import { type Locator, type Page } from 'playwright';
import { type ActionContext, type PageActionHandler, type PageRecordConfig } from '../core/types';
import { runStandardAction, sendPrompt, waitForAgentResponseCompletion } from '../core/actions';
import { getGlobalCursorPos, humanGlide, idleNudge, sleep } from '../core/overlays/cursor';
import { closeNotepad, openNotepad, typeInNotepad } from '../core/overlays/notepad';
import { clickTaskbarApp, ensureOverlays, waitForHydration } from '../core/overlays/taskbar';
import { glideTo } from './glide-click';
import { checkpoint, mark, probeText } from '../core/timeline';

/** Notepad typing speed, same as LangGraph-react (fast, like a quick jotted note). */
export const TYPING = { charDelayMs: 34, jitter: 0.65, thinkChance: 0.05 };

/** Plain-words explanation typed into Notepad at the end of each finding clip (REPOS.md Rule 6). */
export const FINDING_NOTES: Record<string, string> = {
  quickstart: [
    'FINDING - Vue + LangGraph quickstart (FINDINGS.md #1, #2)',
    '',
    '1. The live page shows the LangGraph landing page with Next.js code',
    '   ("in the React frontend"), not Vue steps. Its demo iframe is a 404.',
    '2. The Vue steps (only in the .md export) register OpenAI BuiltInAgent.',
    '   This chat never touches a LangGraph graph.',
    '',
    'Harness check: server.langgraph.ts (LangGraphAgent -> sample_agent) works.',
  ].join('\n'),
  'frontend-tools': [
    'FINDING - Frontend Tools (FINDINGS.md #3, #4)',
    '',
    'App.vue uses runtime-url="/api/copilotkit", but the quickstart runtime',
    'is a separate server. Vite answers 404: "Runtime info request failed".',
    'The chat sends nothing and the filter stays "all".',
    '',
    'With an absolute URL it works on BuiltInAgent, but a LangGraph graph',
    'must bind copilotkit actions - the page shows no agent code at all.',
  ].join('\n'),
  'agentic-chat-ui': [
    'FINDING - Chat Components (FINDINGS.md #5)',
    '',
    'The Vue page publishes React/Next code: page.tsx with <CopilotKit>,',
    'which @copilotkit/vue does not export, and agent="agentic_chat",',
    'which no step registers.',
    'suggestions.ts calls useConfigureSuggestions without an import:',
    'ReferenceError, the page renders blank.',
    'The "live agentic-chat cell" iframe is a 404.',
  ].join('\n'),
  subagents: [
    'FINDING - Sub-Agents (FINDINGS.md #7, #8)',
    '',
    'The agent file stops at "const tools = createSubAgentTools();".',
    'No supervisor node, no compile(), no exported graph to register.',
    '"Rendering a live delegation log" has no code: no Vue frontend at all.',
    'Sub-agents use temperature: 0 with gpt-5-mini (OpenAI rejects it).',
    'The callout says merge by id; the code appends blindly.',
    '',
    'Nothing on this page can be run, so the route is a placeholder.',
  ].join('\n'),
  webmcp: [
    'FINDING - WebMCP (FINDINGS.md #6, #13)',
    '',
    'The handler calls searchOrders(status), which is never defined.',
    'The agent calls the tool, the handler throws, and the chat just stops:',
    'no reply, no error, nothing in the console.',
    'OrderSearch.vue also has no <template> (Vue warning).',
    '',
    'document.modelContext is unavailable here, so WebMCP itself was not testable.',
  ].join('\n'),
};

export interface DocEvidence {
  /** Text inside the element to point at (matched against pre/code/p/li/h2/h3). */
  text: string;
  caption: string;
}

/** Captions are log-only (no on-page overlay). Texts checked against the RENDERED pages (doc-snapshot/rendered/*.txt), not the .md. */
export const FINDING_EVIDENCE: Record<string, DocEvidence[]> = {
  quickstart: [
    { text: 'LangGraph and CopilotKit running together, in the React frontend.', caption: 'The "Vue quickstart" URL shows the LangGraph landing page - React, not Vue' },
    { text: 'export const POST = handler;', caption: 'The only code is a Next.js route. The Vue steps (BuiltInAgent) exist only in the .md' },
  ],
  'frontend-tools': [
    { text: '<CopilotKitProvider runtime-url="/api/copilotkit">', caption: 'Relative URL: Vite has no /api/copilotkit, the quickstart runtime is a separate server (404)' },
    { text: 'Your agent discovers the name, description, and parameter schema', caption: 'No LangGraph agent code: the quickstart graph never binds frontend tools' },
  ],
  'agentic-chat-ui': [
    { text: '<CopilotKit runtimeUrl="/api/copilotkit" agent="agentic_chat">', caption: 'React/Next page.tsx on the Vue page: <CopilotKit> and agentic_chat do not exist in Vue' },
    { text: 'useConfigureSuggestions({', caption: 'Never imported: ReferenceError, blank page' },
  ],
  subagents: [
    { text: 'const tools = createSubAgentTools();', caption: 'The agent file ends here: no graph is built or exported' },
    { text: 'On the frontend, the delegation log is a reactive render of the', caption: 'No frontend code follows - nothing for Vue' },
    { text: 'Give every delegation a stable', caption: 'Says merge by id, but the published reducer appends blindly' },
  ],
  webmcp: [
    { text: 'useFrontendTool({', caption: 'searchOrders(status) is never defined: the tool call fails silently' },
  ],
};

async function findEvidence(page: Page, text: string) {
  for (const sel of ['pre', 'code', 'p', 'li', 'h2', 'h3']) {
    const loc = page.locator(sel, { hasText: text }).last();
    if ((await loc.count()) > 0 && (await loc.isVisible().catch(() => false))) return loc;
  }
  const any = page.getByText(text, { exact: false }).first();
  if ((await any.count()) > 0 && (await any.isVisible().catch(() => false))) return any;
  return null;
}

/** Go back to the doc page and point at each defect, one by one. */
export async function showDocEvidence(page: Page, config: PageRecordConfig): Promise<void> {
  const items = FINDING_EVIDENCE[config.id];
  if (!items?.length) return;
  console.log(`   🔎 Showing the finding on the doc page (${items.length} spot(s))...`);
  await clickTaskbarApp(page, 'chrome').catch(() => {});
  // The demo's verdict is settled before this point. docs.copilotkit.ai can throw its own React
  // hydration error (#418), and the take's error collectors would blame the app for it, so they
  // are detached before the doc revisit (Antigravity FINDINGS.md #48).
  page.removeAllListeners('pageerror');
  page.removeAllListeners('console');
  await page.goto(config.docUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await ensureOverlays(page, 'chrome');
  await waitForHydration(page, 8000).catch(() => false);
  // tsx keepNames wraps inner functions in __name(); define it so page.evaluate bodies run.
  await page.evaluate('window.__name = window.__name || ((f) => f)');
  await sleep(1500);

  for (const item of items) {
    const target = await findEvidence(page, item.text);
    void checkpoint('evidence', `doc shows "${item.text}"`, () => (target ? probeText(target) : null));
    if (!target) {
      console.warn(`   ⚠️ Evidence not found on the doc page: "${item.text}"`);
      continue;
    }
    mark('evidence', item.text);
    console.log(`   👉 ${item.caption}`);
    await wheelIntoView(page, target, item.text);
    await dragSelect(page, target, item.text);
    // Rest on the highlighted text the way a person pauses while pointing something out.
    for (let i = 0; i < 3; i++) {
      await sleep(900);
      await idleNudge(page);
    }
  }
}

/**
 * Scroll the way a person does: cursor over the page, mouse-wheel in short bursts with pauses,
 * until the target sits in the middle of the screen. No injected UI, no programmatic jump.
 */
async function wheelIntoView(page: Page, target: Locator, text?: string): Promise<void> {
  await humanGlide(page, 760, 520);
  // Stop when the wheel no longer moves anything (end of the page, and the block under the
  // cursor scrolled as far as it goes): otherwise a target near the bottom sits still on
  // camera for the whole loop. A code block scrolling under the cursor counts as movement.
  let lastScroll = Number.NaN;
  let stalls = 0;
  for (let i = 0; i < 50; i++) {
    const box = await target.boundingBox().catch(() => null);
    if (!box) break;
    // Steer by the exact text when given: code blocks scroll on their own, so the line can sit
    // far below the block's top. Keeping the cursor over the block makes the wheel scroll the
    // block first, then the page, the same as a person scrolling over it.
    const textY = text ? await textCentreY(target, text) : null;
    const centre = textY ?? box.y + Math.min(box.height, 120) / 2;
    const overX = box.x + Math.min(box.width / 2, 260);
    const overY = Math.min(Math.max(box.y + 40, 160), Math.min(box.y + box.height - 20, 900));
    const { x, y } = getGlobalCursorPos();
    if (Math.abs(x - overX) > 60 || Math.abs(y - overY) > 60) await humanGlide(page, overX, overY);
    const off = centre - 470;
    if (Math.abs(off) < 140) break;
    const scrolled = await scrollTotalAt(page);
    stalls = Math.abs(scrolled - lastScroll) < 2 ? stalls + 1 : 0;
    if (stalls >= 2) break;
    lastScroll = scrolled;
    const burst = Math.sign(off) * Math.min(Math.abs(off), 300 + Math.random() * 200);
    const notches = Math.max(2, Math.round(Math.abs(burst) / 100));
    for (let n = 0; n < notches; n++) {
      await page.mouse.wheel(0, burst / notches);
      await sleep(35 + Math.random() * 45);
    }
    await sleep(250 + Math.random() * 450);
  }
  await sleep(600);
}

/** Page scroll plus the scroll of every scrollable box under the cursor (plain loop: see locateText). */
async function scrollTotalAt(page: Page): Promise<number> {
  const { x, y } = getGlobalCursorPos();
  return page
    .evaluate(
      (p) => {
        let total = window.scrollY;
        for (let el = document.elementFromPoint(p.x, p.y); el; el = el.parentElement) total += el.scrollTop;
        return total;
      },
      { x, y },
    )
    .catch(() => Number.NaN);
}

interface TextSpan { sx: number; sy: number; ex: number; ey: number }

/**
 * Viewport position of `text` inside `target`: first and last character. Code blocks can hold
 * more than one copy of the code (one per colour theme, the others hidden), so every match is
 * tried and the first one that is actually rendered wins.
 */
async function locateText(target: Locator, text: string): Promise<TextSpan | null> {
  // Plain loops only: tsx wraps nested named functions in a `__name` helper that does not exist
  // inside the page, which made this evaluate throw and silently fall back.
  return target
    .evaluate((el, needle) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const nodes: Text[] = [];
      let full = '';
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        nodes.push(n as Text);
        full += (n as Text).data;
      }
      for (let at = full.indexOf(needle); at >= 0; at = full.indexOf(needle, at + 1)) {
        const rects: DOMRect[] = [];
        for (const pos of [at, at + needle.length - 1]) {
          let acc = 0;
          for (const node of nodes) {
            if (pos < acc + node.data.length) {
              const r = document.createRange();
              r.setStart(node, pos - acc);
              r.setEnd(node, Math.min(pos - acc + 1, node.data.length));
              const b = r.getBoundingClientRect();
              if (b.width > 0 && b.height > 0) rects.push(b);
              break;
            }
            acc += node.data.length;
          }
        }
        if (rects.length === 2) {
          const [s, e] = rects;
          return { sx: s.left + 1, sy: s.top + s.height / 2, ex: e.right - 1, ey: e.top + e.height / 2 };
        }
      }
      return null;
    }, text)
    .catch((err) => {
      console.warn(`   ⚠️ locateText failed: ${String(err).slice(0, 160)}`);
      return null;
    });
}

async function textCentreY(target: Locator, text: string): Promise<number | null> {
  return (await locateText(target, text))?.sy ?? null;
}

/**
 * Highlight `text` inside `target` with a real mouse drag (press at its first character,
 * drag to its last, release), so the browser's own text selection marks the faulty snippet.
 * Falls back to the element's first line when the exact text can't be located.
 */
async function dragSelect(page: Page, target: Locator, text: string): Promise<void> {
  let pts = await locateText(target, text);
  if (!pts) {
    console.warn(`   ⚠️ Exact text not rendered, selecting the element's first line: "${text}"`);
    const b = await target.boundingBox();
    if (!b) return;
    pts = { sx: b.x + 4, sy: b.y + 12, ex: Math.min(b.x + b.width - 4, b.x + 700), ey: b.y + 12 };
  }
  await humanGlide(page, pts.sx - 3, pts.sy);
  await sleep(300 + Math.random() * 300);
  await page.mouse.down();
  await humanGlide(page, pts.ex + 2, pts.ey, 34);
  await sleep(120);
  await page.mouse.up();
}

export async function writeFinding(page: Page, config: PageRecordConfig): Promise<void> {
  await showDocEvidence(page, config).catch((e) => console.warn(`   ⚠️ Doc evidence step failed: ${String(e).slice(0, 120)}`));
  const body = FINDING_NOTES[config.id];
  if (!body) return;
  mark('notepad');
  await openNotepad(page, `finding-${config.id}.txt`);
  await typeInNotepad(page, humanizeNote(body), TYPING);
  await closeNotepad(page, 4000);
  mark('notepad-closed');
}

async function settle(
  page: Page,
  msgCount: number,
  ctx: ActionContext,
  opts?: { startTimeoutMs?: number; streamTimeoutMs?: number },
): Promise<void> {
  try {
    await waitForAgentResponseCompletion(page, 2500, msgCount, undefined, opts);
  } catch (e) {
    ctx.warn(`Reply did not complete cleanly: ${String(e).slice(0, 160)}`);
  }
}

/** Quickstart works as published (BuiltInAgent); the finding is that it is not LangGraph. */
export const runQuickstartAction: PageActionHandler = async (page, config, root, ctx) => {
  try {
    await runStandardAction(page, config, root, ctx);
  } finally {
    await writeFinding(page, config);
  }
};

/** Frontend Tools: the filter should change; with the doc's relative runtime-url it never does. */
export const runFrontendToolsAction: PageActionHandler = async (page, config, _root, ctx) => {
  try {
    await sendPrompt(page, config.prompt, { timeoutMs: 15000 });
    const changed = await page
      .waitForFunction(() => !/Current filter: all\b/.test(document.body.innerText), null, { timeout: 10000 })
      .then(() => true)
      .catch(() => false);
    await glideTo(page, page.getByText(/Current filter:/).first(), 2000);
    if (!changed) ctx.fail('filter_incidents never ran: runtime info 404 on /api/copilotkit (FINDINGS.md #3).');
  } finally {
    await writeFinding(page, config);
  }
};

/** Chat Components: the React snippet in Vue renders nothing (ReferenceError). */
export const runChatComponentsAction: PageActionHandler = async (page, config, _root, ctx) => {
  try {
    await sleep(3000);
    const text = (await page.evaluate(() => document.getElementById('app')?.innerText ?? '')).trim();
    if (!text) ctx.fail('Blank page: useConfigureSuggestions is not defined (FINDINGS.md #5).');
  } finally {
    await writeFinding(page, config);
  }
};

/** Sub-Agents: nothing to run; show the placeholder, then the doc. */
export const runSubagentsAction: PageActionHandler = async (page, config, _root, ctx) => {
  try {
    await glideTo(page, page.locator('p').first(), 3500);
    ctx.fail('No graph and no Vue code published: page cannot be implemented (FINDINGS.md #7).');
  } finally {
    await writeFinding(page, config);
  }
};

/** WebMCP: agent calls searchOrders, handler throws, chat goes silent. */
export const runWebMcpAction: PageActionHandler = async (page, config, _root, ctx) => {
  try {
    const msgCount = await sendPrompt(page, config.prompt, { timeoutMs: 15000 });
    // The chat goes silent for good once the handler throws; 15 s is enough to show it.
    await settle(page, msgCount, ctx, { startTimeoutMs: 15000, streamTimeoutMs: 15000 });
    await sleep(1000);
    await glideTo(page, page.locator('[data-testid="webmcp-probe"]'), 2500);
    const replied = await page.evaluate(() => /order/i.test(document.body.innerText.split('find my open orders.')[1] ?? ''));
    if (!replied) ctx.fail('Tool call ended with no reply: searchOrders is not defined (FINDINGS.md #6).');
  } finally {
    await writeFinding(page, config);
  }
};

/**
 * Make a Notepad note look typed by a person (owner instruction 2026-11-07):
 * - no long URLs typed in one go: "https://example.com/x" becomes "example.com/x";
 * - a few typos fixed with backspace ('\b', handled by typeInNotepad) a couple of keys later;
 * - one or two small misspellings left in (plain words only, never code, names or numbers).
 * Deterministic per note, so a re-record types the same thing.
 */
export function humanizeNote(text: string): string {
  let seed = 0;
  for (const c of text) seed = (seed * 31 + c.charCodeAt(0)) >>> 0;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  const NEAR: Record<string, string> = { a: 's', s: 'a', e: 'r', r: 'e', t: 'r', o: 'i', i: 'o', n: 'm', m: 'n', h: 'j', d: 's', l: 'k', u: 'y', c: 'v' };
  const plain = (w: string) => /^[a-z]{4,}$/.test(w); // lowercase letters only: no code, names, numbers
  const noUrls = text.replace(/(https?|wss?):\/\//g, '');
  let fixes = 0, left = 0;
  const out: string[] = [];
  const tokens = noUrls.split(/(\s+)/);
  tokens.forEach((tok, idx) => {
    if (!plain(tok)) { out.push(tok); return; }
    const r = rnd();
    if (r < 0.09 && fixes < 4) {
      // Hit a neighbouring key, type a couple more letters, notice, back up and retype.
      const i = 1 + Math.floor(rnd() * (tok.length - 2));
      const wrong = NEAR[tok[i]] ?? tok[i];
      const tail = tok.slice(i + 1, i + 1 + 1 + Math.floor(rnd() * 2));
      out.push(tok.slice(0, i) + wrong + tail + '\b'.repeat(1 + tail.length) + tok.slice(i));
      fixes++;
    } else if (r > 0.965 && left < 2 && idx > 2) {
      // A small slip left in: two letters swapped.
      const i = 1 + Math.floor(rnd() * (tok.length - 2));
      out.push(tok.slice(0, i) + tok[i + 1] + tok[i] + tok.slice(i + 2));
      left++;
    } else out.push(tok);
  });
  return out.join('');
}
