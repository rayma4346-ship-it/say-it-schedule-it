from cap import *
s=reset(); s.world.node_tree.nodes['Background'].inputs[1].default_value=0 # 1 单位 = 1 米
rng=np.random.RandomState(4)
def noise2(n,freq,seed):
    r=np.random.RandomState(seed); g=r.randn(freq+3,freq+3); u=np.linspace(0,freq,n,endpoint=False); i=u.astype(int); f=u-i; f=f*f*(3-2*f); a=g[i][:,i];b=g[i+1][:,i];c=g[i][:,i+1];d=g[i+1][:,i+1]; fx=f[:,None];fy=f[None,:]; return (a*(1-fx)+b*fx)*(1-fy)+(c*(1-fx)+d*fx)*fy
def terrain(n,size,cx,cy,seed,crat,amp,minr,maxr,flat=None):
    x=np.linspace(-size/2,size/2,n)+cx; y=np.linspace(-size/2,size/2,n)+cy; Xg,Yg=np.meshgrid(x,y,indexing='ij'); z=np.zeros((n,n)); f=3;a=amp
    while f<n/2.5: z+=noise2(n,f,seed+f)*a; f*=2; a*=.46
    r=np.random.RandomState(seed)
    for _ in range(crat):
        R_=minr*(maxr/minr)**(r.rand()**2.6); px,py=r.uniform(x[0],x[-1]),r.uniform(y[0],y[-1]); 
        ix=slice(*np.searchsorted(x,[px-2*R_,px+2*R_])); iy=slice(*np.searchsorted(y,[py-2*R_,py+2*R_])); d=np.hypot(Xg[ix,iy]-px,Yg[ix,iy]-py)/R_
        z[ix,iy]+=R_*np.where(d<1,.22*(d*d-1)+.05,.05*np.exp(-((d-1)/.28)**2))
    return Xg,Yg,z
reg,t,p=mat('reg',Roughness=.95,Specular_IOR_Level=.1); no=t.nodes.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value=.35; no.inputs['Detail'].default_value=8; tc=t.nodes.new('ShaderNodeTexCoord'); t.links.new(tc.outputs['Object'],no.inputs['Vector']); cr=t.nodes.new('ShaderNodeValToRGB'); e=cr.color_ramp.elements; e[0].position=.3;e[0].color=(.115,.110,.103,1);e[1].position=.75;e[1].color=(.215,.205,.19,1); t.links.new(no.outputs[0],cr.inputs[0]); t.links.new(cr.outputs[0],p.inputs['Base Color'])
n3=t.nodes.new('ShaderNodeTexNoise'); n3.inputs['Scale'].default_value=9; n3.inputs['Detail'].default_value=9; t.links.new(tc.outputs['Object'],n3.inputs['Vector']); bu=t.nodes.new('ShaderNodeBump'); bu.inputs['Strength'].default_value=.55; bu.inputs['Distance'].default_value=.06; t.links.new(n3.outputs[0],bu.inputs['Height']); t.links.new(bu.outputs[0],p.inputs['Normal'])
def grid(X_,Y_,Z_,m):
    n=len(X_); v=np.stack([X_,Y_,Z_],2).reshape(-1,3); i=np.arange(n-1); a=(i[:,None]*n+i[None,:]).ravel(); f=np.stack([a,a+n,a+n+1,a+1],1); me=bpy.data.meshes.new('t'); me.from_pydata(v.tolist(),[],f.tolist()); me.polygons.foreach_set('use_smooth',[True]*len(me.polygons)); me.materials.append(m); return link(bpy.data.objects.new('t',me))
