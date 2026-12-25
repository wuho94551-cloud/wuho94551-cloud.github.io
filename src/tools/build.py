#!/usr/bin/env python3
"""우호 빌드: *.src.html → dist/. 스크립트와 스타일을 파일로 나누고, 내용이 바뀔 때만 주소(?v=해시)가 바뀌게 해요.
   쓰는 법: python3 tools/build.py   (live-chart 폴더 어디서 돌려도 돼요)"""
import re, os, base64, hashlib, shutil, sys, subprocess
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, 'dist')
os.chdir(ROOT)
h = lambda b: hashlib.sha1(b).hexdigest()[:10]
# 압축: esbuild가 있으면 주석·빈칸을 빼고 문법만 줄여요(이름은 그대로라 오류 기록이 읽혀요). 없으면 그대로 내보내요.
#  찾는 곳: 환경 변수 ESBUILD, live-chart/node_modules, 한 단계 위 node_modules, PATH. NO_MINIFY=1 이면 끄기
def find_esbuild():
    for p in (os.environ.get('ESBUILD'), os.path.join(ROOT, 'node_modules', '.bin', 'esbuild'), os.path.join(ROOT, '..', 'node_modules', '.bin', 'esbuild'), shutil.which('esbuild')):
        if p and os.path.isfile(p) and os.access(p, os.X_OK): return p
ESB = None if os.environ.get('NO_MINIFY') else find_esbuild()
mini_used = [0, 0]
def mini(data, loader):
    if not ESB: return data
    args = [ESB, '--loader=' + loader, '--charset=utf8', '--log-level=error'] + (['--minify'] if loader == 'css' else ['--minify-whitespace', '--minify-syntax'])
    try:
        r = subprocess.run(args, input=data, capture_output=True, timeout=180)
        if r.returncode == 0 and r.stdout: mini_used[0] += len(data); mini_used[1] += len(r.stdout); return r.stdout
        print('압축 건너뜀:', r.stderr.decode('utf-8', 'replace')[:300])
    except Exception as e: print('압축 건너뜀:', e)
    return data
shutil.rmtree(DIST, ignore_errors=True)
for d in ('js', 'css', 'lib'): os.makedirs(os.path.join(DIST, d))
assets = []
# 차트 라이브러리 5.0.9 안의 잘못 하나를 고쳐서 내보내요 (원본 lib/ 파일은 그대로 둬요).
#  줄이 하나뿐일 때 같은 시간의 봉을 다시 넣으면 라이브러리가 옛 시간 목록을 계속 들고 있어요. 그 뒤 지표를 더하고 과거 봉을 붙이면
#  봉의 자리를 잃어버려 "Value is null"이 나면서 차트가 멈춰요. 라이브러리를 새 판으로 바꾸면 아래 줄을 못 찾아 빌드가 멈추니, 그때 아직 필요한지 다시 보세요
LIB_FIX = {'lib/lightweight-charts-5.0.9.js': [
    (b'if(-1===i&&this.Ww.length!==t.length&&(i=Math.min(this.Ww.length,t.length)),-1===i)return-1;',
     b'if(-1===i&&this.Ww.length!==t.length&&(i=Math.min(this.Ww.length,t.length)),-1===i)return this.Ww=t,-1;'),
    (b' * Licensed under Apache License 2.0 https://www.apache.org/licenses/LICENSE-2.0\n */',
     b' * Licensed under Apache License 2.0 https://www.apache.org/licenses/LICENSE-2.0\n *\n * Modified for this site: the data layer keeps its time points in sync when setData() gets the same times again.\n */')]}
def lib_fix(p, c):
    for old, new in LIB_FIX.get(p, ()):
        if c.count(old) != 1: sys.exit(f'빌드 실패: {p}에서 고칠 자리를 찾지 못했어요 ({c.count(old)}곳)')
        c = c.replace(old, new)
    return c
def put(rel, data):
    open(os.path.join(DIST, rel), 'wb').write(data); v = h(data); assets.append(f'{rel}?v={v}'); return f'{rel}?v={v}'
# 페이지에서 돌 수 있는 코드를 정해 두는 규칙(콘텐츠 보안 정책). 사이트의 파일과, 페이지에 바로 적힌 스크립트(내용의 해시)만 돌아요.
#  그래서 뉴스 제목 · X 글 · 가져온 설정에 코드가 섞여 들어와도 브라우저가 돌리지 않아요. onclick="…" 같은 속성도 막히니 js에서 걸어 주세요 (남아 있으면 빌드가 멈춰요).
#  모양(style)은 곳곳에서 속성으로 넣어서 열어 두고, 연결은 거래소 여러 곳과 내 서버(주소를 직접 적어요) 때문에 https · wss 를 열어 둬요
CSP = ("default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", "font-src https://fonts.gstatic.com",
       "img-src 'self' data: blob: https:", "connect-src 'self' https: wss:", "object-src 'none'", "frame-src 'none'", "base-uri 'none'", "form-action 'none'")
