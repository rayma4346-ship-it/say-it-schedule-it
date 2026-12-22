from PIL import Image,ImageDraw,ImageFont,ImageFilter
import random,os
F=lambda n,s:ImageFont.truetype('/tmp/claude-0/s/810218375929/scratchpad/film/f/%s.ttf'%n,s)
O='/tmp/claude-0/s/810218375929/scratchpad/film/tex/'; os.makedirs(O,exist_ok=True)
W,H=640,1140
def base(c1,c2):
    im=Image.new('RGB',(W,H)); 
    for y in range(H): ImageDraw.Draw(im).line([(0,y),(W,y)],fill=tuple(int(a+(b-a)*y/H) for a,b in zip(c1,c2)))
    return im
# 2007：图标桌面
im=base((8,14,26),(16,34,60)); d=ImageDraw.Draw(im); d.text((W/2,34),'上午 9:41',font=F('sans',30),fill='white',anchor='mm')
cols=[(82,196,96),(245,180,50),(70,140,240),(235,90,80),(150,110,230),(60,190,200),(240,130,60),(230,230,235),(90,100,120),(60,170,120),(220,80,140),(120,170,240),(245,205,80),(100,120,230),(200,90,70),(130,200,90)]
def icon(x,y,s,c,k):
    d.rounded_rectangle((x,y,x+s,y+s),s*.22,fill=c); d.rounded_rectangle((x,y,x+s,y+s*.5),s*.22,fill=tuple(min(255,int(v*1.18+14)) for v in c)); w='white' if sum(c)<640 else (60,70,90); m=s/2; q=s*.2
    [lambda:d.rounded_rectangle((x+m-q*1.3,y+m-q,x+m+q*1.3,y+m+q*.7),q*.6,fill=w),lambda:d.ellipse((x+m-q,y+m-q,x+m+q,y+m+q),outline=w,width=8),lambda:d.polygon([(x+m-q*.7,y+m-q),(x+m+q,y+m),(x+m-q*.7,y+m+q)],fill=w),lambda:[d.line((x+m-q,y+m+q*(j-1)*.7,x+m+q,y+m+q*(j-1)*.7),fill=w,width=8) for j in range(3)],lambda:d.rectangle((x+m-q,y+m-q*.7,x+m+q,y+m+q*.7),outline=w,width=8),lambda:d.polygon([(x+m,y+m-q*1.1),(x+m+q*1.1,y+m+q),(x+m-q*1.1,y+m+q)],fill=w)][k%6]()
for j in range(4):
    for i in range(4): icon(48+i*146,96+j*176,106,cols[(j*4+i)%16],j*4+i)
d.rectangle((0,H-210,W,H),fill=(40,52,72)); [icon(48+i*146,H-172,106,cols[[0,2,7,6][i]],i) for i in range(4)]; im.save(O+'p07.png')
# 2011：家人聊天
im=Image.new('RGB',(W,H),(226,228,232)); d=ImageDraw.Draw(im); d.rectangle((0,0,W,110),fill=(46,50,56)); d.text((W/2,62),'妈妈',font=F('sans',42),fill='white',anchor='mm')
y=160
for me,t in [(0,'到学校了吗？'),(1,'到了，妈'),(0,'吃饭了没有'),(1,'吃了吃了'),(0,'天冷，多穿点'),(1,'知道啦')]:
    f=F('sans',42);w=d.textlength(t,font=f)+56; x=W-120-w if me else 120; c=(152,224,100) if me else (255,255,255)
    d.rounded_rectangle((x,y,x+w,y+88),14,fill=c); d.polygon([(x+w-2,y+30),(x+w+16,y+44),(x+w-2,y+58)] if me else [(x+2,y+30),(x-16,y+44),(x+2,y+58)],fill=c); d.text((x+28,y+44),t,font=f,fill=(24,28,24),anchor='lm')
    ax=W-96 if me else 24; d.rounded_rectangle((ax,y+4,ax+76,y+80),10,fill=(90,150,210) if me else (230,130,110)); d.ellipse((ax+24,y+16,ax+52,y+44),fill='white'); d.pieslice((ax+10,y+46,ax+66,y+110),180,360,fill='white'); y+=140
d.rectangle((0,H-110,W,H),fill=(245,245,246)); d.rounded_rectangle((90,H-88,W-90,H-24),10,fill='white',outline=(200,200,200)); im.save(O+'p11.png')
# 2022：电脑上的聊天 AI
LW,LH=1600,1000; im=Image.new('RGB',(LW,LH),(20,22,27)); d=ImageDraw.Draw(im); d.rectangle((0,0,300,LH),fill=(12,13,17)); 
for i in range(7): d.rounded_rectangle((36,120+i*62,36+[190,150,210,170,120,200,160][i],136+i*62),8,fill=(48,52,62))
d.rounded_rectangle((820,130,1500,230),26,fill=(52,58,72)); d.text((860,180),'你好，你能帮我做什么？',font=F('sans',46),fill=(240,242,246),anchor='lm')
d.ellipse((380,310,444,374),fill=(70,190,160)); f=F('sans',46)
for i,t in enumerate(['你好！我可以陪你聊天、写信、','翻译、改作文，也能帮你想','今晚吃什么。你想从哪儿开始？']): d.text((480,342+i*82),t,font=f,fill=(236,238,242),anchor='lm')
d.rectangle((1110+0,480,1130,532),fill=(120,230,200)); d.rounded_rectangle((380,820,1500,920),50,outline=(80,88,104),width=3,fill=(28,31,38)); d.text((430,870),'给 AI 发消息……',font=F('sans',38),fill=(130,138,152),anchor='lm'); im.save(O+'l22.png')
# 围棋盘线
B=2048; im=Image.new('L',(B,B),255); d=ImageDraw.Draw(im); m=110; st=(B-2*m)/18
for i in range(19): p=m+i*st; w=7 if i in(0,18) else 4; d.line((m,p,B-m,p),fill=0,width=w); d.line((p,m,p,B-m),fill=0,width=w)
for i in(3,9,15):
    for j in(3,9,15): x,y=m+i*st,m+j*st; d.ellipse((x-13,y-13,x+13,y+13),fill=0)
im.save(O+'go.png')
# 福
im=Image.new('RGB',(1000,1000),(176,18,14)); d=ImageDraw.Draw(im); d.rectangle((40,40,960,960),outline=(226,170,60),width=10); im=im.rotate(0); t=Image.new('L',(1000,1000),0); ImageDraw.Draw(t).text((500,480),'福',font=F('serif',640),fill=255,anchor='mm'); t=t.rotate(45); im.paste((232,178,70),(0,0),t); im.save(O+'fu.png')
