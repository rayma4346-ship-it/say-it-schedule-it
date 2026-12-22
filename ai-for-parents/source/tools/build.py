import re,base64,subprocess,urllib.parse,urllib.request,os,hashlib,ssl
B='/tmp/claude-0/s/810218375929/scratchpad/';S=B+'src/';rd=lambda f:open(S+f,encoding='utf8').read()
body,css,js=rd('body.html'),rd('style.css'),rd('data.js')+rd('main.js')
for n in('sailor','face_old','face_new','text_old','text_new','food_old','food_new'):
    body=body.replace('{{%s}}'%n,'data:image/webp;base64,'+base64.b64encode(open(B+f'img/f/{n}.webp','rb').read()).decode())
raw=re.sub(r'data:image[^"]*','',rd('body.html'))+rd('data.js')+rd('main.js')
allc=sorted(set(c for c in raw if ord(c)>0x2000 or 0x20<ord(c)<0x7f))
def grab(fam,w,chars):
    out=[]
    for i in range(0,len(chars),220):
        t=''.join(chars[i:i+220]);key=B+'fonts/'+hashlib.md5((fam+w+t).encode()).hexdigest()
        if not os.path.exists(key):
            os.makedirs(B+'fonts',exist_ok=True)
            u=f'https://fonts.googleapis.com/css2?family={fam}:wght@{w}&text='+urllib.parse.quote(t)
            c=subprocess.run(['curl','-s','-A','Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/130 Safari/537.36',u],capture_output=True,text=True).stdout
            m=re.search(r'url\((https:[^)]+)\)',c); assert m and 'woff2' in c,c[:300]
            subprocess.run(['curl','-s','-o',key,m[1]],check=True)
        rng=','.join('U+%X'%ord(x) for x in chars[i:i+220])
        out.append((base64.b64encode(open(key,'rb').read()).decode(),rng))
    return out
ff=''
for name,fam,w in(('SerifCN','Noto+Serif+SC','900'),('SansCN','Noto+Sans+SC','400'),('SansCN','Noto+Sans+SC','700')):
    for b,r in grab(fam,w,allc): ff+=f'@font-face{{font-family:{name};font-weight:{w};font-display:block;src:url(data:font/woff2;base64,{b}) format("woff2");unicode-range:{r}}}\n'
html=f'''<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>AI 走到哪一步了</title>
<meta name="claude:search" content="给爸爸妈妈看的全屏中文网页，讲 AI 进步有多快。深色星空背景，用滚轮或方向键一屏一屏往下看：先猜后看、拖动滑块对比新旧 AI 作品、时间线、真实数据、各方预测、2030 年年龄计算、防诈骗提醒，最后列出来源。类似互动展览或滚动叙事页面。">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
{css}
</style></head><body>
{body}
<script id="app">{{
{js}
}}</script>
<style>
{ff}</style>
</body></html>'''
os.makedirs('/home/user/say-it-schedule-it/ai-for-parents',exist_ok=True)
open('/home/user/say-it-schedule-it/ai-for-parents/index.html','w',encoding='utf8').write(html);print(len(html)//1024,'KB',len(allc),'chars')
