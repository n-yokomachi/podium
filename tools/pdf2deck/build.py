"""CanvaのPDFから、カメラが移動するスライドのHTMLを作る。

使い方: python3 build.py <PDF> <出力先のフォルダ> [--chapters 1,6,13] [--timeline 2,3,4] [--layout 設定.json] [--title 題名] [--insert 4:フォルダ] [--replace 1:フォルダ]
pdftocairoとpdftoppm（poppler）が要る。出力先にindex.html、timeline.js、theme.js、pages/、thumbs/を書く。

- 各ページはPDFのベクターのまま使う。前のページに無い要素にclass="new"を付け、
  前のページと要素の多くが同じページ（要素が増えていく続きのページ）にcontを付ける。
- thumbs/pNN.jpgはカメラが移動している間と全体を見せる間に出す画像である。
- 登壇の履歴のページ（--timeline）だけは組み直す。左側の自己紹介だけの1枚と、履歴だけの1枚に分ける。
  文字と画像はPDFの要素をそのまま使い、履歴の配置と線と点はtimeline.jsが決める。
- --chaptersは章の最初のページ番号である。章をまたぐ移動では、キャンバス全体が見えるまでカメラが引く。
- --layoutは配置と動きの設定のJSONである。書き方はREADMEにある。
- --insert ページ番号:フォルダ は、HTMLで書いたページをそのPDFのページの後ろに差し込む。フォルダのpage.jsを読み込む。
- --replace ページ番号:フォルダ は、そのPDFのページをHTMLで書いたページに置き換える。page.jsはpdfに同じページ番号を書く。
  配置の設定はそのページ番号のまま使える。
"""
import argparse, hashlib, html, json, re, shutil, subprocess, tempfile
import xml.etree.ElementTree as ET
from pathlib import Path

SVG = "http://www.w3.org/2000/svg"
XL = "http://www.w3.org/1999/xlink"
ET.register_namespace("", SVG)
ET.register_namespace("xlink", XL)
HREF = f"{{{XL}}}href"
URL = re.compile(r"url\(#([^)]+)\)")


def refs(el):
    for e in el.iter():
        for k, v in e.attrib.items():
            if k == HREF and v.startswith("#"):
                yield v[1:]
            else:
                yield from URL.findall(v)


def signer(root):
    """参照先の中身まで含めた署名を返す関数を作る。idはページごとに振り直されるので中身で比べる。"""
    by_id = {e.get("id"): e for e in root.iter() if e.get("id")}
    memo = {}

    def sig_id(i):
        if i not in memo:
            memo[i] = "?"
            memo[i] = sig(by_id[i], True) if i in by_id else "?"
        return memo[i]

    def sig(el, drop_id=False, drop_fill=False):
        s = ET.tostring(el, encoding="unicode")
        if drop_id:
            s = re.sub(r' id="[^"]*"', "", s, count=1)
        if drop_fill:
            s = re.sub(r' fill="[^"]*"', "", s, count=1)
        for i in sorted(set(refs(el)), key=len, reverse=True):
            s = s.replace(f"#{i}", "@" + sig_id(i))
        return hashlib.md5(s.encode()).hexdigest()

    return sig


def prefix_ids(root, p):
    for e in root.iter():
        if e.get("id"):
            e.set("id", p + e.get("id"))
        for k, v in list(e.attrib.items()):
            if k == HREF and v.startswith("#"):
                e.set(k, "#" + p + v[1:])
            elif "url(#" in v:
                e.set(k, URL.sub(lambda m: f"url(#{p}{m.group(1)})", v))


# 章の最初のページ番号（PDFのページ番号）。--chaptersで決める
CHAPTERS = (1,)
# 登壇の履歴のページ。1ページ目は最初の項目、最後のページは全項目が出ている。--timelineで決める
TIMELINE = ()
SPLIT_X = 750  # これより右を履歴の領域として扱う
CYAN = "rgb(36.859131%"


def glyph_xy(c):
    if c.tag == f"{{{SVG}}}g" and len(c) == 1 and "glyph" in c[0].get(HREF, ""):
        return float(c[0].get("x")), float(c[0].get("y"))


