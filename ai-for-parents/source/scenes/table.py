from lib import *
TEX='/tmp/claude-0/s/810218375929/scratchpad/film/tex/'
X=lambda y:(y-2024.2)*5.4
D=[(2024.2,240),(2025.15,3600),(2025.88,19200),(2026.35,43200),(2026.87,97200)]
def screen(name,img,w,h,m0=None,st=2.2):
    m,t,p=mat(name,Roughness=.06,Coat_Weight=1.0,Coat_Roughness=.03,Base_Color=(.004,.004,.005)); i=t.nodes.new('ShaderNodeTexImage'); i.image=bpy.data.images.load(TEX+img); t.links.new(i.outputs[0],p.inputs['Emission Color']); p.inputs['Emission Strength'].default_value=st
    o=mesh(name,[(-w/2,-h/2,0),(w/2,-h/2,0),(w/2,h/2,0),(-w/2,h/2,0)],[(0,1,2,3)],m); u=o.data.uv_layers.new(); 
    for k,c in enumerate([(0,0),(1,0),(1,1),(0,1)]): u.data[k].uv=c
    return o
def par(kids,loc,rot=(0,0,0),sc=1):
    e=link(bpy.data.objects.new('e',None)); 
    for k in kids: k.parent=e
    e.location=loc; e.rotation_euler=rot; e.scale=(sc,)*3; return e
def phone(img,loc,rot,home=True,sc=1):
    bl,_,_=mat('gl',Base_Color=(.003,.003,.004),Roughness=.05,Coat_Weight=1.0); st,_,_=mat('st',Base_Color=(.75,.75,.77),Metallic=1.0,Roughness=.18)
    k=[box('body',(.62,1.15,.11),(0,0,0),st,.05,6),box('face',(.585,1.115,.02),(0,0,.052),bl,.008,3)]
    s=screen('s'+img,img,.52,.52*1140/640*(.86 if home else 1.0)); s.location=(0,.02 if home else 0,.0635); k.append(s)
    if home: b=lathe('home',[(0,.0),(.04,.0),(.046,.003),(.05,.001)],(0,-.485,.0625),bl,40); k.append(b)
    return par(k,loc,rot,sc)