Xg,Yg,Z=terrain(620,90,0,30,11,900,.55,.25,7); base=[(4,24,5.2),(15.5,29,4.2),(-7,31,3.6)]
for bx,by,br in base: d=np.hypot(Xg-bx,Yg-by); w=1/(1+np.exp((d-br*1.35)/.8)); Z=Z*(1-w)
H=lambda x,y: float(Z[np.argmin(abs(Xg[:,0]-x)),np.argmin(abs(Yg[0]-y))])
grid(Xg,Yg,Z,reg)
Xf,Yf,Zf=terrain(420,900,0,440,31,500,14,4,60); d=np.hypot(Xf,Yf-30); hill=np.clip((Yf-190)/330,0,1)**1.3*85*(.75+.5*noise2(420,9,77)*.5); Zf=Zf*np.clip((d-46)/160,0,1)*.7+hill-1.6*(d<70); grid(Xf,Yf,Zf,reg)
wh,t,p=mat('hab',Base_Color=(.74,.73,.70),Roughness=.5); dk,_,_=mat('dk',Base_Color=(.05,.05,.055),Roughness=.5); mt,_,_=mat('mt',Base_Color=(.6,.6,.62),Metallic=1.0,Roughness=.3); warm=emis('win',(1,.60,.24),6); gold,_,_=mat('gold',Base_Color=(.95,.60,.18),Metallic=1.0,Roughness=.12); pv,_,_=mat('pv',Base_Color=(.008,.015,.06),Roughness=.12,Coat_Weight=1.0); red,_,_=mat('red',Base_Color=(.55,.02,.015),Roughness=.6)
def dome(x,y,r):
    lathe('dome',[(r*1.03,-.6),(r*1.03,.55),(r,.6)]+[(r*math.cos(q),.6+r*.86*math.sin(q)) for q in np.linspace(0,math.pi/2,26)],(x,y,0),wh)
    for k in range(12):
        a=2*math.pi*k/12; c=bpy.data.curves.new('rib','CURVE'); c.dimensions='3D'; c.bevel_depth=.055; sp=c.splines.new('POLY'); sp.points.add(23)
        for i,q in enumerate(np.linspace(0,math.pi/2,24)): sp.points[i].co=(x+r*1.004*math.cos(q)*math.cos(a),y+r*1.004*math.cos(q)*math.sin(a),.6+r*.863*math.sin(q),1)
        link(bpy.data.objects.new('rib',c)); c.materials.append(mt)
        if k%2==0 or k in(9,7): 
            aa=a+math.pi/12; q=.30; o=box('win',(.12,r*.30,.62),(x+r*1.0*math.cos(q)*math.cos(aa),y+r*1.0*math.cos(q)*math.sin(aa),.6+r*.86*math.sin(q)),warm,.05,3,rot=(0,-q,aa)); box('fr',(.10,r*.35,.82),o.location,dk,.05,3,rot=(0,-q,aa)).scale=(.9,1,1)
    lathe('ring',[(r*1.05,.42),(r*1.08,.46),(r*1.08,.60),(r*1.04,.64)],(x,y,0),mt); lathe('cap',[(.55,0),(.55,.18),(.4,.26),(0,.28)],(x,y,.58+r*.86),mt)
for b in base: dome(*b)
def tunnel(a,b):
    capsule((*a,.95),(*b,.95),1.0,1.0,wh,40)
    L=math.dist(a,b)
    for i in range(1,int(L/1.4)): q=i*1.4/L; lathe('tr',[(1.0,-.07),(1.06,-.05),(1.06,.05),(1.0,.07)],(a[0]+(b[0]-a[0])*q,a[1]+(b[1]-a[1])*q,.95),mt,40).rotation_euler=(Vector((b[0]-a[0],b[1]-a[1],0)).to_track_quat('Z','Y').to_euler())
tunnel((4,24),(15.5,29)); tunnel((4,24),(-7,31))
lathe('lock',[(1.25,0),(1.25,2.0),(1.15,2.2),(0,2.25)],(2.4,18.6,0),wh); box('door',(.95,.1,1.65),(2.32,17.36,.95),warm,.12,4); box('dfr',(1.25,.08,1.95),(2.32,17.41,1.0),dk,.14,4)
for i in range(5):
    x=20+i*2.7;y=17+i*1.5; z=H(x,y); box('pv',(2.3,.06,3.4),(x,y,z+2.5),pv,.01,2,rot=(-.62,0,.35)); capsule((x,y+.2,z-.2),(x,y+.1,z+2.4),.06,.06,mt,12)
    for g in range(1,6): pass
