from cap import *
import table as T
# 1 单位=10cm。房间 40×52×27
s=reset(); s.world.node_tree.nodes['Background'].inputs[0].default_value=(.02,.035,.07,1); s.cycles.max_bounces=5
W=wood('w',.9); R=rice_mat(); R.node_tree.nodes['Principled BSDF'].inputs['Subsurface Weight'].default_value=0; G=grains_col(R)
wl,_,_=mat('wall',Base_Color=(.62,.52,.40),Roughness=.85); fl=wood('floor',1.5); tr,_,_=mat('trim',Base_Color=(.60,.55,.47),Roughness=.5); wdk=wood('dw',.6)
RX,RY,RZ=22,30,27
box('floor',(2*RX,2*RY,.4),(0,0,-.2),fl); box('L',(.4,2*RY,RZ),(-RX-.2,0,RZ/2),wl); box('Rr',(.4,2*RY,RZ),(RX+.2,0,RZ/2),wl); box('ce',(2*RX,2*RY,.4),(0,0,RZ+.2),wl)
# 后墙开窗
wx0,wx1,wz0,wz1=-14,6,9,22
for x0,x1,z0,z1 in[(-RX,wx0,0,RZ),(wx1,RX,0,RZ),(wx0,wx1,0,wz0),(wx0,wx1,wz1,RZ)]: box('B',(x1-x0,.4,z1-z0),((x0+x1)/2,RY+.2,(z0+z1)/2),wl)
for x in (wx0,(wx0+wx1)/2-3.3,(wx0+wx1)/2+3.3,wx1): box('fr',(.5,.7,wz1-wz0+.5),(x,RY-.1,(wz0+wz1)/2),tr,.05)
for z in(wz0,wz1): box('fr',(wx1-wx0+.5,.9 if z==wz0 else .7,.5),((wx0+wx1)/2,RY-.1,z),tr,.05)
cu,_,_=mat('cur',Base_Color=(.42,.07,.045),Roughness=.8,Sheen_Weight=.4)
for x0,x1 in((-19,-13),(5,11)):
    V=[];F=[];n=90
    for i in range(n+1):
        x=x0+(x1-x0)*i/n; y=RY-1.3+.45*math.sin(i*.62)+.12*math.sin(i*1.9)
        for z in(1.2,24.4): V.append((x,y,z))
    for i in range(n): F.append((2*i,2*i+2,2*i+3,2*i+1))
    o=mesh('cur',V,F,cu); o.modifiers.new('s','SOLIDIFY').thickness=.06
capsule((-20,RY-1.3,24.6),(12,RY-1.3,24.6),.16,.16,wdk)
# 夜景
r=random.Random(5); pal=[emis('e%d'%i,c,s_) for i,(c,s_) in enumerate([((1,.55,.2),2.6),((1,.72,.42),3.4),((1,.2,.08),2),((.5,.7,1),2)])]; bd,_,_=mat('bd',Base_Color=(.01,.013,.02),Roughness=.9)
for i in range(26):
    x=-150+i*12+r.uniform(-3,3); y=r.uniform(190,260); h=r.uniform(10,62); w=r.uniform(8,14); box('bd',(w,8,h+40),(x,y,h/2-20),bd)
    for a in range(int(w/1.7)):
        for b in range(int((h+10)/2.4)):
            if r.random()<.24: box('wi',(.8,.1,1.2),(x-w/2+1+a*1.7,y-4.1,h-1.6-b*2.4),pal[r.choice([0,1,1,1,3])])
# 福字、挂画
m,t,p=mat('fu',Roughness=.6); i=t.nodes.new('ShaderNodeTexImage'); i.image=bpy.data.images.load(T.TEX+'fu.png'); t.links.new(i.outputs[0],p.inputs['Base Color'])
f=mesh('fu',[(-2.3,0,-2.3),(2.3,0,-2.3),(2.3,0,2.3),(-2.3,0,2.3)],[(0,1,2,3)],m); u=f.data.uv_layers.new(); [setattr(u.data[k],'uv',c) for k,c in enumerate([(0,0),(1,0),(1,1),(0,1)])]; f.location=(15.0,RY-.06,17); f.rotation_euler=(0,math.radians(45),0)
# 餐桌椅
TX,TY=0,6
box('top',(16,10,.45),(TX,TY,7.4),W,.12)
for a in(-1,1):
    for b in(-1,1): box('leg',(.7,.7,7.2),(TX+a*7.1,TY+b*4.2,3.6),W,.08)
