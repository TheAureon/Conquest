"""Build a single self-contained HTML file (all JS, CSS and Three.js inlined).

Usage: python3 tools/bundle.py [output path]   (default: dist/index.html)
"""
import os, re, sys

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(root, 'dist', 'index.html')
html = open(os.path.join(root, 'index.html'), encoding='utf-8').read()

def read(rel):
    return open(os.path.join(root, rel), encoding='utf-8').read()

def inline_css(m):
    return '<style>\n' + read(m.group(1)) + '\n</style>'

def inline_js(m):
    code = read(m.group(1)).replace('</script', '<\\/script')
    return '<script>\n' + code + '\n</script>'

html = re.sub(r'<link rel="stylesheet" href="([^"]+)">', inline_css, html)
html = re.sub(r'<script src="([^"]+)"></script>', inline_js, html)
os.makedirs(os.path.dirname(out), exist_ok=True)
open(out, 'w', encoding='utf-8').write(html)
print(f'wrote {out} ({os.path.getsize(out) // 1024} KB)')