z=H(-13,23); capsule((-13,23,z),(-13,23,z+7.5),.07,.04,mt,12); o=lathe('dish',[(0,0),(.5,.06),(1.0,.25),(1.35,.5)],(-13,23,z+7.4),wh); o.rotation_euler=(-.9,.3,0)
def astro(x,y,h,k=1.0,lift=.5,pack=True):
    z=H(x,y); K=[]; f=lambda a:(a[0]*k,a[1]*k,a[2]*k)
    def C(a,b,r1,r2,m=wh): K.append(capsule(f(a),f(b),r1*k,r2*k,m,24))
    for sx,fw in((-1,.10),(1,-.12)): C((sx*.13,0,.92),(sx*.17,fw,.50),.125,.115); C((sx*.17,fw,.48),(sx*.18,fw+.02,.13),.112,.105); C((sx*.18,fw-.10,.07),(sx*.18,fw+.12,.07),.085,.09,dk)
    C((0,0,1.0),(0,0,1.32),.215,.225); 
    C((-.27,0,1.40),(-.40,.06,1.12),.095,.09); C((-.40,.06,1.12),(-.36,.24,.90),.085,.075); C((.27,0,1.40),(.42,.12,1.40+lift*.2),.095,.09); C((.42,.12,1.40+lift*.2),(.50,.30,1.42+lift*.6),.085,.072)
    for q in((-.36,.24,.89),(.50,.31,1.44+lift*.6)): K.append(sphere('gl',.075*k,f(q),dk,seg=20))
    K.append(sphere('hel',.185*k,f((0,0,1.66)),wh,seg=40)); K.append(sphere('vis',.168*k,f((0,.045,1.665)),gold,seg=40)); K.append(box('pk',(.44*k,.22*k,.66*k),f((0,-.27,1.26)),wh,.05*k,5)); K.append(box('pk2',(.26*k,.05*k,.20*k),f((0,-.385,1.40)),dk,.02*k,3)); K.append(box('st',(.05*k,.012*k,.16*k),f((-.33,-.055,1.28)),red,.004)); 
    e=link(bpy.data.objects.new('as',None)); [setattr(q,'parent',e) for q in K]; e.location=(x,y,z-.02); e.rotation_euler=(0,0,h)
astro(-3.3,11.2,-.25,1.0,.9); astro(-1.2,13.4,-.35,1.0,.0)
# 脚印
sn=bpy.data.lights.new('sun','SUN'); sn.energy=11; sn.angle=.0093; sn.color=(1,.97,.92); so=link(bpy.data.objects.new('sun',sn)); so.location=(-30,4,8.5); aim(so,(6,22,0))
es=bpy.data.lights.new('es','SUN'); es.energy=.10; es.color=(.5,.7,1); eo=link(bpy.data.objects.new('es',es)); eo.location=(20,60,40); aim(eo,(0,0,0))
area('door',(2.3,16.6,1.6),(2.0,12,0),1.0,120,(1,.62,.28))
# 地球
ea,t,p=mat('earth',Roughness=.4); N=t.nodes.new;L=t.links.new; tc=N('ShaderNodeTexCoord'); n1=N('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value=1.5/60; n1.inputs['Detail'].default_value=9; n1.inputs['Roughness'].default_value=.55; L(tc.outputs['Object'],n1.inputs['Vector']); c1=N('ShaderNodeValToRGB'); e=c1.color_ramp.elements; e[0].position=.50; e[0].color=(.008,.045,.16,1); e[1].position=.60; e[1].color=(.26,.20,.10,1); q=e.new(.525); q.color=(.05,.12,.04,1); L(n1.outputs[0],c1.inputs[0])
mp=N('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(1,1,2.6); L(tc.outputs['Object'],mp.inputs[0]); n2=N('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value=2.2/60; n2.inputs['Detail'].default_value=10; n2.inputs['Roughness'].default_value=.62; n2.inputs['Distortion'].default_value=1.1; L(mp.outputs[0],n2.inputs['Vector']); mr=N('ShaderNodeMapRange'); mr.inputs[1].default_value=.49; mr.inputs[2].default_value=.68; L(n2.outputs[0],mr.inputs[0]); mx=N('ShaderNodeMix'); mx.data_type='RGBA'; L(mr.outputs[0],mx.inputs[0]); L(c1.outputs[0],mx.inputs[6]); mx.inputs[7].default_value=(.85,.88,.92,1); L(mx.outputs[2],p.inputs['Base Color'])
lw=N('ShaderNodeLayerWeight'); lw.inputs[0].default_value=.25; em=N('ShaderNodeMath'); em.operation='MULTIPLY'; em.inputs[1].default_value=.35; L(lw.outputs['Facing'],em.inputs[0]); p.inputs['Emission Color'].default_value=(.15,.45,1,1); L(em.outputs[0],p.inputs['Emission Strength'])
o=sphere('earth',60,(330,1000,335),ea,seg=96); o.rotation_euler=(.4,.2,1.1)
star=emis('star',(1,1,1),4); r=random.Random(3)
for i in range(260): a=r.uniform(.6,2.5); q=r.uniform(.12,1.0); D_=1700; sphere('s',r.uniform(.35,1.25)**1.6,(D_*math.cos(a)*math.cos(q),D_*math.sin(a)*math.cos(q),D_*math.sin(q)),star,seg=6)
s.view_settings.exposure=-.35
c=camera(32,4); shot(c,1,(-6.0,-1.5,2.1),(2.6,24,5.2),focus=(0,14,1)); shot(c,61,(-4.6,.6,1.75),(3.4,24,5.4),focus=(0,14,1)); main()
