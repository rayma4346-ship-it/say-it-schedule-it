# 把已渲染的帧编成短片：enc.py [h264|vp9]
import subprocess,os,sys
from concurrent.futures import ThreadPoolExecutor
F='/tmp/claude-0/s/810218375929/scratchpad/film/';vp=len(sys.argv)>1 and sys.argv[1]=='vp9'; out=F+('vt/' if vp else 'vd/'); os.makedirs(out,exist_ok=True)
CUT=[1];[CUT.append(CUT[-1]+d) for d in [38,40,40,32,32,24,24,24,24,30]]
J={'open':('a%04d.jpg',range(1,212),24)}
for i in range(10): J['t%d'%(i+1)]=('t%04d.jpg',range(CUT[i],CUT[i+1]+1),24)
J['room']=('r%04d.jpg',range(1,84,2),10)
for k in('dna','hand','moon','fusion'): J[k]=(k+'%04d.jpg',range(1,62,3),8)
def go(k):
    p,r,fps=J[k]; fr=[F+'fr/'+p%i for i in r]; miss=[f for f in fr if not os.path.exists(f)]
    if miss: return f'{k}: 缺 {len(miss)}/{len(fr)} 帧'
    l=out+k+'.txt'; open(l,'w').write(''.join(f"file '{f}'\nduration {1/fps:.6f}\n" for f in fr))
    vf=('minterpolate=fps=24:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1,' if fps<24 else '')+'scale=1280:720:flags=lanczos,format=yuv420p'
    c=['-c:v','libvpx-vp9','-crf','34','-b:v','0','-cpu-used','5'] if vp else ['-c:v','libx264','-preset','slow','-crf','21','-g','24','-movflags','+faststart']
    q=subprocess.run(['ffmpeg','-y','-loglevel','error','-r',str(fps),'-f','concat','-safe','0','-i',l,'-vf',vf,'-an',*c,out+k+('.webm' if vp else '.mp4')],capture_output=True,text=True)
    os.remove(l); f=out+k+('.webm' if vp else '.mp4'); return f'{k}: {os.path.getsize(f)//1024} KB '+q.stderr[:200]
with ThreadPoolExecutor(2) as x: print('\n'.join(x.map(go,sys.argv[2:] or J)))
