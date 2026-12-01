/**
 * CG-009 — deterministic code line search over owner-recorded source snapshots.
 *
 * This is the citation/retrieval layer, not an LLM answer engine and not a repository
 * synchronizer. Results always point to a stored content item and exact source lines.
 */

export interface CodeSearchItem {
  readonly id: string;
  readonly source: string;
  readonly title: string;
  readonly body: string;
}

export interface CodeSearchHit {
  readonly itemId: string;
  readonly file: string;
  readonly lineStart: number;
  readonly lineEnd: number;
  readonly citation: string;
  readonly score: number;
  readonly matchedTerms: readonly string[];
  readonly excerpt: string;
  readonly contextBefore: string | null;
  readonly contextAfter: string | null;
}

export interface CodeSearchResult {
  readonly ok: true;
  readonly method: 'line-token-search-v1';
  readonly query: string;
  /** Q&A deliberately remains unavailable until a trusted answer model is configured. */
  readonly answer: null;
  readonly answerStatus: 'q_and_a_engine_not_configured';
  readonly coverage: {
    readonly codeItemsSearched: number;
    readonly codeItemsTruncated: boolean;
    readonly linesExamined: number;
    readonly hitsReturned: number;
    readonly perFileHitLimit: number;
  };
  readonly hits: readonly CodeSearchHit[];
}

export interface CodeSearchFailure {
  readonly ok: false;
  readonly reason: string;
}

export type CodeSearchVerdict = CodeSearchResult | CodeSearchFailure;

const MAX_QUERY_LENGTH = 512;
const MAX_ITEMS = 1_000;
const MAX_LINES_PER_ITEM = 2_000;
const MAX_HITS = 50;
const MAX_HITS_PER_FILE = 5;
const STOP_WORDS = new Set([
  'a','an','and','are','as','at','be','by','can','do','does','for','from','how',
  'i','in','is','it','me','of','on','or','our','please','show','the','this','to',
  'was','we','what','where','which','who','why','with','you',
]);

function queryTerms(value: string): string[] {
  const normalized = value.normalize('NFKC').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  return [...new Set((normalized.match(/[\p{L}\p{N}_$]+/gu) ?? [])
    .filter((term) => term.length > 1 && !STOP_WORDS.has(term)))];
}

/** Search only the caller's previously recorded code items and return exact line citations. */
export function searchCodeLines(input: {
  readonly items?: unknown;
  readonly query?: unknown;
  readonly limit?: unknown;
}): CodeSearchVerdict {
  if (typeof input.query !== 'string') return { ok: false, reason: 'code-search-query-missing' };
  const query = input.query.trim();
  if (query.length === 0) return { ok: false, reason: 'code-search-query-missing' };
  if (query.length > MAX_QUERY_LENGTH) return { ok: false, reason: 'code-search-query-too-long' };
  const terms = queryTerms(query);
  if (terms.length === 0 || terms.length > 24) return { ok: false, reason: 'code-search-query-no-usable-terms' };
  if (!Array.isArray(input.items)) return { ok: false, reason: 'code-search-items-invalid' };

  const rawLimit = input.limit === undefined ? 20 : input.limit;
  if (typeof rawLimit !== 'number' || !Number.isInteger(rawLimit) || rawLimit < 1 || rawLimit > MAX_HITS) {
    return { ok: false, reason: 'code-search-limit-invalid' };
  }

  const codeItems = input.items.filter((item): item is CodeSearchItem =>
    typeof item === 'object' && item !== null && !Array.isArray(item) &&
    (item as CodeSearchItem).source === 'code' &&
    typeof (item as CodeSearchItem).id === 'string' &&
    typeof (item as CodeSearchItem).title === 'string' &&
    typeof (item as CodeSearchItem).body === 'string');
  const items = codeItems.slice(0, MAX_ITEMS);
  const hits: CodeSearchHit[] = [];
  let linesExamined = 0;

  for (const item of items) {
    const lines = item.body.split(/\r?\n/u).slice(0, MAX_LINES_PER_ITEM);
    const normalizedTitle = item.title.toLowerCase();
    let fileHits = 0;
    for (let index = 0; index < lines.length; index += 1) {
      linesExamined += 1;
      const line = lines[index] ?? '';
      if (line.trim().length === 0) continue;
      const normalizedLine = line.toLowerCase();
      const matchedTerms = terms.filter((term) => normalizedLine.includes(term));
      if (matchedTerms.length === 0) continue;
      const titleBonus = terms.some((term) => normalizedTitle.includes(term)) ? 0.5 : 0;
      const score = Number((((matchedTerms.length / terms.length) * 10) + titleBonus).toFixed(4));
      hits.push({
        itemId: item.id,
        file: item.title,
        lineStart: index + 1,
        lineEnd: index + 1,
        citation: item.id + '#L' + (index + 1),
        score,
        matchedTerms,
        excerpt: line.slice(0, 500),
        contextBefore: index > 0 ? (lines[index - 1] ?? '').slice(0, 500) : null,
        contextAfter: index + 1 < lines.length ? (lines[index + 1] ?? '').slice(0, 500) : null,
      });
      fileHits += 1;
      if (fileHits >= MAX_HITS_PER_FILE) break;
    }
  }

  hits.sort((a, b) =>
    b.score - a.score ||
    a.file.localeCompare(b.file) ||
    a.lineStart - b.lineStart ||
    a.itemId.localeCompare(b.itemId));
  const codeItemsTruncated = codeItems.length > MAX_ITEMS;
  return {
    ok: true,
    method: 'line-token-search-v1',
    query,
    answer: null,
    answerStatus: 'q_and_a_engine_not_configured',
    coverage: {
      codeItemsSearched: items.length,
      codeItemsTruncated,
      linesExamined,
      hitsReturned: Math.min(hits.length, rawLimit),
      perFileHitLimit: MAX_HITS_PER_FILE,
    },
    hits: hits.slice(0, rawLimit),
  };
}
