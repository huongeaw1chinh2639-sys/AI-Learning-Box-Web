// Local keyword extraction, sentence ranking and cited passage retrieval.
const segmenter = typeof Intl.Segmenter === "function"
  ? new Intl.Segmenter("zh", {granularity:"word"}) : null;
const stop = new Set("什么 怎么 为什么 这个 这些 一个 还有 可以 怎么样 我们 他们 就是 进行 以及 需要 通过 自己 可能 非常 因为 所以 如何 哪些 了解 关于 请问 介绍 解释 一下 哪个 作用 主要 怎样 之后 其中 时候 但是 如果 这样 为了 the and with what are how why this that from for into you is it of to in on".split(" "));

function words(text) {
  const value = text.normalize("NFKC").toLowerCase();
  const tokens = segmenter ? Array.from(segmenter.segment(value), x => x.isWordLike ? x.segment : "")
    : value.match(/[\p{Script=Han}]{2}|[\p{L}\d]+/gu) || [];
  return tokens.filter(t => t.length > 1 && t.length < 40 && !stop.has(t) && !/^\d+$/.test(t));
}

function sentences(text) {
  return text.match(/[^。！？!?\n]{1,360}[。！？!?]?/gu)?.map(s => s.trim()).filter(Boolean) || [];
}

export function study(body) {
  const counts = new Map();
  const rows = sentences(body).map((text, i) => {
    const terms = [...new Set(words(text))];
    for (const term of terms) counts.set(term, (counts.get(term) || 0) + 1);
    return {text, terms, i};
  });
  const tags = [...counts].sort((a,b) => b[1]-a[1]).slice(0,4).map(([term]) => term);
  for (const row of rows) {
    row.weight = row.terms.reduce((sum,t) => sum + Math.log(1 + counts.get(t)), 0)
      / Math.sqrt(row.terms.length + 1) + 1/(row.i+1);
  }
  const top = rows.sort((a,b) => b.weight-a.weight).slice(0,3).sort((a,b) => a.i-b.i);
  return {tags, summary: [...new Set(top.map(row => row.text))].join("\n")};
}

export function retrieve(notes, question) {
  const terms = [...new Set(words(question))].slice(0,20);
  const exact = question.trim().toLowerCase().replace(/[?？。]+$/, "");
  if (!exact) return [];
  const hits = [];
  for (const note of notes) {
    const title = note.title.toLowerCase();
    const lines = sentences(note.body);
    if (!lines.length) continue;
    const scores = lines.map(text => {
      const line = text.toLowerCase();
      const score = terms.reduce((n,t) => n + (line.includes(t) ? 2 : 0), 0);
      return {text, score: score + (line.includes(exact) ? 10 : 0)};
    });
    const best = scores.sort((a,b) => b.score-a.score)[0];
    const bonus = terms.filter(t => title.includes(t)).length;
    if (best.score || bonus || title.includes(exact)) {
      hits.push({note, text:best.text, score:best.score+bonus});
    }
  }
  return hits.sort((a,b) => b.score-a.score).slice(0,4);
}
