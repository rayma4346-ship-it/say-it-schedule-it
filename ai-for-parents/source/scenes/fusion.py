from cap import *
s=reset(); s.world.node_tree.nodes['Background'].inputs[1].default_value=0; s.cycles.transparent_max_bounces=24
RM=6.0; prof=lambda q:(RM+2.35*math.cos(q+.35*math.sin(q)),3.3*math.sin(q))
mt=[mat('t%d'%i,Base_Color=(c,c*.97,c*.94),Metallic=.9,Roughness=ro)[0] for i,(c,ro) in enumerate([(.20,.30),(.27,.22),(.15,.38),(.34,.26)])]; dk,_,_=mat('dk',Base_Color=(.02,.02,.022),Roughness=.6); cu,_,_=mat('cu',Base_Color=(.72,.36,.18),Metallic=1.0,Roughness=.25)
V=[];F=[]; A=120;B=48
for i in range(A):
    a=2*math.pi*i/A
    for j in range(B): r,z=prof(2*math.pi*j/B); r=RM+(r-RM)*1.03; V.append((r*math.cos(a),r*math.sin(a),z*1.03))
for i in range(A):
    for j in range(B): F.append((i*B+j,((i+1)%A)*B+j,((i+1)%A)*B+(j+1)%B,i*B+(j+1)%B))
mesh('wall',V,F,dk)
rng=random.Random(2); tv=[[] for _ in range(4)]; tf=[[] for _ in range(4)]
TB=40
for j in range(TB):
    q=2*math.pi*(j+.5)/TB; r,z=prof(q); r1,z1=prof(q-math.pi/TB*.93); r2,z2=prof(q+math.pi/TB*.93); port=(j%TB) in (0,1,38,39)
    TA=int(46*r/3.65)
    for i in range(TA):
        a=2*math.pi*(i+(.5 if j%2 else 0))/TA; da=math.pi/TA*.94
        if port and (a%(math.pi/4))<.24: continue
        k=rng.randrange(4); b=len(tv[k]); nrm=np.array([-(z2-z1),(r2-r1)]); nrm=nrm/np.linalg.norm(nrm); 
        if nrm[0]*(RM-r)+nrm[1]*(-z)<0: nrm=-nrm
        h=.05+rng.random()*.012; ins=.12
        for lay in(0,1):
            for sr,sa in((0,-1),(0,1),(1,1),(1,-1)):
                R_,Z_=((r1,z1),(r2,z2))[sr]; mr_,mz=(r1+r2)/2,(z1+z2)/2
                if lay: R_+= (mr_-R_)*ins+nrm[0]*h; Z_+=(mz-Z_)*ins+nrm[1]*h
                aa=a+sa*da*(1-.10*lay); tv[k].append((R_*math.cos(aa),R_*math.sin(aa),Z_))
        tf[k]+=[(b+4,b+5,b+6,b+7),(b,b+1,b+5,b+4),(b+1,b+2,b+6,b+5),(b+2,b+3,b+7,b+6),(b+3,b,b+4,b+7)]
