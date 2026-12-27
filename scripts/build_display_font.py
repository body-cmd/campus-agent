"""Rebuild the Ma Shan Zheng display font and the matching @font-face block in static/glass.css.

Usage:
  python3 scripts/collect_display_chars.py /path/to/MaShanZheng-Regular.ttf   # refresh the character list
  python3 scripts/build_display_font.py /path/to/MaShanZheng-Regular.ttf       # build woff2 + CSS
(font source: https://github.com/google/fonts/tree/main/ofl/mashanzheng, SIL OFL 1.1)

One file holds every Han character the site can show in the display font. A title therefore
comes from a single download: it is either all brush or all fallback, never split across
several slices. Latin letters, digits and typographic punctuation are left out on purpose
(unicode-range): they fall back to the serif stack.
"""
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NAME = 'ma-shan-zheng-display.woff2'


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
    text = open(os.path.join(ROOT, 'scripts/font-slices/display.txt'), encoding='utf8').read().strip()
    out = os.path.join(ROOT, 'static/fonts', NAME)
    subprocess.run(['pyftsubset', font, '--text=' + text, '--output-file=' + out, '--flavor=woff2',
                    '--layout-features=', '--no-hinting', '--desubroutinize'], check=True)
    print(len(text), 'characters,', os.path.getsize(out), 'bytes')
    block = ('/* Ma Shan Zheng display font: one file, Han characters only (Latin falls back to the serif stack).\n'
             '   Regenerate with scripts/collect_display_chars.py + scripts/build_display_font.py */\n'
             '@font-face{font-family:"Ma Shan Zheng";src:url("./fonts/%s") format("woff2");'
             'font-weight:400;font-display:swap;unicode-range:%s}\n' % (NAME, ranges(text)))
    css = os.path.join(ROOT, 'static/glass.css')
    source = open(css, encoding='utf8').read()
    source = re.sub(r'(?s)^/\* Ma Shan Zheng display.*?\*/\n(@font-face\{[^\n]*\}\n)+', '', source)
    open(css, 'w', encoding='utf8').write(block + source)


if __name__ == '__main__':
    main(sys.argv[1])
