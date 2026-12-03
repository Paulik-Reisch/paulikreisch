"""Build the static word-form tables for Wikiland (one small JSON per article).

Run: python3 scripts/build-wikiland-lemmas.py [path/to/lemmatization-de.txt] [--resume]

Source of the forms: michmech/lemmatization-lists, German list (ODbL 1.0), which is
built from Daniel Naber's Morphologie-Lexikon (Morphy data, CC BY-SA 4.0). It is
downloaded on demand and NOT stored in the repository. For each curated article the
script fetches the pinned revision, finds the base forms (lemmas) of its words and
writes every known form of those lemmas to public/wikiland-lemmas/<id>.json as
{"form": "baseform"}. Keys and values are normalized exactly like normalizeWord()
in src/lib/wikiland-engine.ts. Identity entries are omitted. Needs network access.
"""
import json, re, sys, time, unicodedata, urllib.parse, urllib.request
from collections import Counter, defaultdict
from pathlib import Path

root = Path(__file__).resolve().parents[1]
out_dir = root / 'public/wikiland-lemmas'
LIST_URL = 'https://raw.githubusercontent.com/michmech/lemmatization-lists/master/lemmatization-de.txt'

def normalize(text):
    text = text.strip().lower().replace('ä', 'ae').replace('ö', 'oe').replace('ü', 'ue').replace('ß', 'ss')
    text = unicodedata.normalize('NFKD', text)
    return re.sub(r'\s+', ' ', ''.join(c for c in text if not unicodedata.combining(c)))

def load_list(path):
    raw = Path(path).read_bytes().decode('utf-8-sig') if path else urllib.request.urlopen(LIST_URL, timeout=60).read().decode('utf-8-sig')
    forms_of = defaultdict(set)   # lemma -> forms
    lemmas_of = defaultdict(set)  # form -> lemmas
    for line in raw.splitlines():
        parts = line.split('\t')
        if len(parts) != 2: continue
        lemma, form = normalize(parts[0]), normalize(parts[1])
        if lemma and form and lemma != form:
            forms_of[lemma].add(form)
            lemmas_of[form].add(lemma)
    return forms_of, lemmas_of

def article_words(revision):
    params = urllib.parse.urlencode({'action': 'parse', 'oldid': revision, 'prop': 'text', 'format': 'json', 'formatversion': '2'})
    request = urllib.request.Request(f'https://de.wikipedia.org/w/api.php?{params}', headers={'User-Agent': 'paulikreisch-wikiland-build/1.0'})
    for attempt in range(6):
        try:
            html = json.load(urllib.request.urlopen(request, timeout=60))['parse']['text']
            break
        except urllib.error.HTTPError as error:
            if error.code != 429 or attempt == 5: raise
            time.sleep(10 * (attempt + 1))
    time.sleep(1)
    text = re.sub(r'<(script|style)[^>]*>.*?</\1>', ' ', html, flags=re.S)
    text = re.sub(r'<[^>]+>', ' ', text)
    return Counter(normalize(word) for word in re.findall(r'[^\W\d_]+', text))

def main():
    forms_of, lemmas_of = load_list(next((a for a in sys.argv[1:] if not a.startswith('--')), None))
    data = (root / 'src/lib/wikiland-data.ts').read_text(encoding='utf-8')
    entries = json.loads(data.split(' = ', 1)[1].rstrip().removesuffix(';'))
    out_dir.mkdir(parents=True, exist_ok=True)
    for entry in entries:
        if '--resume' in sys.argv and (out_dir / f"{entry['id']}.json").exists(): continue
        counts = article_words(entry['revisionId'])
        title = {normalize(w) for w in re.findall(r'[^\W\d_]+', entry['title'])}
        counts.update(title)
        def score(lemma):
            return counts.get(lemma, 0) + sum(counts.get(f, 0) for f in forms_of[lemma])
        table = {}
        chosen = set()
        for form in counts:
            if form in forms_of or form not in lemmas_of: continue  # a base form itself, or unknown
            lemma = max(lemmas_of[form], key=lambda l: (score(l), -len(l), l))
            table[form] = lemma
            chosen.add(lemma)
        for lemma in chosen:
            for form in forms_of[lemma]:
                if form in table or form in forms_of: continue
                options = [l for l in lemmas_of[form] if l in chosen]
                if options: table[form] = max(options, key=lambda l: (score(l), -len(l), l))
        table = {f: l for f, l in table.items() if f != l}
        path = out_dir / f"{entry['id']}.json"
        path.write_text(json.dumps(dict(sorted(table.items())), ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
        print(f"{entry['id']}: {len(table)} forms, {path.stat().st_size // 1024} KiB")

main()
