from cap import *
s=reset(); W=wood(); R=rice_mat(); G=grains_col(R); box('table',(60,20,.6),(0,5,-.3),W,.08)
wh,_,_=mat('shell',Base_Color=(.80,.81,.83),Roughness=.24,Coat_Weight=.6); dk,_,_=mat('joint',Base_Color=(.018,.019,.022),Roughness=.38); me,_,_=mat('metal',Base_Color=(.62,.63,.66),Metallic=1.0,Roughness=.2); bl=emis('led',(.25,.65,1),5); rb,_,_=mat('rub',Base_Color=(.05,.05,.055),Roughness=.7)
cer,t,p=mat('cer',Roughness=.09,Coat_Weight=1.0); tc=t.nodes.new('ShaderNodeTexCoord'); sx=t.nodes.new('ShaderNodeSeparateXYZ'); t.links.new(tc.outputs['Object'],sx.inputs[0]); cr=t.nodes.new('ShaderNodeValToRGB'); cr.color_ramp.interpolation='CONSTANT'; e=cr.color_ramp.elements; e[0].color=(.86,.85,.80,1); e[1].position=.66; e[1].color=(.02,.07,.32,1); q=e.new(.72); q.color=(.86,.85,.80,1); q=e.new(.75); q.color=(.02,.07,.32,1); q=e.new(.762); q.color=(.86,.85,.80,1); mr=t.nodes.new('ShaderNodeMapRange'); mr.inputs[1].default_value=0; mr.inputs[2].default_value=.74; t.links.new(sx.outputs[2],mr.inputs[0]); t.links.new(mr.outputs[0],cr.inputs[0]); t.links.new(cr.outputs[0],p.inputs['Base Color'])
B=.95 # 碗离桌高度
z0=.55; prof=[(0,.05),(.30,.05),(.30,.0),(.36,.0),(.36,.07),(.56,.20),(.72,.42),(.80,.72),(.79,.745),(.765,.73),(.68,.44),(.52,.25),(.3,.13),(0,.11)]
bowl=lathe('bowl',prof,(0,0,z0),cer)
n=5200; P,E=heap(n,3,flat=0); rr=np.hypot(P[:,0],P[:,1]); k=.70/rr.max(); P[:,:2]*=k*1.02; P[:,2]=P[:,2]*.75+z0+.60; q=np.hypot(P[:,0],P[:,1])<.72; scatter('r',P[q],E[q],G)
def around(ang,z,r=None): 
    r=(.36+.44*min(1,max(0,(z-.05)/.65))**.6)+.085 if r is None else r; a=math.radians(ang); return (r*math.cos(a),r*math.sin(a),z0+z)
def finger(zs,angs,rad,tip=True):
    pts=[around(a,z) for a,z in zip(angs,zs)]
    for i in range(3):
        a,b=Vector(pts[i]),Vector(pts[i+1]); d=(b-a).normalized(); r1=rad*(1-.10*i); r2=rad*(.93-.10*i)
        capsule(a+d*r1*.75,b-d*r2*.75,r1,r2,wh if i<2 else rb); 
        sphere('j',r1*.86,a,dk,seg=24); c=lathe('pin',[(0,-.088),(.032,-.088),(.036,-.084),(.036,.084),(.032,.088),(0,.088)],a,me,24)
        o=a.copy(); o.z=0; n_=o.normalized(); c.rotation_mode='QUATERNION'; c.rotation_quaternion=Vector((0,0,1)).to_track_quat('Z','Y')
    for i in range(1,3): pass
for f,(z,l) in enumerate([(.56,1.0),(.40,1.06),(.24,1.0),(.10,.86)]):
    finger([z,z+.0,z-.01,z-.02],[-14,-14-42*l,-14-76*l,-14-104*l],.092)
th=[(1.02,.18,z0+.50),(.80,.52,z0+.74),(.42,.80,z0+.82),(.10,.88,z0+.80)]
for i in range(3):
    a,b=Vector(th[i]),Vector(th[i+1]); d=(b-a).normalized(); r1=.115-.012*i; capsule(a+d*r1*.7,b-d*r1*.6,r1,r1*.92,wh if i<2 else rb); sphere('j',r1*.86,a,dk,seg=24)
# 手掌与前臂
pm=box('palm',(.30,.50,.78),(1.10,-.10,z0+.32),wh,.13,8,rot=(0,.10,-.12)); box('plate',(.05,.36,.52),(1.262,-.13,z0+.34),dk,.02,4,rot=(0,.10,-.12)); box('led',(.012,.16,.018),(1.292,-.13,z0+.50),bl,.004,2,rot=(0,.10,-.12))
sphere('wrist',.20,(1.42,-.10,z0+.36),dk); 
for i in range(3): lathe('ring',[(.17,-.025),(.205,-.018),(.205,.018),(.17,.025)],(0,0,0),me,40).matrix_world=__import__('mathutils').Matrix.Translation((1.47+i*.07,-.10+.0*i,z0+.375+i*.02))@Vector((1,-.02,.28)).to_track_quat('Z','Y').to_matrix().to_4x4()
capsule((1.80,-.11,z0+.47),(4.6,-.2,z0+1.25),.255,.34,wh,48); capsule((1.74,-.11,z0+.455),(1.82,-.11,z0+.475),.262,.262,dk,48)
box('seam',(1.5,.012,.012),(3.0,-.415,z0+.83),dk,.003,2,rot=(0,-.27,-.03))
# 筷子、另一只碗
b2=lathe('bowl2',prof,(-1.9,1.7,0),cer); wd,_,_=mat('chop',Base_Color=(.16,.035,.02),Roughness=.25,Coat_Weight=.7)
for i in (0,1): capsule((-2.6,-.55+i*.12,.045),(-.5,-.95+i*.16,.045),.035,.022,wd,16)
area('key',(2,2.5,6),(0,0,.9),1.8,520,(1,.72,.44)); area('rim',(-3,5,3.5),(0,0,1),2.5,300,(1,.66,.38)); area('fill',(-4,-7,4),(0,0,.8),4,120,(.6,.75,1)); area('hand',(5,-4,4),(1.2,0,1),2,110,(.75,.86,1))
r=random.Random(9)
for i in range(90): sphere('b',r.uniform(.08,.2),(r.uniform(-26,26),r.uniform(20,36),r.uniform(-3,13)),emis('e',r.choice([(1,.5,.16),(1,.68,.35),(1,.14,.05),(.4,.62,1)]),r.uniform(5,18)),seg=12)
c=camera(50,.15); shot(c,1,(-2.4,-7.0,3.0),(-.25,.1,1.02),focus=(.25,-.7,1.0)); shot(c,61,(-1.5,-6.0,2.4),(-.35,.1,1.02),focus=(.25,-.7,1.0)); main()