def go(loc,rot):
    kw,t,p=mat('kaya',Roughness=.42,Coat_Weight=.15); N=t.nodes.new;L=t.links.new
    tc=N('ShaderNodeTexCoord'); mp=N('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(1,.05,1); mp.inputs['Location'].default_value=(.5,0,2.4); L(tc.outputs['Object'],mp.inputs[0])
    ln_=N('ShaderNodeVectorMath'); ln_.operation='LENGTH'; L(mp.outputs[0],ln_.inputs[0]); wb=N('ShaderNodeTexNoise'); wb.inputs['Scale'].default_value=1.1; wb.inputs['Detail'].default_value=2; L(mp.outputs[0],wb.inputs['Vector']); ad=N('ShaderNodeMath'); ad.operation='MULTIPLY_ADD'; ad.inputs[1].default_value=.22; L(wb.outputs[0],ad.inputs[0]); L(ln_.outputs['Value'],ad.inputs[2])
    cx=N('ShaderNodeCombineXYZ'); ml_=N('ShaderNodeMath'); ml_.operation='MULTIPLY'; ml_.inputs[1].default_value=15; L(ad.outputs[0],ml_.inputs[0]); L(ml_.outputs[0],cx.inputs[0])  # 年轮：绕树心一圈圈，端面是弧线，顶面是直纹
    n=N('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=2; n.inputs['Detail'].default_value=5; L(cx.outputs[0],n.inputs['Vector']); cr=N('ShaderNodeValToRGB'); e=cr.color_ramp.elements; e[0].position=.3; e[0].color=(.42,.19,.065,1); e[1].position=.72; e[1].color=(.66,.42,.19,1); L(n.outputs[0],cr.inputs[0]); L(cr.outputs[0],p.inputs['Base Color'])
    b=box('board',(4.2,4.5,1.0),(0,0,.5),kw,.03)
    ln,t,p=mat('line',Roughness=.45); i=t.nodes.new('ShaderNodeTexImage'); i.image=bpy.data.images.load(TEX+'go.png'); i.image.colorspace_settings.name='Non-Color'; tr=t.nodes.new('ShaderNodeBsdfTransparent'); mx=t.nodes.new('ShaderNodeMixShader'); p.inputs['Base Color'].default_value=(.01,.006,.004,1); t.links.new(i.outputs[0],mx.inputs[0]); t.links.new(p.outputs[0],mx.inputs[1]); t.links.new(tr.outputs[0],mx.inputs[2]); t.links.new(mx.outputs[0],t.nodes['Material Output'].inputs[0])
    g=mesh('lines',[(-2.05,-2.2,1.002),(2.05,-2.2,1.002),(2.05,2.2,1.002),(-2.05,2.2,1.002)],[(0,1,2,3)],ln); u=g.data.uv_layers.new(); [setattr(u.data[k],'uv',c) for k,c in enumerate([(0,0),(1,0),(1,1),(0,1)])]
    bk,_,_=mat('slate',Base_Color=(.008,.008,.009),Roughness=.32,Coat_Weight=.1); wh,_,_=mat('shell',Base_Color=(.86,.84,.79),Roughness=.16,Coat_Weight=.6,Subsurface_Weight=.3,Subsurface_Scale=.05)
    r=random.Random(12); occ={}; m=110/2048
    P=lambda i,j:((m+(1-2*m)*i/18-.5)*4.1,(m+(1-2*m)*j/18-.5)*4.4)
    k=[b,g]; cur=[(3,15,0),(15,15,1),(15,3,0),(3,3,1),(5,16,1),(16,13,0),(13,2,0),(2,5,0)]
    seq=list(cur); heads=[(a,b) for a,b,_ in cur]
    while len(seq)<96:
        a,b=r.choice(heads[-14:]+heads[:4]); a+=r.choice([-2,-1,-1,0,1,1,2]); b+=r.choice([-2,-1,-1,0,1,1,2])
        if 1<=a<=17 and 1<=b<=17 and (a,b) not in [(x,y) for x,y,_ in seq]: seq.append((a,b,len(seq)%2)); heads.append((a,b))
    me=None
    for n,(a,b,c) in enumerate(seq):
        x,y=P(a,b); s=sphere('stone',.112,(x+r.gauss(0,.006),y+r.gauss(0,.006),1.002+.046),wh if c else bk,(1,1,.42),28); k.append(s)
    bw,_,_=mat('bowl',Base_Color=(.10,.03,.014),Roughness=.25,Coat_Weight=.6)
    for q,(x,y,mm) in enumerate([(3.0,-1.1,bk),(3.0,1.1,wh)]):
        k.append(lathe('bw',[(0,.03),(.42,.03),(.62,.16),(.72,.4),(.66,.66),(.56,.72),(.53,.70),(.60,.62),(.64,.42),(.54,.2),(0,.12)],(x,y,0),bw))
        for z in range(70): a=r.random()*6.28; q2=.52*math.sqrt(r.random()); k.append(sphere('st',.112,(x+q2*math.cos(a),y+q2*math.sin(a),.50+.12*r.random()),mm,(1,1,.42),20)); k[-1].rotation_euler=(r.gauss(0,.35),r.gauss(0,.35),0)
    return par(k,loc,rot)
def ribbon(loc,sc=1):
    m,t,p=mat('prot',Roughness=.12,Coat_Weight=1.0,Subsurface_Weight=.35,Subsurface_Scale=.12); at=t.nodes.new('ShaderNodeVertexColor'); at.layer_name='c'; t.links.new(at.outputs[0],p.inputs['Base Color'])
    r=np.random.RandomState(5); cp=[]; # 主链：螺旋段 + 折叠段 + 环
    hel=[((-.9,-.4,.6),(-.5,.3,2.3)),((.1,.6,2.4),(.5,-.2,.6)),((.95,-.5,.8),(.6,.5,2.2)),((-.1,-.75,2.35),(-1.0,-.6,1.5)),((-.3,.75,.7),(.7,.85,1.2))]
    pts=[];kind=[]
    def loop(a,b,u,v,n=26):
        for i in range(n):
            s=i/n; h=((2*s**3-3*s**2+1)*a+(s**3-2*s**2+s)*u+(-2*s**3+3*s**2)*b+(s**3-s**2)*v); pts.append(h);kind.append(0)
    prev=None
    for a,b in hel:
        a,b=np.array(a),np.array(b); ax=(b-a); L=np.linalg.norm(ax); ax/=L; u=np.cross(ax,(.3,.9,.2)); u/=np.linalg.norm(u); v=np.cross(ax,u); n=int(L*62); H=[]
        for i in range(n+1): q=i/n*L/.36*2*np.pi; H.append(a+ax*L*i/n+.21*(u*np.cos(q)+v*np.sin(q)))
        if prev is not None: loop(prev[0],H[0],prev[1]*2.2,(H[1]-H[0])/np.linalg.norm(H[1]-H[0])*2.2)
        for h in H: pts.append(h);kind.append(1)
        prev=(H[-1],(H[-1]-H[-2])/np.linalg.norm(H[-1]-H[-2])); axs=ax
    pts=np.array(pts);kind=np.array(kind,float); kind=np.convolve(np.pad(kind,6,'edge'),np.ones(13)/13,'valid'); n=len(pts); T=np.gradient(pts,axis=0); T/=np.linalg.norm(T,axis=1)[:,None]
    # 参考方向：沿螺旋轴
    ref=np.gradient(np.stack([np.convolve(np.pad(pts[:,k],23,'edge'),np.ones(47)/47,'valid') for k in range(3)],1),axis=0); ref/=np.linalg.norm(ref,axis=1)[:,None]+1e-9
    V=[];F=[];C=[];S=14; last=None
    for i in range(n):
        B=ref[i]-T[i]*ref[i].dot(T[i]); 
        if np.linalg.norm(B)<.15: B=last if last is not None else np.array([0,0,1.])
        B/=np.linalg.norm(B)
        if last is not None: B=last*.75+B*.25*np.sign(B.dot(last) or 1); B-=T[i]*B.dot(T[i]); B/=np.linalg.norm(B)
        last=B; Q=np.cross(T[i],B); w=.035+.095*kind[i]; th=.035-.012*kind[i]; f=i/n
        col=np.array([.05,.25,.75])*(1-f)+np.array([.95,.45,.10])*f; col=col*(1-.6*(1-abs(2*f-1)))+np.array([.10,.75,.60])*.6*(1-abs(2*f-1))
        for j in range(S): q=2*np.pi*j/S; V.append(pts[i]+B*np.cos(q)*w+Q*np.sin(q)*th); C.append((*col,1))
    for i in range(n-1):
        for j in range(S): F.append((i*S+j,i*S+(j+1)%S,(i+1)*S+(j+1)%S,(i+1)*S+j))
    o=mesh('protein',V,F,m); a=o.data.color_attributes.new('c','FLOAT_COLOR','POINT'); a.data.foreach_set('color',np.array(C,np.float32).ravel())
    br,_,_=mat('brass',Base_Color=(.80,.52,.20),Metallic=1.0,Roughness=.22); k=[o,lathe('pin',[(.018,0),(.018,1.2)],(0,0,.05),br,16),lathe('base',[(0,.14),(.62,.14),(.68,.11),(.70,0)],(0,0,0),br)]
    return par(k,loc,(0,0,.3),sc)
def laptop(loc,rot):
    al,_,_=mat('alu',Base_Color=(.42,.43,.45),Metallic=1.0,Roughness=.33); ky,_,_=mat('key',Base_Color=(.012,.012,.014),Roughness=.5); k=[box('lb',(3.1,2.15,.09),(0,0,.045),al,.035)]
    for r_ in range(5):
        for c in range(14): k.append(box('k',(.175,.165,.03),(-1.30+c*.2,.86-r_*.195,.095),ky,.018,2))
    k.append(box('sp',(1.1,.165,.03),(-.1,.86-5*.195,.095),ky,.018,2)); k.append(box('pad',(1.05,.68,.008),(0,-.62,.09),al,.03))
    s=screen('lap','l22.png',2.92,1.86,st=2.0); q=s.data.materials[0].node_tree.nodes['Principled BSDF']; q.inputs['Coat Weight'].default_value=0; q.inputs['Specular IOR Level'].default_value=.12; q.inputs['Roughness'].default_value=.3; s.location=(0,0,.032); lid=par([box('lid',(3.1,2.05,.05),(0,0,0),al,.03),box('bz',(3.02,1.97,.012),(0,0,.024),ky,.01),s],(0,1.10+.34,1.03),(math.radians(72),0,0)); k.append(lid)
    return par(k,loc,rot)
def years():
    br,_,_=mat('brass2',Base_Color=(.86,.58,.24),Metallic=1.0,Roughness=.25); f=bpy.data.fonts.load('/tmp/claude-0/s/810218375929/scratchpad/film/f/serif.ttf')
    for y in range(2007,2028):
        box('tick',(.03,1.0,.012),(X(y),-2.95,.004),br,.003,2)
        c=bpy.data.curves.new('y','FONT'); c.body=str(y); c.font=f; c.size=.62; c.extrude=.006; c.align_x='LEFT'; o=link(bpy.data.objects.new('y',c)); o.location=(X(y)+.12,-3.42,.006); c.materials.append(br)
        for q in range(1,12): box('t',(.014,.26,.010),(X(y+q/12),-3.32,.003),br)
    box('rail',(X(2028)-X(2006.6),.022,.010),((X(2028)+X(2006.6))/2,-3.45,.003),br)
def build(rice=True,obj=True):
    s=reset(); W=wood(); R=rice_mat(); G=grains_col(R); box('table',(150,8.6,.6),(-40,0.4,-.3),W,.08); years()
    if obj:
        phone('p07.png',(X(2007.02),-1.3,.42),(.62,0,.10),sc=1.7); phone('p11.png',(X(2011.05),-1.3,.42),(.62,0,-.12),False,sc=1.7); go((X(2016.2),.2,0),(0,0,.16)); ribbon((X(2020.9),-.3,0),1.05); laptop((X(2022.91),-.2,0),(0,0,.10))
        cr,_,_=mat('rest',Base_Color=(.02,.02,.022),Roughness=.4)
        for y in(2007.02,2011.05): box('r',(.5,.10,.72),(X(y),-.72,.34),cr,.03,rot=(-.35,0,.1 if y<2010 else -.12))
    for k,(y,n) in enumerate(D):
        P,E=heap(n,k+1)
        if n>30000: q=np.arange(n)>n*.5; P,E=P[q],E[q]
        P[:,0]+=X(y); scatter('h%d'%k,P,E,G,seed=k)
    for y,p in [(2007.02,420),(2011.05,420),(2016.2,1000),(2020.9,900),(2022.91,520)]:
        area('k%d'%y,(X(y)+3,1.5,6.5),(X(y),0,.4),1.8,p,(1,.70,.40)); area('f%d'%y,(X(y)-4,-6,4),(X(y),0,.4),4,p*.12,(.5,.68,1)); area('r%d'%y,(X(y)-2,6,3),(X(y),0,.6),2.5,p*.35,(1,.62,.32))
    for x,p in [(1,500),(6,700),(12,1100)]: area('rk',(x+2.5,2.2,6.5),(x,0,.3),2.0,p,(1,.70,.40)); area('rf',(x-3,-7,4),(x,0,.4),4,p*.16,(.5,.68,1))
    r=random.Random(4); pal=[emis('e%d'%i,c,s) for i,(c,s) in enumerate([((1,.5,.16),12),((1,.68,.35),16),((1,.14,.05),9),((.4,.62,1),9)])]
    for i in range(330): sphere('b',r.uniform(.12,.26),(r.uniform(-125,55),r.uniform(26,46),r.uniform(-4,17)),r.choice(pal),seg=12)
    return camera(50,.24)
# 停留点：机位、目标、焦点
def st(y,dx,dy,dz,tx=0,ty=0,tz=.5,fx=0,fy=0,fz=.5,lens=50,f=.24): x=X(y); return ((x+dx,dy,dz),(x+tx,ty,tz),(x+fx,fy,fz),lens,f)
STOPS=dict(p07=st(2007.02,-1.5,-7.3,3.5,tx=1.15,ty=-1.6,tz=.30,fy=-1.3,lens=44),p11=st(2011.05,-1.5,-7.3,3.5,tx=1.15,ty=-1.6,tz=.30,fy=-1.3,lens=44),go=st(2016.2,-3.2,-8.6,4.3,tx=1.7,tz=.35,ty=-.9,fx=-.6,fy=-1.4,fz=1.05),
 prot=st(2020.9,-2.0,-8.6,2.2,tx=1.5,tz=1.0,fz=1.6,fy=-.5),lap=st(2022.91,-2.6,-8.8,3.2,tx=1.5,tz=.55,ty=-.6,fy=0.6,fz=1.0),
 r0=st(2024.2,-1.1,-3.6,1.5,tx=.55,tz=.15,fy=-.1,fz=.12,f=.16),r1=st(2025.15,-1.5,-4.6,1.7,tx=.7,tz=.28,fy=-.3,fz=.25,f=.18),r2=st(2025.88,-1.9,-5.4,1.9,tx=.8,tz=.42,fy=-.6,fz=.35,f=.2),r3=st(2026.35,-2.2,-6.2,2.0,tx=.9,tz=.5,fy=-.8,fz=.45,f=.2),r4=st(2026.87,-2.4,-7.4,2.0,tx=1.1,tz=.75,fy=-1.0,fz=.6,f=.22),
 wide=((16.5,-8.5,2.6),(8.95,1.2,1.62),(13.6,-1.2,.7),29,.12))
ORDER=['p07','p11','go','prot','lap','r0','r1','r2','r3','r4','wide']; DUR=[38,40,40,32,32,24,24,24,24,30]
CUT=[1]; [CUT.append(CUT[-1]+d) for d in DUR]     # 停留点所在帧
def fly(c):
    for i,d in enumerate(DUR):
        A,B=STOPS[ORDER[i]],STOPS[ORDER[i+1]]; far=i<5
        for f in range(0,d+(1 if i==len(DUR)-1 else 0)):
            u=f/d; e=u*u*u*(u*(6*u-15)+10); h=math.sin(math.pi*e)
            mix=lambda p,q:[a+(b-a)*e for a,b in zip(p,q)]
            l,t,fo=mix(A[0],B[0]),mix(A[1],B[1]),mix(A[2],B[2])
            if far: l[1]-=.9*h; l[2]+=.35*h; t[1]-=1.4*h; fo[1]-=1.2*h
            shot(c,CUT[i]+f,l,t,fo,A[3]+(B[3]-A[3])*e,A[4]+(B[4]-A[4])*e)
if __name__=='__main__':
    c=build(); a=sys.argv; fly(c)
    if a[1]=='stops':
        for n in a[2].split(','): render((a[6] if len(a)>6 else '../st/')+'%s.%s'%(n,a[5]),int(a[3]),int(a[3])*9//16,int(a[4]),None) if not bpy.context.scene.frame_set(CUT[ORDER.index(n)]) else 0
    else:
        x,y=map(int,a[1].split('-')); render('../fr/t%04d.jpg',int(a[2]),int(a[2])*9//16,int(a[3]),list(range(x,y+1)),mb=True)