box('ap',(14,.2,.8),(TX,TY-4.2,6.8),W,.03)
def chair(x,y,a,z=0,tilt=(0,0)):
    k=[box('se',(4.3,4.3,.35),(0,0,4.5),wdk,.14)]+[box('l',(.42,.42,4.5),(i*1.85,j*1.85,2.2),wdk,.05) for i in(-1,1) for j in(-1,1)]+[box('p',(.42,.38,5.0),(i*1.85,1.95,7.0),wdk,.07,rot=(-.10,0,0)) for i in(-1,1)]+[box('q',(4.0,.28,.95),(0,1.95+.22*0+.10*(h-7),h),wdk,.08,rot=(-.10,0,0)) for h in(6.4,7.8,9.1)]
    T.par(k,(x,y,z),(tilt[0],tilt[1],a))
chair(-10.2,6,math.pi/2); chair(10.2,6,-math.pi/2); chair(-3.6,12.6,0); chair(3.8,12.6,.05); chair(4.4,-2.0,math.pi+.35)
# 吊灯
sh,_,_=mat('shade',Base_Color=(.72,.62,.45),Roughness=.7); sh2=emis('sh2',(1,.62,.28),2.6)
lathe('sh',[(.5,2.4),(2.9,.0),(2.95,.02),(.55,2.45)],(TX,TY,16.2),sh); lathe('si',[(.48,2.36),(2.86,.0)],(TX,TY,16.2),sh2); sphere('bulb',.55,(TX,TY,16.9),emis('bu',(1,.66,.34),40)); capsule((TX,TY,18.5),(TX,TY,27),.05,.05,wdk,10)
l=bpy.data.lights.new('b','SPOT'); l.energy=11000; l.color=(1,.84,.64); l.spot_size=2.5; l.spot_blend=.5; l.shadow_soft_size=.7; o=link(bpy.data.objects.new('b',l)); o.location=(TX,TY,16.1)
l=bpy.data.lights.new('u','POINT'); l.energy=2600; l.color=(1,.80,.58); l.shadow_soft_size=2; o=link(bpy.data.objects.new('u',l)); o.location=(TX,TY,20.5)
area('win',((wx0+wx1)/2,RY+3,17),(0,0,3),18,1500,(.42,.6,1),12); area('fr',(16,-26,20),(0,0,4),10,6400,(1,.90,.78))
# ── 米：桌上那堆开始，按真实倍数长 ──
F1=84; Ng=230; gx=np.linspace(-RX,RX,Ng); gy=np.linspace(-RY,RY,int(Ng*RY/RX)); GX,GY=np.meshgrid(gx,gy,indexing='ij')
rn=np.random.RandomState(6); NPT=2200000
px=rn.uniform(-RX,RX,NPT); py=RY-(2*RY)*rn.rand(NPT)**.62 if False else rn.uniform(-RY,RY,NPT); keep=rn.rand(NPT)<np.clip(1.15-(py+24)/64,.28,1); px,py=px[keep],py[keep]
_w=[(rn.uniform(.12,.9),rn.uniform(0,6.28),rn.uniform(0,6.28)) for _ in range(16)]
wob=lambda x,y: sum(.085/(.35+k)*np.sin(k*(x*math.cos(a_)+y*math.sin(a_))+p_) for k,a_,p_ in _w)
CXc,CYc=.4,-1.4
def level(S,x,y):
    d=np.hypot(x-CXc,(y-CYc)*.92); z=.50*(np.sqrt(np.maximum(S-d,0)**2+1.0)-1.0); z=np.where(S>d,z,0)
    return np.where(z>.03,np.maximum(z+wob(x,y)*np.clip(z*.35,0,1)*np.clip(S/14,0,1),.0),z)
def volume(S): return float(level(S,GX,GY).sum()*(gx[1]-gx[0])*(gy[1]-gy[0]))   # 立方分米
def solve(V):
    a,b=.5,90
    for _ in range(40): m_=(a+b)/2; a,b=(m_,b) if volume(m_)<V else (a,m_)
    return a
