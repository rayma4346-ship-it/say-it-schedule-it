import re,base64,subprocess,os,sys,glob,io,html as H
sys.argv0=0
B='/tmp/claude-0/s/810218375929/scratchpad/';src=open(B+'tools/build.py',encoding='utf8').read()
exec(src[src.index('def grab'):src.index("ff=''")].replace('\t','    '),globals()) if False else None
import urllib.parse,hashlib
ns={'subprocess':subprocess,'re':re,'os':os,'base64':base64,'hashlib':hashlib,'urllib':urllib,'B':B}; exec(src[src.index('def grab'):src.index("ff=''")],ns); grab=ns['grab']
from PIL import Image
R=lambda f:open(B+'src2/'+f,encoding='utf8').read(); css,data,js=R('style.css'),R('data.js'),R('main.js')
F=B+'film/'; ST={'open':'open211','dna':'dna061','hand':'hand061','moon':'moon061','fusion':'fusion061','room':'room084','end':'end001'}
b64=lambda b:base64.b64encode(b).decode(); imgs='';sizes=0
for k in dict.fromkeys(re.findall(r"still:'(\w+)'",data)):
    p=F+'st/'+ST.get(k,k)+'.jpg'
    if not os.path.exists(p): p=(glob.glob(F+'o/b_%s.jpg'%k) or sorted(glob.glob(F+'o/%s0*.jpg'%{'open':'a205','dna':'d061','hand':'h031','moon':'m061','fusion':'f061','room':'r084','end':'e2001'}.get(k,'zz')[:1]) or glob.glob(F+'o/s.jpg')))[-1]
    im=Image.open(p).convert('RGB'); o=io.BytesIO(); im.save(o,'WEBP',quality=84,method=6); sizes+=len(o.getvalue()); imgs+=f'<img id="s-{k}" alt="" src="data:image/webp;base64,{b64(o.getvalue())}">\n'
vids='';vs=0
for k in dict.fromkeys(re.findall(r"clip:'(\w+)'",data)):
    p=F+os.environ.get('VD','vd')+'/%s.mp4'%k
    if os.path.exists(p): b=open(p,'rb').read(); vs+=len(b); vids+=f'<script type="text/plain" id="v-{k}">{b64(b)}</script>\n'
allc=sorted(set(c for c in data+js+'来源全屏继续' if ord(c)>0x2000 or 0x20<ord(c)<0x7f)); ff=''
for name,fam,w in(('SerifCN','Noto+Serif+SC','900'),('SansCN','Noto+Sans+SC','400'),('SansCN','Noto+Sans+SC','700')):
    for b,r in grab(fam,w,allc): ff+=f'@font-face{{font-family:{name};font-weight:{w};font-display:block;src:url(data:font/woff2;base64,{b}) format("woff2");unicode-range:{r}}}\n'
out=f'''<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>AI 走到哪一步了</title>
<meta name="claude:search" content="给爸爸妈妈看的全屏中文互动短片，讲 AI 进步有多快。写实的三维画面：一粒米在桌上不断翻倍，一张长桌当时间线，从第一台 iPhone 走到今天，米堆越来越大，直到铺满客厅，再看 2030 年代可能出现的事。用滚轮或方向键一幕一幕往下看，最后列出来源。">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
{css}</style></head><body>
<div id="film">
{imgs}<video muted playsinline preload="auto"></video><video muted playsinline preload="auto"></video><div id="veil"></div></div>
<div id="side"></div><div id="foot"></div><div id="edge" style="position:fixed;inset:0"></div><canvas id="dust"></canvas>
<div id="num" aria-hidden="true"><b></b><span></span></div>
<main id="txt"></main>
<p class="src"></p>
<button id="nx" type="button" aria-label="继续">↓</button>
<div id="bar"><button id="rf" type="button">来源</button><button id="fs" type="button">全屏</button></div><div id="pg"></div>
<style>#side{{position:fixed;inset:0}}
{ff}</style>
{vids}<script id="app">{{
{data}
{js}
}}</script>
</body></html>'''
P='/home/user/say-it-schedule-it/ai-for-parents/index.html' if '--final' in sys.argv else B+'film/'+os.environ.get('OUT','page.html')
open(P,'w',encoding='utf8').write(out); print(P,len(out)//1024,'KB; stills',sizes//1024,'video',vs//1024,'chars',len(allc))