HANDLER = re.compile(r'''<[a-zA-Z][^<>]*\son[a-z]+\s*=\s*["']''')
def csp(s, src):
    if s.count('__CSP__') != 1: sys.exit(f'빌드 실패: {src}에 콘텐츠 보안 정책 자리(__CSP__)가 {s.count("__CSP__")}곳이에요')
    own = ' '.join("'sha256-" + base64.b64encode(hashlib.sha256(c.encode('utf-8')).digest()).decode() + "'" for c in re.findall(r'<script>(.*?)</script>', s, flags=re.S))
    return s.replace('__CSP__', '; '.join(d + (' ' + own if own and d.startswith('script-src') else '') for d in CSP))
for f in ['index.src.html', 'news.src.html', 'scalp.src.html'] + ['js/' + x for x in sorted(os.listdir('js')) if x.endswith('.js')]:
    bad = HANDLER.search(open(f, encoding='utf-8').read())
    if bad: sys.exit(f'빌드 실패: {f}의 태그 안에 코드가 있어요 (콘텐츠 보안 정책이 막아요). js에서 걸어 주세요: {bad.group(0)[-120:]}')
def build(src, out):
    s = open(src, encoding='utf-8').read(); name = out.split('.')[0]
    def js(m):
        p = m.group(1); c = mini(open(p, 'rb').read(), 'js'); return f'<script src="{put(p, c)}"></script>'
    # 나란히 붙어 있는 js 여러 개는 한 파일로 묶어요 (요청 수가 줄어 첫 화면이 빨라져요). 파일마다 줄을 바꿔 ;로 끊어 붙여요
    def bundle(m):
        files = re.findall(r'<script src="(js/[A-Za-z0-9_\-]+\.js)"></script>', m.group(0))
        if len(files) < 3: return m.group(0)
        code = mini('\n;\n'.join('/* ' + f + ' */\n' + open(f, encoding='utf-8').read() for f in files).encode('utf-8'), 'js')
        return f'<script src="{put("js/" + name + ".bundle.js", code)}"></script>'
    # 업데이트 내역은 따로 두고 주소(?v=해시)와 최신 날짜만 넣어요 (창을 열 때 불러와요)
    if '__CL_URL__' in s:
        cl = open('js/changelog.js', 'rb').read(); d = re.search(rb"d:'(\d{4}-\d{2}-\d{2})'", cl)
        s = s.replace('__CL_URL__', put('js/changelog.js', mini(cl, 'js'))).replace('__CL_D__', d.group(1).decode() if d else '')
    s = re.sub(r'(?:<script src="js/[A-Za-z0-9_\-]+\.js"></script>\s*){3,}', bundle, s)
    s = re.sub(r'<script src="(js/[A-Za-z0-9_\-]+\.js)"></script>', js, s)
    left = re.findall(r'<script src="(js/[^"?]+)"></script>', s)
    if left: sys.exit('빌드 실패: 처리 못 한 스크립트 ' + ', '.join(left))
    blocks = re.findall(r'<style>(.*?)</style>', s, flags=re.S)
    if blocks:
        css = mini('\n'.join(blocks).encode('utf-8'), 'css'); first = [True]
        def st(m):
            if first[0]: first[0] = False; return f'<link rel="stylesheet" href="{put("css/" + name + ".css", css)}">'
            return ''
        s = re.sub(r'<style>.*?</style>', st, s, flags=re.S)
    def lib(m):
        p = m.group(1); c = lib_fix(p, open(p, 'rb').read()); open(os.path.join(DIST, p), 'wb').write(c); assets.append(f'{p}?v={h(c)}'); return f'<script src="{p}?v={h(c)}"></script>'
    s = re.sub(r'<script src="(lib/[^"?]+)"></script>', lib, s)
    s = csp(s, src)
    open(os.path.join(DIST, out), 'w', encoding='utf-8').write(s); print(f'{out}: {len(s.encode("utf-8"))//1024}KB')
build('index.src.html', 'index.html'); build('scalp.src.html', 'scalp.html'); build('news.src.html', 'news.html')
for f in os.listdir('.'):
    if f.endswith('.png') or f == 'manifest.webmanifest': shutil.copy(f, DIST)
# 필요할 때만 불러오는 lib(예: QR)는 압축해서 따로 둬요
for f in sorted(os.listdir('lib')):
    if f.endswith('.js') and not os.path.exists(os.path.join(DIST, 'lib', f)): put('lib/' + f, mini(open('lib/' + f, 'rb').read(), 'js'))
if os.path.isdir('worker'): shutil.copytree('worker', os.path.join(DIST, 'worker'))
# 스캐너 규칙 성적(tools/rules.js가 만든 파일). 새로 계산한 것을 못 받을 때 쓰는 사본이에요
if os.path.isdir('data'): shutil.copytree('data', os.path.join(DIST, 'data'))
sw = open('sw.src.js', encoding='utf-8').read().replace('__VER__', h('|'.join(sorted(set(assets))).encode()))
open(os.path.join(DIST, 'sw.js'), 'w', encoding='utf-8').write(sw)
print('압축:', f'esbuild ({mini_used[0]//1024}KB → {mini_used[1]//1024}KB)' if ESB and mini_used[0] else '없음 (esbuild를 찾지 못했어요)')
print('files:', len(set(assets)), 'total', sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(DIST) for f in fs)//1024, 'KB')
