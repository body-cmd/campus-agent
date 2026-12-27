"""List every Han character the site can show in the display font (Ma Shan Zheng).

The display font only styles titles, labels and big numerals, so the candidates are:
  * every short quoted string (<= 16 characters) in static/*.html and static/*.js,
  * the text of every <h1>-<h4> in static/*.html,
    (strings with kana, hangul or Han characters this font lacks are zh-TW/ja/ko copy and are skipped),
  * school names from app/schools_china.json,
  * scripts/font-slices/rendered.txt, the characters a headless crawl actually saw rendered
    in the display font (all pages, 100 school hubs, chat view).
Characters the font itself lacks are reported, not silently dropped.

Usage: python3 scripts/collect_display_chars.py /path/to/MaShanZheng-Regular.ttf
"""
import glob
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FULLWIDTH_PUNCT = '，。、：；！？（）《》「」『』【】｜～'
SHORT = re.compile(r"""'([^'\n\\]{1,16})'|"([^"\n\\]{1,16})"|`([^`\n\\$]{1,16})`|>([^<>\n{]{1,16})<""")
HEADING = re.compile(r'<h[1-4][^>]*>([^<]{1,40})<')


def is_han(char):
    return 0x4E00 <= ord(char) <= 0x9FFF


def other_language(piece, available):
    """Strings holding kana, hangul or a Han character the font lacks belong to the zh-TW/ja/ko copy."""
    return any(0x3040 <= ord(c) <= 0x30FF or 0xAC00 <= ord(c) <= 0xD7AF or (is_han(c) and c not in available) for c in piece)


def candidates(available):
    found = set()
    lacking = set()
    for path in glob.glob(os.path.join(ROOT, 'static/*.html')) + glob.glob(os.path.join(ROOT, 'static/*.js')):
        text = open(path, encoding='utf8', errors='ignore').read()
        pieces = [next(g for g in m.groups() if g is not None) for m in SHORT.finditer(text)]
        pieces += HEADING.findall(text)
        for piece in pieces:
            lacking.update(c for c in piece if is_han(c) and c not in available)
            if any(is_han(c) for c in piece) and not other_language(piece, available):
                found.update(c for c in piece if is_han(c) or c in FULLWIDTH_PUNCT)
    for school in json.load(open(os.path.join(ROOT, 'app/schools_china.json'), encoding='utf8')):
        found.update(c for c in school['name'] if is_han(c))
    rendered = open(os.path.join(ROOT, 'scripts/font-slices/rendered.txt'), encoding='utf8').read()
    found.update(c for c in rendered if is_han(c) or c in FULLWIDTH_PUNCT)
    return found, lacking


if __name__ == '__main__':
    from fontTools.ttLib import TTFont
    available = {chr(code) for code in TTFont(sys.argv[1]).getBestCmap()}
    wanted, lacking = candidates(available)
    missing = sorted(wanted - available)
    print('wanted', len(wanted), 'in font', len(wanted & available), 'font lacks (in kept strings):', ''.join(missing))
    out = os.path.join(ROOT, 'scripts/font-slices')
    open(os.path.join(out, 'display.txt'), 'w', encoding='utf8').write(''.join(sorted(wanted & available)) + '\n')
    # Han characters the font cannot draw at all; strings holding them are other-language copy.
    open(os.path.join(out, 'font-lacks.txt'), 'w', encoding='utf8').write(''.join(sorted(lacking | set(missing))) + '\n')
