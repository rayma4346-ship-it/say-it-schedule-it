from cap import *
s=reset(); s.world.node_tree.nodes['Background'].inputs[1].default_value=.25; W=wood(dark=.7); R=rice_mat(); box('table',(60,24,.6),(0,4,-.3),W,.08)
g=grain(1,R,True); g.location=(0,0,.0105); g.rotation_euler=(0,0,.35)
l=bpy.data.lights.new('s','SPOT'); l.energy=950; l.color=(1,.74,.46); l.spot_size=.30; l.spot_blend=1; l.shadow_soft_size=.18; o=link(bpy.data.objects.new('s',l)); o.location=(1.3,1.9,3.6); aim(o,(0,0,0))
c=camera(50,.30); shot(c,1,(-.10,-1.50,.62),(0,.0,.155),focus=(0,-.005,.012)); main()
