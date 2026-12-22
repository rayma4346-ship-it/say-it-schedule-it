from lib import *
s=reset(); s.world.node_tree.nodes['Background'].inputs[0].default_value=(.004,.010,.022,1)
gl,t,p=mat('back',Base_Color=(.55,.72,.92),Roughness=.10,Coat_Weight=1.0,Subsurface_Weight=.5,Subsurface_Scale=.25)
M=[mat('b%d'%i,Base_Color=c,Roughness=.16,Coat_Weight=.8,Subsurface_Weight=.4,Subsurface_Scale=.15)[0] for i,c in enumerate([(.10,.40,.85),(.05,.65,.62),(.75,.80,.88),(.30,.28,.75)])]
gold=emis('gold',(1,.50,.12),7); red,_,_=mat('g2',Base_Color=(1,.55,.15),Roughness=.2,Emission_Color=(1,.42,.08),Emission_Strength=2.5)
def cyl(a,b,r,m,seg=20):
    a,b=Vector(a),Vector(b); d=b-a; q=d.to_track_quat('Z','Y'); L=d.length
    o=lathe('c',[(0,0),(r*.8,0),(r,r*.25),(r,L-r*.25),(r*.8,L),(0,L)],a,m,seg); o.rotation_mode='QUATERNION'; o.rotation_quaternion=q; return o
root=link(bpy.data.objects.new('root',None)); N=64; pt=lambda i,h:(1.0*math.cos(i*.598+h),1.0*math.sin(i*.598+h),(i-N/2)*.36)
def tube(h):
    V=[];F=[];n=(N-1)*10+1;S=20
    for k in range(n):
        i=k/10; c=np.array(pt(i,h)); T=np.array([-.598*math.sin(i*.598+h),.598*math.cos(i*.598+h),.36]); T/=np.linalg.norm(T); u=np.array([math.cos(i*.598+h),math.sin(i*.598+h),0]); v=np.cross(T,u); r=.135+.018*math.cos(k/10*2*math.pi)
        for j in range(S): q=2*math.pi*j/S; V.append(c+u*r*math.cos(q)+v*r*1.25*math.sin(q))
    for k in range(n-1):
        for j in range(S): F.append((k*S+j,k*S+(j+1)%S,(k+1)*S+(j+1)%S,(k+1)*S+j))
    return mesh('tube',V,F,gl)
K=[tube(0),tube(2.4)]; r=random.Random(8); mid=33
for i in range(N):
    a,b=np.array(pt(i,0)),np.array(pt(i,2.4)); c=(a+b)/2; g=(b-a)*.018; x=r.choice([0,1]); m1,m2=((M[0],M[1]) if x else (M[2],M[3])); 
    if i==mid: m1=m2=red
    K+= [cyl(a,c-g,.085,m1),cyl(c+g,b,.085,m2)]
for k in K: k.parent=root
root.rotation_euler=(.10,math.radians(68),.25)
bub,_,_=mat('bub',Base_Color=(.7,.85,1),Roughness=.05,Transmission_Weight=1.0,IOR=1.2)
for i in range(150): sphere('d',r.uniform(.01,.05),(r.uniform(-9,9),r.uniform(-4,14),r.uniform(-5,5)),r.choice([gl,M[0],gold]) if r.random()<.93 else gold,seg=12)
bpy.context.view_layer.update(); hot=root.matrix_world@Vector(tuple((np.array(pt(mid,0))+np.array(pt(mid,2.4)))/2))
l=bpy.data.lights.new('h','POINT'); l.energy=60; l.color=(1,.5,.15); l.shadow_soft_size=.2; lo=link(bpy.data.objects.new('h',l)); lo.location=hot+Vector((0,-.5,.2))
area('k',(-6,-3,8),(0,0,0),4,900,(.55,.78,1)); area('r',(6,7,2),(0,0,0),5,1300,(.25,.45,1)); area('w',(5,-6,-5),(0,0,0),4,260,(1,.62,.40))
c=camera(50,.16)
root.keyframe_insert('rotation_euler',frame=1)
F0,F1=1,61
shot(c,1,(-4.6,-8.4,1.6),tuple(hot+Vector((1.6,0,.0))),focus=tuple(hot+Vector((0,-.3,0)))); shot(c,F1,(-1.5,-6.6,.7),tuple(hot+Vector((1.35,0,.0))),focus=tuple(hot+Vector((0,-.3,0))))
if __name__=='__main__': a=sys.argv; render(a[1],int(a[2]),int(a[3]),int(a[4]),[int(x) for x in a[5].split(',')] if '-' not in a[5] else list(range(int(a[5].split('-')[0]),int(a[5].split('-')[1])+1)))
