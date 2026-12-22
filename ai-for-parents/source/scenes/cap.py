from lib import *
def capsule(a,b,r1,r2,m,seg=24,name='cap'):
    a,b=Vector(a),Vector(b); d=b-a; L=d.length; pr=[]
    for i in range(9): q=-math.pi/2+math.pi/2*i/8; pr.append((max(0,r1*math.cos(q)),r1*math.sin(q)))
    for i in range(9): q=math.pi/2*i/8; pr.append((max(0,r2*math.cos(q)),L+r2*math.sin(q)))
    o=lathe(name,pr,a,m,seg); o.rotation_mode='QUATERNION'; o.rotation_quaternion=d.to_track_quat('Z','Y'); return o
def main(F1=61):
    a=sys.argv
    if len(a)>5: render(a[1],int(a[2]),int(a[3]),int(a[4]),[int(x) for x in a[5].split(',')] if '-' not in a[5] else list(range(int(a[5].split('-')[0]),int(a[5].split('-')[1])+1)))
