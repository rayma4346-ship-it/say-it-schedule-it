import bpy, math, random, numpy as np, sys, time, os
from mathutils import Vector
# 1 unit = 10 cm
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s=bpy.context.scene; s.render.engine='CYCLES'; c=s.cycles
    c.device='CPU'; c.use_denoising=True; c.denoiser='OPENIMAGEDENOISE'
    c.max_bounces=6; c.diffuse_bounces=3; c.glossy_bounces=3; c.transmission_bounces=6; c.volume_bounces=0
    c.caustics_reflective=False; c.caustics_refractive=False; c.sample_clamp_indirect=4; c.use_adaptive_sampling=True; c.adaptive_threshold=.03
    s.render.fps=24; s.view_settings.view_transform='AgX'; s.view_settings.look='AgX - Medium High Contrast'
    s.render.use_persistent_data=True
    w=bpy.data.worlds.new('w'); s.world=w; w.use_nodes=True
    b=w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground')
    b.inputs[0].default_value=(.012,.018,.03,1); b.inputs[1].default_value=1
    return s
def link(o): bpy.context.scene.collection.objects.link(o); return o
def mat(name,**k):
    m=bpy.data.materials.new(name); m.use_nodes=True; n=m.node_tree.nodes; p=n.get('Principled BSDF')
    for a,v in k.items(): p.inputs[a.replace('_',' ')].default_value=v if not isinstance(v,tuple) or len(v)!=3 or a in('Subsurface_Radius',) else (*v,1)
    return m,m.node_tree,p
def emis(name,col,st):
    m=bpy.data.materials.new(name); m.use_nodes=True; t=m.node_tree; t.nodes.clear(); e=t.nodes.new('ShaderNodeEmission'); o=t.nodes.new('ShaderNodeOutputMaterial')
    e.inputs[0].default_value=(*col,1); e.inputs[1].default_value=st; t.links.new(e.outputs[0],o.inputs[0]); return m
def mesh(name,v,f,m=None,smooth=True):
    me=bpy.data.meshes.new(name); me.from_pydata([tuple(x) for x in v],[],f); me.update()
    if smooth: me.polygons.foreach_set('use_smooth',[True]*len(me.polygons))
    o=link(bpy.data.objects.new(name,me)); 
    if m: me.materials.append(m)
    return o
def box(name,size,loc,m,bev=.0,seg=4,rot=(0,0,0)):
    x,y,z=[a/2 for a in size]; v=[(i*x,j*y,k*z) for i in(-1,1) for j in(-1,1) for k in(-1,1)]
    f=[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)]
    o=mesh(name,v,f,m,smooth=bev>0); o.location=loc; o.rotation_euler=rot
    if bev: b=o.modifiers.new('b','BEVEL'); b.width=bev; b.segments=seg; b.limit_method='ANGLE'
    return o
