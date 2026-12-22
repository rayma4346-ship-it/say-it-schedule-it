from lib import *
FPS=24; NK=17
T=[.9]; 
for k in range(NK): T.append(T[-1]+max(.29,.80*.875**k))
# T[k] = 数到 2^k 的时刻
if __name__=='__main__':
    s=reset(); W=wood(); R=rice_mat(); G=grains_col(R,True); 
    box('table',(70,24,.6),(0,4,-.3),W,.08)
    n=2**NK; P,E=heap(n,7); i=np.arange(1,n+1); k=np.ceil(np.log2(i)).astype(int); r=np.random.RandomState(3)
    iv=np.array([.0]+[T[a]-T[a-1] for a in range(1,NK+1)]); land=np.array(T)[k]+np.where(k>0,r.rand(n)*iv[np.minimum(k+0,NK)]*.8,0)
    scatter('rice',P,E,G,land=land)
    area('key',(5,1,7),(0,0,.4),2.2,1500,(1,.70,.40)); area('top',(-5,2,8),(0,0,0),4,300,(1,.80,.58)); area('fill',(-6,-8,4),(0,0,0),5,170,(.55,.70,1))
    q=random.Random(4)
    for j in range(80): sphere('b%d'%j,q.uniform(.10,.24),(q.uniform(-34,34),q.uniform(28,48),q.uniform(-3,17)),emis('e%d'%j,q.choice([(1,.5,.16),(1,.68,.35),(1,.14,.05),(.4,.62,1)]),q.uniform(5,20)),seg=12)
    c=camera(50,.2); end=int(T[-1]*FPS)+26
    for f in range(1,end+1,3):
        t=f/FPS; kk=np.interp(t,T,np.arange(NK+1)); S=CC*2**(kk/3); g=max(0,kk-1); D=.62+S*3.55*min(1,g/5+.3)
        e=min(1,max(0,(kk-9)/8)); az=-1.75+.35*t/T[-1]
        el=.62-.30*e
        tz=.02+S*(.20+.42*e); fz=S*.45*e
        loc=(D*math.cos(az)*math.cos(el),D*math.sin(az)*math.cos(el),max(.12,D*math.sin(el))); fo=np.array([math.cos(az),math.sin(az),0])*S*.62*min(1,g/4); fo[2]=.02+fz
        shot(c,f,loc,(0,0,tz),focus=tuple(fo),f=.17+.05*e)
    a=sys.argv; 
    if a[1]=='info': print(end,T)
    else: render(a[1],int(a[2]),int(a[3]),int(a[4]),[int(x) for x in a[5].split(',')] if ',' in a[5] or '-' not in a[5] else list(range(int(a[5].split('-')[0]),int(a[5].split('-')[1])+1)),mb=True)