for k in range(4): mesh('tiles',tv[k],tf[k],mt[k],smooth=False)
def plasma(sc,col,st,pw,ph=0):
    m=bpy.data.materials.new('pl'); m.use_nodes=True; t=m.node_tree; t.nodes.clear(); N=t.nodes.new;L=t.links.new
    o=N('ShaderNodeOutputMaterial'); ad=N('ShaderNodeAddShader'); tr=N('ShaderNodeBsdfTransparent'); em=N('ShaderNodeEmission'); lw=N('ShaderNodeLayerWeight'); lw.inputs[0].default_value=.5; pwn=N('ShaderNodeMath'); pwn.operation='POWER'; pwn.inputs[1].default_value=pw; ml=N('ShaderNodeMath'); ml.operation='MULTIPLY'
    tc=N('ShaderNodeTexCoord'); no=N('ShaderNodeTexNoise'); no.noise_dimensions='4D'; no.inputs['Scale'].default_value=1.1; no.inputs['Detail'].default_value=4; L(tc.outputs['Object'],no.inputs['Vector']); w=no.inputs['W']; w.default_value=ph; w.keyframe_insert('default_value',frame=1); w.default_value=ph+1.2; w.keyframe_insert('default_value',frame=61)
    mr=N('ShaderNodeMapRange'); mr.inputs[1].default_value=.32; mr.inputs[2].default_value=.7; mr.inputs[3].default_value=.25*st; mr.inputs[4].default_value=1.7*st; L(no.outputs[0],mr.inputs[0])
    L(lw.outputs['Facing'],pwn.inputs[0]); L(pwn.outputs[0],ml.inputs[0]); L(mr.outputs[0],ml.inputs[1]); L(ml.outputs[0],em.inputs[1]); em.inputs[0].default_value=(*col,1); L(tr.outputs[0],ad.inputs[0]); L(em.outputs[0],ad.inputs[1]); L(ad.outputs[0],o.inputs[0])
    V=[];F=[];A=160;B=40
    for i in range(A):
        a=2*math.pi*i/A
        for j in range(B): r,z=prof(2*math.pi*j/B); V.append(((RM+(r-RM)*sc)*math.cos(a),(RM+(r-RM)*sc)*math.sin(a),z*sc))
    for i in range(A):
        for j in range(B): F.append((i*B+j,((i+1)%A)*B+j,((i+1)%A)*B+(j+1)%B,i*B+(j+1)%B))
    return mesh('plasma',V,F,m)
plasma(.80,(1,.10,.36),.42,3.0); plasma(.75,(.80,.12,.95),.26,3.4,3); plasma(.66,(.35,.18,1),.10,2.0,6)
# 磁力线
fl=[emis('fl',c,st) for c,st in [((1,.16,.42),2.4),((.62,.25,1),2.0),((1,.42,.55),3.2)]]
NF=34; cam0=np.array([8.05*math.cos(-1.5),8.05*math.sin(-1.5),-.8])
for k in range(NF):   # 同一层磁面上的平行磁力线，离镜头太近的一段不画
    q0=2*math.pi*k/NF; sc=.735; run=[]; runs=[]
    for i in range(420):
        a=i/419*2*math.pi+.3; q=q0+a*.42; r,z=prof(q); r=RM+(r-RM)*sc; p_=(r*math.cos(a),r*math.sin(a),z*sc)
        if np.linalg.norm(np.array(p_)-cam0)>2.7: run.append(p_)
        elif run: runs.append(run); run=[]
    if run: runs.append(run)
    for R1 in runs:
        if len(R1)<8: continue
        cu_=bpy.data.curves.new('f','CURVE'); cu_.dimensions='3D'; cu_.bevel_depth=.0032+.002*(k%3==0); sp=cu_.splines.new('POLY'); sp.points.add(len(R1)-1)
        for i,p_ in enumerate(R1): sp.points[i].co=(*p_,1); sp.points[i].radius=min(1,i/40,(len(R1)-1-i)/40)
        o=link(bpy.data.objects.new('f',cu_)); cu_.materials.append(fl[k%3])
for i in range(10): 
    a=i*math.pi/5; l=bpy.data.lights.new('p','POINT'); l.energy=34; l.color=(1,.26,.58); l.shadow_soft_size=.9; o=link(bpy.data.objects.new('p',l)); o.location=(RM*math.cos(a),RM*math.sin(a),0)
c=camera(24,.9); 
for f in range(1,62,6):
    u=(f-1)/60; a=-1.62+.22*u; R_=8.05; tz=-.95+.25*u; at=a+.78; shot(c,f,(R_*math.cos(a),R_*math.sin(a),tz),(6.3*math.cos(at),6.3*math.sin(at),-.05),focus=(6.2*math.cos(at),6.2*math.sin(at),0))
s.view_settings.exposure=0; main()