def sphere(name,r,loc,m,sc=(1,1,1),seg=48):
    import bmesh
    me=bpy.data.meshes.new(name); bm=bmesh.new(); bmesh.ops.create_uvsphere(bm,u_segments=seg,v_segments=seg//2,radius=r); bm.to_mesh(me); bm.free()
    me.polygons.foreach_set('use_smooth',[True]*len(me.polygons)); o=link(bpy.data.objects.new(name,me)); o.location=loc; o.scale=sc; me.materials.append(m); return o
def lathe(name,prof,loc,m,seg=96):
    v=[];f=[];n=len(prof)
    for i in range(seg):
        a=2*math.pi*i/seg
        for r,z in prof: v.append((r*math.cos(a),r*math.sin(a),z))
    for i in range(seg):
        for j in range(n-1): a=i*n+j;b=((i+1)%seg)*n+j; f.append((a,b,b+1,a+1))
    o=mesh(name,v,f,m); o.location=loc; return o
def area(name,loc,target,size,power,col,sy=None,spread=math.pi):
    l=bpy.data.lights.new(name,'AREA'); l.energy=power; l.color=col; l.size=size; l.spread=spread
    if sy: l.shape='RECTANGLE'; l.size_y=sy
    o=link(bpy.data.objects.new(name,l)); o.location=loc; aim(o,target); return o
def aim(o,t): o.rotation_euler=(Vector(t)-Vector(o.location)).to_track_quat('-Z','Y').to_euler()
def camera(lens=50,f=2.8):
    c=bpy.data.cameras.new('cam'); o=link(bpy.data.objects.new('cam',c)); c.lens=lens; c.clip_start=.01; c.clip_end=2000; c.dof.use_dof=True; c.dof.aperture_fstop=f; c.dof.aperture_blades=0
    bpy.context.scene.camera=o; return o
def shot(cam,frame,loc,target,focus=None,lens=None,f=None,roll=0):
    cam.location=loc; q=(Vector(target)-Vector(loc)).to_track_quat('-Z','Y'); cam.rotation_mode='QUATERNION'
    if cam.get('pq'): 
        from mathutils import Quaternion
        if Quaternion(cam['pq']).dot(q)<0: q=-q
    cam['pq']=list(q); cam.rotation_quaternion=q
    cam.data.dof.focus_distance=(Vector(focus if focus is not None else target)-Vector(loc)).length
    if lens: cam.data.lens=lens
    if f: cam.data.dof.aperture_fstop=f
    cam.keyframe_insert('location',frame=frame); cam.keyframe_insert('rotation_quaternion',frame=frame)
    cam.data.keyframe_insert('dof.focus_distance',frame=frame); cam.data.keyframe_insert('lens',frame=frame); cam.data.keyframe_insert('dof.aperture_fstop',frame=frame)
# ── 材质 ──
def wood(name='wood',dark=.8):
    m,t,p=mat(name,Roughness=.38,Coat_Weight=.25,Coat_Roughness=.18); N=t.nodes.new;L=t.links.new
    tc=N('ShaderNodeTexCoord'); mp=N('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(.10,1.0,1.0); L(tc.outputs['Object'],mp.inputs[0])
    w=N('ShaderNodeTexNoise'); w.inputs['Scale'].default_value=1.1; w.inputs['Detail'].default_value=3; w.inputs['Distortion'].default_value=.6; L(mp.outputs[0],w.inputs['Vector'])
    ml=N('ShaderNodeMath'); ml.operation='MULTIPLY'; ml.inputs[1].default_value=11; L(w.outputs[0],ml.inputs[0])
    fr=N('ShaderNodeMath'); fr.operation='PINGPONG'; fr.inputs[1].default_value=1; L(ml.outputs[0],fr.inputs[0])
    m2=N('ShaderNodeMapping'); m2.inputs['Scale'].default_value=(.8,38,38); L(tc.outputs['Object'],m2.inputs[0])
    fb=N('ShaderNodeTexNoise'); fb.inputs['Scale'].default_value=2.2; fb.inputs['Detail'].default_value=6; fb.inputs['Roughness'].default_value=.65; L(m2.outputs[0],fb.inputs['Vector'])
    m3=N('ShaderNodeMapping'); m3.inputs['Scale'].default_value=(2.6,60,60); L(tc.outputs['Object'],m3.inputs[0])
    po=N('ShaderNodeTexVoronoi'); po.inputs['Scale'].default_value=1.6; L(m3.outputs[0],po.inputs['Vector'])
    pr=N('ShaderNodeMapRange'); pr.inputs[1].default_value=.06; pr.inputs[2].default_value=.22; L(po.outputs[0],pr.inputs[0])
    mx=N('ShaderNodeMix'); mx.data_type='FLOAT'; mx.inputs[0].default_value=.52; L(fr.outputs[0],mx.inputs[2]); L(fb.outputs[0],mx.inputs[3])
    cr=N('ShaderNodeValToRGB'); e=cr.color_ramp.elements; e[0].position=.22; e[0].color=(.022*dark,.009*dark,.004*dark,1); e[1].position=.8; e[1].color=(.23*dark,.105*dark,.045*dark,1); q=e.new(.5); q.color=(.095*dark,.040*dark,.017*dark,1); L(mx.outputs[0],cr.inputs[0])
    dm=N('ShaderNodeMix'); dm.data_type='RGBA'; dm.blend_type='MULTIPLY'; dm.inputs[0].default_value=.65; L(cr.outputs[0],dm.inputs[6]); L(pr.outputs[0],dm.inputs[7]); L(dm.outputs[2],p.inputs['Base Color'])
    rr=N('ShaderNodeMapRange'); rr.inputs[3].default_value=.5; rr.inputs[4].default_value=.28; L(fb.outputs[0],rr.inputs[0]); L(rr.outputs[0],p.inputs['Roughness'])
    ad=N('ShaderNodeMath'); ad.operation='MULTIPLY'; L(pr.outputs[0],ad.inputs[0]); L(fb.outputs[0],ad.inputs[1])
    b=N('ShaderNodeBump'); b.inputs['Strength'].default_value=.35; b.inputs['Distance'].default_value=.006; L(ad.outputs[0],b.inputs['Height']); L(b.outputs[0],p.inputs['Normal'])
    return m
def rice_mat():
    m,t,p=mat('rice',Roughness=.3,Subsurface_Weight=.55,Subsurface_Scale=.012,Specular_IOR_Level=.55); p.inputs['Subsurface Radius'].default_value=(1,.72,.45)
    N=t.nodes.new;L=t.links.new; oi=N('ShaderNodeObjectInfo'); cr=N('ShaderNodeValToRGB'); e=cr.color_ramp.elements
    e[0].color=(.90,.83,.68,1); e[1].color=(.97,.95,.89,1); e[0].position=0; e[1].position=.55; L(oi.outputs['Random'],cr.inputs[0]); L(cr.outputs[0],p.inputs['Base Color'])
    return m
def grain(seed,m,hi=False):
    r=np.random.RandomState(seed); a,b=(32,40) if hi else (10,12); L,W,H=.0325*(1+.08*r.randn()),.0118,.0100; v=[];f=[]
    for j in range(b+1):
        u=j/b*math.pi; x=-math.cos(u); w=max(0,math.sin(u))**.72
        for i in range(a):
            q=2*math.pi*i/a; y=math.cos(q)*w; z=math.sin(q)*w
            d=1+.035*math.cos(4*q); bend=.10*(x*x)
            n=.42*math.exp(-((x-.86)/.17)**2)*max(0,math.sin(q+.4))   # 胚芽缺口
            v.append((x*L*(1-.12*n),y*W*d*(1-n),(z*d*(1-n)-bend*.6)*H))
    for j in range(b):
        for i in range(a): f.append((j*a+i,j*a+(i+1)%a,(j+1)*a+(i+1)%a,(j+1)*a+i))
    o=mesh('grain%d'%seed,v,f,m); return o
def grains_col(m,hi=False):
    c=bpy.data.collections.new('grains')
    for s in range(6):
        o=grain(s,m,hi); bpy.context.scene.collection.objects.unlink(o); c.objects.link(o)
    return c
TAN=.68;CC=.0326
def heap(n,seed=1,flat=220,start=0):
    """第 i 粒落在'前 i 粒堆成的米堆'表面，所以堆的大小始终和粒数成真实比例"""
    r=np.random.RandomState(seed); i=np.arange(1,n+1,dtype=np.float64); S=CC*np.cbrt(i)*(1+.03*r.randn(n)); u=np.sqrt(r.rand(n)); a=r.rand(n)*2*np.pi
    S*=1+.05*np.sin(a*3+1.3)+.03*np.sin(a*7)
    rr=S*u; z=TAN*(np.sqrt((S-rr)**2+.0016*S)-.02*S); z=np.minimum(z,TAN*S*.93)
    z=np.maximum(z,.0105); tilt=np.arctan(TAN)*np.clip((S-.05)*8,0,1)
    out=r.rand(n)<.012; rr=np.where(out,S*(1+np.abs(r.randn(n))*.22),rr); z=np.where(out,.0105,z); tilt=np.where(out,0,tilt)
    k=min(flat,n); gold=2.39996; ii=np.arange(k); rr[:k]=.034*np.sqrt(ii)*(1+.10*r.randn(k)); a[:k]=ii*gold+r.randn(k)*.12; z[:k]=.0105; tilt[:k]=0
    P=np.stack([rr*np.cos(a),rr*np.sin(a),z],1)
    # 朝向：长轴在坡面内随机
    yaw=r.rand(n)*2*np.pi; nx,ny,nz=np.sin(tilt)*np.cos(a),np.sin(tilt)*np.sin(a),np.cos(tilt); N=np.stack([nx,ny,nz],1)+(r.randn(n,3)*np.where(i[:,None]>k,.33,.0)); N/=np.linalg.norm(N,axis=1)[:,None]
    T=np.stack([np.cos(yaw),np.sin(yaw),0*yaw],1); X=T-N*(T*N).sum(1)[:,None]; X/=np.linalg.norm(X,axis=1)[:,None]; Y=np.cross(N,X)
    return P,eul(X,Y,N)
def eul(X,Y,Z):
    ry=np.arcsin(np.clip(-X[:,2],-1,1)); rx=np.arctan2(Y[:,2],Z[:,2]); rz=np.arctan2(X[:,1],X[:,0]); return np.stack([rx,ry,rz],1)
def scatter(name,P,E,col,land=None,fall=.42,scale=None,seed=0):
    n=len(P); me=bpy.data.meshes.new(name); me.vertices.add(n); me.vertices.foreach_set('co',P.astype(np.float32).ravel())
    def at(k,t,v): a=me.attributes.new(k,t,'POINT'); a.data.foreach_set('vector' if t=='FLOAT_VECTOR' else 'value',v.astype(np.float32).ravel())
    r=np.random.RandomState(seed+9); at('rot','FLOAT_VECTOR',E); at('sc','FLOAT',scale if scale is not None else 1+.09*r.randn(n)); 
    if land is not None: at('land','FLOAT',land); at('spin','FLOAT_VECTOR',r.randn(n,3)*9)
    me.update(); o=link(bpy.data.objects.new(name,me)); g=bpy.data.node_groups.new(name,'GeometryNodeTree')
    g.interface.new_socket('G',in_out='INPUT',socket_type='NodeSocketGeometry'); g.interface.new_socket('G',in_out='OUTPUT',socket_type='NodeSocketGeometry')
    N=g.nodes.new;L=g.links.new; gi=N('NodeGroupInput');go=N('NodeGroupOutput')
    def na(k,t): x=N('GeometryNodeInputNamedAttribute'); x.data_type=t; x.inputs[0].default_value=k; return next(s for s in x.outputs if s.enabled and s.name=='Attribute')
    ci=N('GeometryNodeCollectionInfo'); ci.inputs['Collection'].default_value=col; ci.inputs['Separate Children'].default_value=True; ci.inputs['Reset Children'].default_value=True
    mp=N('GeometryNodeMeshToPoints'); L(gi.outputs[0],mp.inputs[0]); geo=mp.outputs[0]; rot=na('rot','FLOAT_VECTOR'); sc=na('sc','FLOAT')
    if land is not None:
        def M(op,a,b=None):
            x=N('ShaderNodeMath'); x.operation=op
            for i,v in enumerate((a,b)):
                if v is None: continue
                if isinstance(v,(int,float)): x.inputs[i].default_value=v
                else: L(v,x.inputs[i])
            return x.outputs[0]
        t=N('GeometryNodeInputSceneTime').outputs['Seconds']; rem=M('MAXIMUM',M('SUBTRACT',na('land','FLOAT'),t),0)
        # 距落定还剩 rem 秒：离落点的高度 = v*rem - g/2*rem^2 (v=g*fall)
        h=M('SUBTRACT',M('MULTIPLY',rem,98*fall),M('MULTIPLY',M('MULTIPLY',rem,rem),49)); vis=M('LESS_THAN',rem,fall)
        cx=N('ShaderNodeCombineXYZ'); L(h,cx.inputs[2]); sp=N('GeometryNodeSetPosition'); L(geo,sp.inputs[0]); L(cx.outputs[0],sp.inputs['Offset']); geo=sp.outputs[0]
        vm=N('ShaderNodeVectorMath'); vm.operation='SCALE'; L(na('spin','FLOAT_VECTOR'),vm.inputs[0]); L(rem,vm.inputs['Scale']); va=N('ShaderNodeVectorMath'); L(rot,va.inputs[0]); L(vm.outputs[0],va.inputs[1]); rot=va.outputs[0]
        dg=N('GeometryNodeDeleteGeometry'); dg.domain='POINT'; L(geo,dg.inputs[0]); L(M('SUBTRACT',1,vis),dg.inputs[1]); geo=dg.outputs[0]
    io=N('GeometryNodeInstanceOnPoints'); L(geo,io.inputs['Points']); L(ci.outputs[0],io.inputs['Instance']); io.inputs['Pick Instance'].default_value=True
    er=N('FunctionNodeEulerToRotation'); L(rot,er.inputs[0]); L(er.outputs[0],io.inputs['Rotation']); L(sc,io.inputs['Scale']); L(io.outputs[0],go.inputs[0])
    md=o.modifiers.new('g','NODES'); md.node_group=g; return o
def render(path,w,h,spp,frames=None,every=1,mb=False,skip=True):
    s=bpy.context.scene; s.render.resolution_x=w; s.render.resolution_y=h; s.cycles.samples=spp; s.render.use_motion_blur=mb; s.render.motion_blur_shutter=.5; s.render.image_settings.file_format='JPEG' if path.endswith('jpg') else 'PNG'; s.render.image_settings.quality=96
    for f in (frames or [s.frame_current]):
        p=path%f if '%' in path else path
        if skip and frames and os.path.exists(p): continue
        t=time.time(); s.frame_set(f); s.render.filepath=p; bpy.ops.render.render(write_still=True); print('R',p,round(time.time()-t,1),flush=True)
