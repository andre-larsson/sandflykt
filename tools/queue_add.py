#!/usr/bin/env python3
"""Adds image requests to assets-src/wanted-images.tsv, with the style preamble in front.

Usage: tools/queue_add.py NAME "request" ["note"]      one request, saved as raw/NAME.png
       tools/queue_add.py < list.txt                   many: NAME | request | note, one per line
"""
import re
import sys
from pathlib import Path

SRC = Path(__file__).resolve().parent.parent / 'assets-src'


def main():
    text = (SRC / 'STYLE.md').read_text()
    preamble = re.search(r'<!-- preamble -->(.*?)<!-- /preamble -->', text, re.S).group(1)
    if len(sys.argv) > 2:
        rows = [sys.argv[1:4]]
    else:
        rows = [[p.strip() for p in line.split('|')] for line in sys.stdin if line.strip()]
    queue = SRC / 'wanted-images.tsv'
    with queue.open('a') as out:
        for name, request, *note in rows:
            whole = ' '.join((preamble + ' ' + request).split())
            out.write('\t'.join([f'raw/{name}.png', whole, *note]) + '\n')
            print('queued', name)


if __name__ == '__main__':
    main()