def tx_of(c):
    for e in c.iter():
        m = re.search(r"matrix\(([^)]*)\)", e.get("transform", ""))
        if m:
            return [float(v) for v in m.group(1).split(",")]


def rows_of(items):
    """右側の項目の文字をベースラインごとにまとめる。"""
    rows = {}
    for c in items:
        g = glyph_xy(c)
        if g and g[0] > SPLIT_X and g[1] > 120:
            rows.setdefault(round(g[1]), []).append(c)
    return [rows[k] for k in sorted(rows)]


def images_of(items):
    return [c for c in items if not glyph_xy(c) and (m := tx_of(c)) and m[4] > SPLIT_X and m[0] != 1 and c.tag.endswith("}g")]


def keep_defs(root, used_by):
    """used_byが参照する定義だけを残す。"""
    by_id = {e.get("id"): e for e in root.iter() if e.get("id")}
    seen, todo = set(), [i for el in used_by for i in refs(el)]
    while todo:
        i = todo.pop()
        if i in seen or i not in by_id:
            continue
        seen.add(i)
        todo += list(refs(by_id[i]))

    def prune(parent):
        for c in list(parent):
            if c.get("id"):
                if c.get("id") not in seen:
                    parent.remove(c)
            else:
                prune(c)

    for d in root.findall(f"{{{SVG}}}defs"):
        prune(d)


def g(cls, children=(), **attrs):
    e = ET.Element(f"{{{SVG}}}g", {"class": cls, **attrs})
    e.extend(children)
    return e


def is_right(c):
    gl, m = glyph_xy(c), tx_of(c)
    return bool((gl and gl[0] > SPLIT_X) or (not gl and m and m[4] > SPLIT_X))


def finish(root, bg):
    """背景の色をほかのページとそろえて文字列にする。移動中に枠が見えないようにするためである。"""
    rects = [c for c in root if c.tag == f"{{{SVG}}}rect"]
    for r in rects[:2]:
        r.set("fill", bg)
    root.set("width", "100%")
    root.set("height", "100%")
    root.set("viewBox", "0 0 1440 810")
    return ET.tostring(root, encoding="unicode")


def profile(tmp, bg):
    """自己紹介だけのページ。履歴の最初のページから左側の要素だけを残す。"""
    root = ET.parse(tmp / f"{TIMELINE[0]}.svg").getroot()
    prefix_ids(root, "pf-")
    items = [c for c in root if c.tag != f"{{{SVG}}}defs"]
    left = [c for c in items[2:] if not is_right(c)]
    for c in items[2:]:
        root.remove(c)
    keep_defs(root, left)
    # center-xの中身はindex.htmlが左右の中央へ寄せる
    root.append(g("center-x", left))
    return finish(root, bg)


def timeline(pdf, tmp, bg):
    last = TIMELINE[-1]
    text = subprocess.run(["pdftotext", "-f", str(last), "-l", str(last), "-layout", pdf, "-"], capture_output=True, text=True, check=True).stdout
    dates = re.findall(r"(20\d\d)/(\d+)", text)
    root = None
    stops, imgs, extra_defs = [], [], []
    for p in TIMELINE:
        r = ET.parse(tmp / f"{p}.svg").getroot()
        prefix_ids(r, f"p{p}-")
        items = [c for c in r if c.tag != f"{{{SVG}}}defs"]
        rows = rows_of(items)
        active = next(i for i, row in enumerate(rows) if row[0].get("fill", "").startswith(CYAN))
        stops.append(active)
        im = images_of(items)
        imgs.append((active, im))
        if p == last:
            root, final_items, final_rows = r, items, rows
        else:
            keep_defs(r, im)
            extra_defs += r.findall(f"{{{SVG}}}defs")
    assert len(dates) == len(final_rows), (dates, len(final_rows))
    empty = {e.get("id") for e in root.iter() if e.get("id") and "glyph" in e.get("id") and not any(x.get("d", "").strip() for x in e.iter())}
    for c in final_items[2:]:
        root.remove(c)
    for d in extra_defs:
        root.append(d)
    tl = g("tl")
    for i, (row, (y, mo)) in enumerate(zip(final_rows, dates)):
        nd = len(f"{y}/{mo}")
        base = row[0][0].get("y")
        # 空白の文字は中身が無いので外す。外さないと幅の計測がずれる
        keep = lambda cs: [c for c in cs if c[0].get(HREF)[1:] not in empty]
        for cls, cs in (("tl-date", keep(row[:nd])), ("tl-name", keep(row[nd:]))):
            e = g("tl-label " + cls, [g("tl-in", cs)])
            e.set("data-i", str(i))
            e.set("data-base", base)
            tl.append(e)
    for active, im in imgs:
        box = g("tl-img", [g("tl-card", [c]) for c in im])
        box.set("data-i", str(active))
        tl.append(box)
    root.append(tl)
    keep_defs(root, [tl])
    return finish(root, bg), {"count": len(dates), "stops": stops}


