#!/usr/bin/env python3
"""우호 빌드: *.src.html → dist/. 스크립트와 스타일을 파일로 나누고, 내용이 바뀔 때만 주소(?v=해시)가 바뀌게 해요.
   쓰는 법: python3 tools/build.py   (live-chart 폴더 어디서 돌려도 돼요)"""
import re, os, hashlib, shutil, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, 'dist')
os.chdir(ROOT)
h = lambda b: hashlib.sha1(b).hexdigest()[:10]
shutil.rmtree(DIST, ignore_errors=True)
for d in ('js', 'css', 'lib'): os.makedirs(os.path.join(DIST, d))
assets = []
def put(rel, data):
    open(os.path.join(DIST, rel), 'wb').write(data); v = h(data); assets.append(f'{rel}?v={v}'); return f'{rel}?v={v}'
def build(src, out):
    s = open(src, encoding='utf-8').read(); name = out.split('.')[0]
    def js(m):
        p = m.group(1); c = open(p, 'rb').read(); return f'<script src="{put(p, c)}"></script>'
    # 나란히 붙어 있는 js 여러 개는 한 파일로 묶어요 (요청 수가 줄어 첫 화면이 빨라져요). 파일마다 줄을 바꿔 ;로 끊어 붙여요
    def bundle(m):
        files = re.findall(r'<script src="(js/[A-Za-z0-9_\-]+\.js)"></script>', m.group(0))
        if len(files) < 3: return m.group(0)
        code = '\n;\n'.join('/* ' + f + ' */\n' + open(f, encoding='utf-8').read() for f in files).encode('utf-8')
        return f'<script src="{put("js/" + name + ".bundle.js", code)}"></script>'
    s = re.sub(r'(?:<script src="js/[A-Za-z0-9_\-]+\.js"></script>\s*){3,}', bundle, s)
    s = re.sub(r'<script src="(js/[A-Za-z0-9_\-]+\.js)"></script>', js, s)
    left = re.findall(r'<script src="(js/[^"?]+)"></script>', s)
    if left: sys.exit('빌드 실패: 처리 못 한 스크립트 ' + ', '.join(left))
    blocks = re.findall(r'<style>(.*?)</style>', s, flags=re.S)
    if blocks:
        css = '\n'.join(blocks).encode('utf-8'); first = [True]
        def st(m):
            if first[0]: first[0] = False; return f'<link rel="stylesheet" href="{put("css/" + name + ".css", css)}">'
            return ''
        s = re.sub(r'<style>.*?</style>', st, s, flags=re.S)
    def lib(m):
        p = m.group(1); c = open(p, 'rb').read(); open(os.path.join(DIST, p), 'wb').write(c); assets.append(f'{p}?v={h(c)}'); return f'<script src="{p}?v={h(c)}"></script>'
    s = re.sub(r'<script src="(lib/[^"?]+)"></script>', lib, s)
    open(os.path.join(DIST, out), 'w', encoding='utf-8').write(s); print(f'{out}: {len(s.encode("utf-8"))//1024}KB')
build('index.src.html', 'index.html'); build('scalp.src.html', 'scalp.html'); build('news.src.html', 'news.html')
for f in os.listdir('.'):
    if f.endswith('.png') or f == 'manifest.webmanifest': shutil.copy(f, DIST)
if os.path.isdir('worker'): shutil.copytree('worker', os.path.join(DIST, 'worker'))
sw = open('sw.src.js', encoding='utf-8').read().replace('__VER__', h('|'.join(sorted(set(assets))).encode()))
open(os.path.join(DIST, 'sw.js'), 'w', encoding='utf-8').write(sw)
print('files:', len(set(assets)), 'total', sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(DIST) for f in fs)//1024, 'KB')