GR=.0249e-3*1e3  # 每粒 0.0249 毫升 => 立方分米
def grains_at(u): return 97200*4096**u     # u:0→1 = 2026.9→2030.9，每 4 个月翻一倍
def S_at(u): return solve(grains_at(u)*GR*1e-3)
rm,t,p=mat('ricebulk',Roughness=.6); no=t.nodes.new('ShaderNodeTexVoronoi'); no.inputs['Scale'].default_value=26; tc=t.nodes.new('ShaderNodeTexCoord'); mp=t.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(1,.5,1); t.links.new(tc.outputs['Object'],mp.inputs[0]); t.links.new(mp.outputs[0],no.inputs['Vector']); cr=t.nodes.new('ShaderNodeValToRGB'); cr.color_ramp.elements[0].color=(.95,.93,.87,1); cr.color_ramp.elements[1].color=(.74,.70,.61,1); t.links.new(no.outputs[0],cr.inputs[0]); t.links.new(cr.outputs[0],p.inputs['Base Color'])
vb=np.stack([GX,GY,GX*0],2).reshape(-1,3); nx,ny=len(gx),len(gy); a=(np.arange(nx-1)[:,None]*ny+np.arange(ny-1)[None,:]).ravel(); bulk=mesh('bulk',vb,np.stack([a,a+ny,a+ny+1,a+1],1).tolist(),rm)
P=np.stack([px,py,px*0],1); yaw=rn.rand(len(px))*6.283; E=np.stack([rn.randn(len(px))*.4,rn.randn(len(px))*.38,yaw],1); surf=scatter('surf',P,E,G,scale=np.full(len(px),1.0))
# 空中落米
nd=60000; dz=rn.rand(nd)*34; dx=rn.randn(nd)*.30+CXc; dy=rn.randn(nd)*.30+CYc; DE=rn.rand(nd,3)*.25+np.array([0,1.45,0]); drop=scatter('drop',np.stack([dx,dy,dz],1),DE,G,scale=np.full(nd,1.25))
def setframe(f):
    u=min(1,max(0,(f-1)/(F1-13))); S=S_at(u); zb=level(S,GX,GY)
    v=vb.copy(); v[:,2]=np.where(zb.ravel()>.03,zb.ravel()-.035,-.3); bulk.data.vertices.foreach_set('co',v.astype(np.float32).ravel()); bulk.data.update()
    z=level(S,px,py); q=P.copy(); q[:,2]=np.where(z>.03,z,-1.5); surf.data.vertices.foreach_set('co',q.astype(np.float32).ravel()); surf.data.update()
    bz=float(level(S,np.array([BX]),np.array([BY]))[0]); Bo.location=(BX,BY,bz-.42 if bz>.3 else -9)
    k=1 if f<F1-10 else 0; zz=(dz-(f/24)*30*1.6)%34; q=np.stack([dx*(1+zz*0),dy,np.where((zz>level(S,dx,dy)) & (k>0) & (rn.permutation(nd)>-1),zz,-3)],1); drop.data.vertices.foreach_set('co',q.astype(np.float32).ravel()); drop.data.update()
    return grains_at(u)
# 一只饭碗，浮在米堆上，给人看大小
bw,_,_=mat('bowl',Base_Color=(.86,.87,.85),Roughness=.12,Coat_Weight=.6); bl,_,_=mat('blue',Base_Color=(.02,.06,.32),Roughness=.2,Coat_Weight=.6)
BX,BY=-7.0,-12.2
k_=[lathe('bw',[(0,.10),(.30,.08),(.32,0),(.36,.0),(.38,.12),(.70,.32),(.92,.62),(.99,.86),(.965,.87),(.89,.63),(.67,.36),(.34,.17),(0,.15)],(0,0,0),bw),lathe('bb',[(.948,.70),(.964,.745)],(0,0,0),bl),lathe('b2',[(.925,.625),(.935,.65)],(0,0,0),bl)]
Bo=T.par(k_,(BX,BY,-9),(.42,-.30,.3))
if Bo is None: Bo=k_[0].parent
Bo.scale=(1.15,1.15,1.15)
c=camera(27,.16)
for f in range(1,F1+1,6): u=(f-1)/(F1-1); u=u*u*(3-2*u); shot(c,f,(-15.0+2.5*u,-29.2+.4*u,12.5+3.2*u),(2.0,9,6.2-1.6*u),focus=(-3,-9,6))
# 远看一大片米要够白：提亮米粒，减少暗缝
for m_ in bpy.data.materials:
    if m_.name.startswith('rice') and m_.name!='ricebulk':
        for n_ in m_.node_tree.nodes:
            if n_.type=='VALTORGB': n_.color_ramp.elements[0].color=(.94,.91,.83,1); n_.color_ramp.elements[1].color=(.99,.97,.92,1)
            if n_.type=='BSDF_PRINCIPLED': n_.inputs['Subsurface Weight'].default_value=0; n_.inputs['Emission Color'].default_value=(1,.96,.88,1); n_.inputs['Emission Strength'].default_value=.028
cr.color_ramp.elements[0].color=(.97,.94,.88,1); cr.color_ramp.elements[1].color=(.70,.65,.56,1)
s.view_settings.exposure=s.view_settings.exposure+.22
if __name__=='__main__':
    a=sys.argv; fr=[int(x) for x in a[5].split(',')] if '-' not in a[5] else list(range(int(a[5].split('-')[0]),int(a[5].split('-')[1])+1))
    if a[1]!='x':
        for f in fr:
            if os.path.exists(a[1]%f): continue
            s.frame_set(f); g=setframe(f); print(f,int(g)); render(a[1],int(a[2]),int(a[3]),int(a[4]),[f])