def main(pdf, dest, title):
    here = Path(__file__).parent
    dest.mkdir(parents=True, exist_ok=True)
    (dest / "index.html").write_text((here / "index.html").read_text().replace("{{TITLE}}", html.escape(title)).replace("{{LAYOUT}}", json.dumps(LAYOUT, ensure_ascii=False)))
    shutil.copy(here / "timeline.js", dest / "timeline.js")
    shutil.copy(here / "theme.js", dest / "theme.js")
    out = dest / "pages"
    out.mkdir(exist_ok=True)
    for f in out.glob("p*.js"):
        f.unlink()
    tmp = Path(tempfile.mkdtemp())
    n = int(re.search(r"Pages:\s+(\d+)", subprocess.run(["pdfinfo", pdf], capture_output=True, text=True, check=True).stdout).group(1))
    prev_full, prev_shape = set(), set()
    seen, pending = {}, []

    def flush(next_full, next_shape):
        while pending:
            path, head, root, marks = pending.pop()
            for g, a, b in marks:
                if a not in next_full and b not in next_shape:
                    g.set("class", g.get("class") + " gone")
            path.write_text(f"PAGES.push({{{head},svg:{json.dumps(ET.tostring(root, encoding='unicode'), ensure_ascii=False)}}});\n")

    for p in range(1, n + 1):
        f = tmp / f"{p}.svg"
        chapter = sum(1 for c in CHAPTERS if c <= p) - 1
        subprocess.run(["pdftocairo", "-svg", "-f", str(p), "-l", str(p), pdf, str(f)], check=True)
        root = ET.parse(f).getroot()
        if p == 1:
            bg = [c for c in root if c.tag == f"{{{SVG}}}rect"][1].get("fill")
        if p in TIMELINE:
            if p == TIMELINE[-1]:
                first = f"p{TIMELINE[0]:02d}"
                (out / f"{first}.js").write_text(f"PAGES.push({{pdf:{TIMELINE[0]},chapter:{chapter},live:true,svg:{json.dumps(profile(tmp, bg), ensure_ascii=False)}}});\n")
                s, cfg = timeline(pdf, tmp, bg)
                (out / f"{first}b.js").write_text(f"PAGES.push({{pdf:{TIMELINE[0]},chapter:{chapter},timeline:{json.dumps(cfg)},svg:{json.dumps(s, ensure_ascii=False)}}});\n")
                print(TIMELINE, "profile + timeline", cfg)
            flush(set(), set())
            prev_full, prev_shape = set(), set()
            continue
        # 背景の下にある白い四角は、傾けたときに縁へにじむので背景と同じ色にする
        under = [c for c in root if c.tag == f"{{{SVG}}}rect"]
        under[0].set("fill", under[1].get("fill"))
        sig = signer(root)
        items = [c for c in root if c.tag != f"{{{SVG}}}defs"]
        full = [sig(c) for c in items]
        shape = [sig(c, drop_fill=True) for c in items]
        # 前に出たページと同じ内容のページは、枠を作らず元の枠へ戻る移動にする
        # 設定のsameに書いたページは、内容が少し違っていても元のページの枠へ戻る
        same = seen.get(tuple(full)) or SAME.get(str(p))
        if same:
            flush(set(), set())
            (out / f"p{p:02d}.js").write_text(f"PAGES.push({{pdf:{p},chapter:{chapter},dup:{same}}});\n")
            print(p, "same as", same)
            prev_full, prev_shape = set(full), set(shape)
            continue
        seen[tuple(full)] = p
        prefix_ids(root, f"p{p}-")
        new, wraps = 0, []
        for c, a, b in zip(items, full, shape):
            i = list(root).index(c)
            g = ET.Element(f"{{{SVG}}}g")
            # 色だけ変わった要素（登壇履歴の強調の移動など）は動かさない
            is_new = a not in prev_full and b not in prev_shape
            g.set("class", "el new" if is_new else "el")
            new += is_new
            root.remove(c)
            g.append(c)
            root.insert(i, g)
            wraps.append(g)
        stacked = next((r for r in STACK if r[0] <= p <= r[1]), None)
        cont = p > stacked[0] if stacked else len(items) - new > 0.25 * len(items)
        # 前のページを書き出す。このページに無い要素には、消える動きを付けるための印を付ける
        flush(set(full), set(shape))
        prev_full, prev_shape = set(full), set(shape)
        root.set("width", "100%")
        root.set("height", "100%")
        root.set("viewBox", "0 0 1440 810")
        flags = f"cont:{json.dumps(cont)}" + (",track:true" if stacked else "") + (",whole:true" if p in WHOLE else "")
        pending.append((out / f"p{p:02d}.js", f"pdf:{p},chapter:{chapter},{flags}", root, list(zip(wraps, full, shape))))
        print(p, len(items), "new", new, "cont" if cont else "")
    flush(set(), set())
    thumbs = out.parent / "thumbs"
    thumbs.mkdir(exist_ok=True)
    for f in thumbs.glob("p*.jpg"):
        f.unlink()
    subprocess.run(["pdftoppm", "-jpeg", "-jpegopt", "quality=88", "-r", "64", pdf, str(thumbs / "p")], check=True)
    for f in thumbs.glob("p-*.jpg"):
        f.rename(thumbs / f"p{int(f.stem.split('-')[1]):02d}.jpg")
    files = [(int(f.name[1:3]), f"pages/{f.name}") for f in sorted(out.glob("p*.js"))]
    # 差し込むページと置き換えるページは、フォルダごとextra/へコピーする。
    # 差し込むページは指定したページの後ろで、置き換えるページは元のページの代わりに読み込む
    def extra(src):
        to = dest / "extra" / src.name
        shutil.rmtree(to, ignore_errors=True)
        shutil.copytree(src, to)
        return f"extra/{src.name}/page.js"
    for page, src in REPLACE:
        files = [(p, extra(src) if f == f"pages/p{page:02d}.js" else f) for p, f in files]
    for after, src in INSERT:
        at = max((i + 1 for i, (p, _) in enumerate(files) if p <= after), default=0)
        files.insert(at, (after, extra(src)))
    (out / "index.js").write_text("".join(f'document.write(\'<script src="{f}"><\\/script>\');\n' for _, f in files))
    print("pages:", n)


def pages(text):
    return tuple(int(v) for v in text.split(",") if v)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("pdf")
    ap.add_argument("dest", type=Path)
    ap.add_argument("--chapters", type=pages, default=(1,))
    ap.add_argument("--timeline", type=pages, default=())
    ap.add_argument("--title")
    ap.add_argument("--layout", type=Path)
    ap.add_argument("--insert", action="append", default=[], metavar="ページ番号:フォルダ")
    ap.add_argument("--replace", action="append", default=[], metavar="ページ番号:フォルダ")
    a = ap.parse_args()
    CHAPTERS, TIMELINE = a.chapters, a.timeline
    LAYOUT = json.loads(a.layout.read_text()) if a.layout else {}
    STACK = [tuple(r) for r in LAYOUT.get("stack", [])]
    WHOLE = set(LAYOUT.get("whole", []))
    SAME = LAYOUT.get("same", {})
    def folder(v): return int(v.split(":", 1)[0]), Path(v.split(":", 1)[1]).expanduser().resolve()
    INSERT = [folder(v) for v in a.insert]
    REPLACE = [folder(v) for v in a.replace]
    main(a.pdf, a.dest, a.title or Path(a.pdf).stem)
