"""Rebuild the Ma Shan Zheng display subsets and the matching @font-face block.

Usage: python3 scripts/build_display_font.py /path/to/MaShanZheng-Regular.ttf
(font source: https://github.com/google/fonts/tree/main/ofl/mashanzheng, SIL OFL 1.1)

Each slice in scripts/font-slices/*.txt lists the CJK characters it must cover.
Slices are served by unicode-range, so a page only downloads the slices holding
characters it actually shows. Latin letters, digits and typographic punctuation
are left out on purpose: they fall back to the serif stack.
"""
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SLICES = ('common', 'hubs', 'more')


def ranges(chars):
    codes = sorted({ord(c) for c in chars})
    out, start, prev = [], codes[0], codes[0]
    for code in codes[1:]:
        if code != prev + 1:
            out.append((start, prev))
            start = code
        prev = code
    out.append((start, prev))
    return ','.join('U+%X' % a if a == b else 'U+%X-%X' % (a, b) for a, b in out)


def main(font):
    blocks = []
    for name in SLICES:
        text = open(os.path.join(ROOT, 'scripts/font-slices', name + '.txt'), encoding='utf8').read().strip()
        out = os.path.join(ROOT, 'static/fonts/ma-shan-zheng-%s.woff2' % name)
        subprocess.run(['pyftsubset', font, '--text=' + text, '--output-file=' + out, '--flavor=woff2',
                        '--layout-features=', '--no-hinting', '--desubroutinize'], check=True)
        blocks.append('@font-face{font-family:"Ma Shan Zheng";src:url("./fonts/ma-shan-zheng-%s.woff2") format("woff2");'
                      'font-weight:400;font-display:swap;unicode-range:%s}' % (name, ranges(text)))
        print(name, len(text), os.path.getsize(out))
    css = os.path.join(ROOT, 'static/glass.css')
    source = open(css, encoding='utf8').read()
    source = re.sub(r'(?s)^/\* Ma Shan Zheng display subsets.*?\*/\n(@font-face\{[^\n]*\}\n)+', '', source)
    header = '/* Ma Shan Zheng display subsets: CJK headings only (Latin falls back to the serif stack).\n   Regenerate with scripts/build_display_font.py */\n'
    open(css, 'w', encoding='utf8').write(header + '\n'.join(blocks) + '\n' + source)


if __name__ == '__main__':
    main(sys.argv[1])
