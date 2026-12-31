// Choose the icons that suit a phrase. Knows nothing about QR codes.
// Every vector except the phrase's own was calculated beforehand by tools/build_data.py.
const SIZE = 768;
// On the test phrases a share of 0.5 lowered the top-3 hits and 0.25 did not.
const PICTURE_SHARE = 0.25;
// How far feedback moves the phrase. Stronger values pushed icons that suit the test phrases out of the first eight.
export const TOWARD = 0.2, AWAY = 0.1;

export const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);

const average = rows => rows[0].map((_, i) => rows.reduce((sum, r) => sum + r[i], 0) / rows.length);

// Text and picture scores have different ranges, so they are put on one scale before mixing.
function standard(scores) {
  const mean = scores.reduce((a, b) => a + b) / scores.length;
  const spread = Math.sqrt(scores.reduce((sum, s) => sum + (s - mean) ** 2, 0) / scores.length);
  return scores.map(s => (s - mean) / spread);
}

export class Picker {
  constructor(icons, examples, numbers) {
    let row = 0;
    const take = n => Array.from({ length: n }, () => numbers.subarray(row * SIZE, ++row * SIZE));
    this.icons = icons;
    this.examples = examples;
    this.vectors = take(icons.length);
    this.pictures = take(icons.length);
    [this.common] = take(1);
    this.middle = average(this.vectors);
    const phrases = examples.flat();
    this.known = new Map(take(phrases.length).map((v, i) => [phrases[i], v]));
  }

  static async load(base = new URL("../data/", import.meta.url)) {
    const get = async name => {
      const reply = await fetch(new URL(name, base));
      if (!reply.ok) throw new Error(`${name}: ${reply.status}`);
      return reply;
    };
    const [icons, examples, numbers] = await Promise.all([get("icons.json").then(r => r.json()), get("examples.json").then(r => r.json()), get("vectors.bin").then(r => r.arrayBuffer())]);
    return new Picker(icons, examples, new Float32Array(numbers));
  }

  // One score per icon for each method. Subtracting what all phrases share stops a few icons from winning everywhere.
  scores(vector, subtract = true) {
    const v = subtract ? vector.map((x, i) => x - this.common[i]) : vector;
    const text = this.vectors.map(i => dot(i, v)), picture = this.pictures.map(i => dot(i, v)), drawn = standard(picture);
    return { text, picture, both: standard(text).map((s, i) => (1 - PICTURE_SHARE) * s + PICTURE_SHARE * drawn[i]) };
  }

  // What the icons with this vote have in common, beyond what all icons share. Nothing when there is no such vote.
  direction(votes, kind) {
    const rows = this.icons.flatMap((icon, n) => votes.get(icon.id) === kind ? [this.vectors[n]] : []);
    return rows.length ? average(rows).map((x, i) => x - this.middle[i]) : null;
  }

  // Rocchio feedback: the phrase moves toward the liked icons and away from the disliked ones.
  steer(vector, votes) {
    const liked = this.direction(votes, "like"), disliked = this.direction(votes, "dislike");
    return vector.map((x, i) => x + (liked ? TOWARD * liked[i] : 0) - (disliked ? AWAY * disliked[i] : 0));
  }

  // Icons from best to worst with their scores. votes maps icon ids to "like" or "dislike".
  // "before" is the place without the feedback, or without the subtraction when there is no feedback.
  ranking(vector, method = "text", subtract = true, votes = new Map()) {
    const order = scores => [...scores.keys()].sort((a, b) => scores[b] - scores[a]);
    const scores = this.scores(this.steer(vector, votes), subtract), steered = votes.size > 0;
    const place = new Map(order(this.scores(vector, steered && subtract)[method]).map((n, k) => [n, k + 1]));
    return order(scores[method]).map((n, k) => ({ ...this.icons[n], vector: this.vectors[n], text: scores.text[n], picture: scores.picture[n], description: this.icons[n].text, place: k + 1, before: place.get(n), steered }));
  }
}
