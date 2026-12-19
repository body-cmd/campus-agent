export function extractNotes(text) {
  const cards = [];
  const excerpts = new Map();
  const seen = new Set();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().replace(/^(?:[-*+] |\d+[.)、]\s*|#{1,6}\s+)/,'').replaceAll('**','').trim();
    if (!line) continue;
    const pair = /^([^:：。！？]{1,48}?)(?:[:：]|是指|指的是|\s+is\s+)(.+)$/i.exec(line);
    const term = pair?.[1].trim();
    const answer = pair?.[2].trim();
    if (term && answer && answer.length <= 500 && !answer.startsWith('//') && !seen.has(term)) {
      cards.push({term, answer});
      seen.add(term);
    }
    const sentences = line.split(/(?<=[。！？])|(?<=[.!?])\s+/);
    for (const sentence of sentences) {
      const value = sentence.trim();
      if (value.length < 2 || excerpts.has(value)) continue;
      const score = (pair ? 4 : 0) + (/重点|关键|因此|定义|总结|important|therefore/i.test(value) ? 2 : 0)
        + (value.length >= 10 && value.length <= 160 ? 1 : 0);
      excerpts.set(value, {value, score, index: excerpts.size});
    }
  }
  const points = [...excerpts.values()].sort((a,b) => b.score - a.score)
    .slice(0,8).sort((a,b) => a.index - b.index).map(item => item.value);
  return { cards, points };
}

export function practice(cards, saved) {
  let round = cards.map((_, i) => i);
  let index = 0;
  let missed = [];
  const valid = ids => Array.isArray(ids) && ids.length <= cards.length &&
    ids.every(i => Number.isInteger(i) && i >= 0 && i < cards.length) && new Set(ids).size === ids.length;
  if (saved && valid(saved.round) && saved.round.length && valid(saved.missed) &&
      Number.isInteger(saved.index) && saved.index >= 0 && saved.index <= saved.round.length) {
    const graded = new Set(saved.round.slice(0, saved.index));
    if (saved.missed.every(id => graded.has(id))) {
      round = saved.round.slice();
      index = saved.index;
      missed = saved.missed.slice();
    }
  }
  return {
    get current() { return cards[round[index]]; },
    snapshot() { return { round: round.slice(), index, missed: missed.slice() }; },
    get total() { return round.length; },
    get completed() { return index; },
    get errors() { return missed.length; },
    grade(correct) {
      if (index >= round.length) return;
      if (!correct) missed.push(round[index]);
      index++;
    },
    repeat(errorsOnly) {
      round = errorsOnly && missed.length ? missed : cards.map((_, i) => i);
      index = 0;
      missed = [];
    },
  };
}

export function timerText(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2,'0')).join(':');
}

// Default title for a saved note: its first non-empty line, cut at a word boundary.
// Text without spaces (such as Chinese) has no boundary and is cut at the limit.
export function noteTitle(text, limit = 48) {
  const line = text.split(/\r?\n/).map(part => part.trim()).find(Boolean) ?? '';
  const chars = [...line];
  if (chars.length <= limit) return line;
  const head = chars.slice(0, limit).join('');
  const midWord = !/\s/.test(chars[limit]);
  const space = midWord ? head.search(/\s\S*$/) : -1;
  const cut = space > 0 ? head.slice(0, space) : head;
  return cut.replace(/[\s,;:，；：、.]+$/u, '') + '…';
}

// Keep explicit definitions first. For prose, recall a keyword and finish
// a key sentence using the original wording, without inventing facts.
export async function makeDeck(source, model) {
  if (model) {
    try {
      const raw = await model(source);
      const cards = JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi, ''));
      if (Array.isArray(cards) && cards.length && cards.length <= 10 &&
          cards.every(c => [c?.term, c?.answer].every(v =>
            typeof v === 'string' && v.trim() && v.length <= 500))) {
        return {mode:'model', cards:cards.map(({term, answer}) => ({term, answer}))};
      }
    } catch { /* Offline, interrupted or malformed reply. */ }
  }
  const {cards, points} = extractNotes(source);
  for (const line of points) {
    if (line.length > 500 || extractNotes(line).cards.length || /https?:\/\//i.test(line)) continue;
    const words = [...line.matchAll(/\p{Script=Han}{1,3}|[\p{L}\p{N}]+/gu)];
    if (words.length < 3) continue;
    const keyword = words.slice(0,-1).sort((a,b) => b[0].length - a[0].length)[0][0];
    cards.push({term:line.replaceAll(keyword,'____'), answer:keyword});
    const split = words[Math.ceil(words.length / 2)].index;
    cards.push({term:line.slice(0,split).trim() + ' …', answer:line.slice(split)});
  }
  return {mode:'local', cards};
}

export function quizItems(cards) {
  const answers = [...new Set(cards.map(c => c.answer))];
  if (answers.length < 2) return [];
  return cards.slice(0,5).map(({term,answer}) => {
    const options = answers.filter(a => a !== answer).slice(0,3);
    options.splice(Math.floor(Math.random() * (options.length + 1)),0,answer);
    return {term, answer, options};
  });
}

export function quizScore(items, picks) {
  return items.filter((item,i) => item.answer === picks[i]).length;
}
