"""Twenty original tabletop sculptures for the Bureau of Stamps.
Blender 4.x: blender -b -t 3 -P design/engravers/render.py -- /tmp/mesht-studies [1…20]
Uses shared Mesht shape/metal primitives (no external models or network).
"""
import sys,math,random,bpy
from pathlib import Path
from mathutils import Vector
from math import sin,cos,pi,sqrt
D=Path(__file__).resolve().parent
exec(compile((D.parent/'editions/sculpt.py').read_text(),'sculpt.py','exec'))
def loop(n,fn,r,m,closed=True,N=144):
 return lines(n,[fn(C*i/(N if closed else N-1)) for i in range(N)],r,m,closed)
def ellipse(x,y,z,rx,ry,r,m,angle=0,tilt=0):
 u=Vector((cos(angle),sin(angle),0));v=Vector((-sin(angle)*cos(tilt),cos(angle)*cos(tilt),sin(tilt)))
 return loop('Bent rod',lambda t:Vector((x,y,z))+rx*cos(t)*u+ry*sin(t)*v,r,m)
def badge(x,y,z,r,m):
 cyl('Die',x,y,z,r,.12,m);ring('Milled edge',x,y,z+.13,r*.92,nickel,.022)
def poly(n,p,m,dep=.09):
 v=[(x,y,z+dep*i) for i in (0,1) for x,y,z in p];l=len(p)
 f=[tuple(reversed(range(l))),tuple(range(l,2*l))]+[(i,(i+1)%l,l+(i+1)%l,l+i) for i in range(l)]
 return mesh(n,v,f,m,bevel=.012)
def branch(x,y,z,d,a,length,r,m):
 return lines('Tine',[(x+length*t*cos(a),y+length*t*sin(a),z+d*(t*t)) for t in (0,.25,.5,.75,1)],r,m)
def study(i):
 # Each edition is a different object or assembly rather than a palette variant.
 if i==1:
  for k in range(7):
   x=(k-3)*.65;ellipse(x,.19*sin(k*.85),.3+.10*sin(k*.8),.54,.34,.102,nickel if k!=3 else brass,.17*cos(k*.85),1.04 if k%2 else -.06)
 elif i==2:
  for k in range(3):
   a=k*C/3;ellipse(.38*cos(a),.38*sin(a),.47,.96,.71,.12,[nickel,redmetal,brass][k],a+.2,(-.54,.49,.71)[k])
 elif i==3:
  for k in range(3):
   loop('Three strand eye',lambda t:((1.10+.22*cos(t*5+k*C/3))*cos(t),(1.10+.22*cos(t*5+k*C/3))*sin(t),.4+.22*sin(t*5+k*C/3)),.092,[brass,redmetal,nickel][k])
 elif i==4:
  loop('Trefoil cable',lambda t:((1+.43*cos(3*t))*cos(2*t),(1+.43*cos(3*t))*sin(2*t),.55+.42*sin(3*t)),.153,nickel)
  loop('Engraved seam',lambda t:((1+.43*cos(3*t))*cos(2*t),(1+.43*cos(3*t))*sin(2*t),.665+.42*sin(3*t)),.021,brass)
 elif i==5:
  for row in range(3):
   for j in range(5-row):
    x=(j-(4-row)/2)*.61;y=(row-1)*.54;ellipse(x,y,.27+.04*row,.40,.30,.055,nickel if row%2==0 else brass,(1 if (row+j)%2 else -1)*.42,(-1 if row%2 else 1)*.58)
 elif i==6:
  # Nine tapered voussoirs follow a real semicircular arch. Shallow solid relief.
  for k in range(11):
   a=k*pi/11+.012;b=(k+1)*pi/11-.012;poly('Arch stone',[(r*cos(t),r*sin(t)-.35,0) for t,r in [(a,1.24),(b,1.24),(b,.83),(a,.83)]],stone if k!=5 else brass,.27 if k!=5 else .36)
  for x in (-1.02,1.02):
   for k in range(3):cube('Pier',(x,-.55-k*.24,.13),(.44,.22,.26),stone,.02)
   cube('Plinth',(x,-1.18,.15),(.66,.16,.3),brass,.023)
 elif i==7:
  # Helicoidal model with individual treads and balusters.
  for k in range(24):
   a=k*C/27;b=a+.23;z=k*.033
   poly('Spiral tread',[(r*cos(t),r*sin(t),z) for t,r in [(a,.27),(a,1.22),(b,1.22),(b,.27)]],stone,.06)
   rod('Baluster',(1.18*cos(a),1.18*sin(a),z),(1.18*cos(a),1.18*sin(a),z+.34),.018,brass)
  loop('Handrail',lambda t:(1.18*cos(t*.85),1.18*sin(t*.85),.34+.759*t/C),.035,brass,False)
  cyl('Central pole',0,0,0,.14,1.15,nickel)
 elif i==8:
  for j in range(-4,5):
   x=j*.30
   lines('Rib of vault',[(x,-1.3+2.60*k/40,.12+.71*sin(pi*k/40)*(1-.18*abs(j)/4)) for k in range(41)],.09,stone)
  for side in (-1,1):
   lines('Diagonal rib',[(1.2*(k/30*2-1),side*1.3*(k/30*2-1),.18+.82*sin(pi*k/30)) for k in range(31)],.085,brass)
  sphere('Boss',(0,0,1.05),(.19,.19,.09),brass)
 elif i==9:
  cube('Entablature',(0,.79,.2),(3.1,.38,.36),stone,.06)
  for s in (-1,1):
   loop('Ionic volute',lambda t:(s*(.95+(.045+.4*t/C)*cos(2.2*t)),.38+(.045+.4*t/C)*sin(2.2*t),.29),.076,brass,False)
  for k in range(8):
   x=(k-3.5)*.216;rod('Flute',(x,-1.07,0.12),(x,.42,.12),.09,stone)
  cube('Abacus',(0,.12,.19),(1.86,.18,.29),stone,.04)
 elif i==10:
  for k in range(20):
   a=C*k/20+.013;b=C*(k+1)/20-.013
   poly('Radial voussoir',[(r*cos(t),r*sin(t),.05+.12*cos(t-.65)) for t,r in [(a,1.32),(b,1.32),(b,.74),(a,.74)]],stone if k%5 else brass,.16)
  ring('Inner reveal',0,0,.13,.69,brass,.055)
 elif i==11:
  sphere('Scarab thorax',(0,.52,.33),(.37,.32,.28),jade);sphere('Scarab head',(0,.86,.27),(.24,.23,.18),brass)
  for s in (-1,1):
   o=sphere('Polished elytron',(s*.24,-.12,.34),(.25,.68,.26),jade);o.rotation_euler.z=-s*.12
   for k in range(3):
    y=.48-k*.36;lines('Articulated insect leg',[(s*.31,y,.29),(s*.62,y+.19,.12),(s*.89,y-.12,.06),(s*.97,y-.11,.09)],.038,brass)
    lines('Carapace channel',[(s*(.18+.09*k)*(1-.60*t),.38-1.0*t,.53-.10*(t-.5)**2) for t in (0,.25,.5,.75,1)],.014,brass)
 elif i==12:
  for s in (-1,1):
   for lower in (False,True):
    p=[(.09,.18),(1,.99),(1.55,1.19),(1.39,.42),(.91,-.06),(.24,-.18)] if not lower else [(.08,-.09),(.99,.00),(1.18,-.34),(.96,-.91),(.63,-1.07),(.28,-.48)]
    poly('Copperplate wing',[(s*x,y,.1+.11*x) for x,y in p],redmetal if lower else brass,.05)
    for x,y in p[1:-1]:lines('Wing vein',[(s*.11,.01,.23),(s*x*.61,y*.48,.30),(s*x,y,.27+.11*x)],.019,ink)
   lines('Antenna',[(0,.48,.32),(s*.12,.72,.27),(s*.29,.83,.31)],.024,brass)
  sphere('Thorax',(0,0,.26),(.14,.68,.14),graph)
 elif i==13:
  sphere('Fish',(0,0,.3),(1.14,.47,.23),nickel)
  poly('Forked caudal fin',[(x,y,.18) for x,y in [(-.82,0),(-1.61,.62),(-1.52,.04),(-1.65,-.54)]],redmetal,.12)
  for k in range(6):
   x=-.64+k*.19;lines('Scale etching',[(x+.10*(1-t*t),t*.38,.48+.042*(1-t*t)) for t in (-1,-.5,0,.5,1)],.019,brass)
  sphere('Eye',(.75,.11,.44),(.10,.10,.08),graph);sphere('Catchlight',(.76,.12,.52),(.039,.039,.022),brass)
  poly('Dorsal fin',[(x,y,.14) for x,y in [(-.65,.24),(-.56,.70),(.35,.38)]],redmetal)
 elif i==14:
  # Nautilus cross section with radial pearlescent septa.
  loop('Spiral lip',lambda t:(.16*math.exp(.164*2*t)*cos(2*t),.16*math.exp(.164*2*t)*sin(2*t),.24+.12*t/C),.08,brass,False)
  for k in range(20):
   a=1+k*.59;r=.16*math.exp(.164*a);rr=.16*math.exp(.164*(a-C))
   lines('Septa',[(r*cos(a),r*sin(a),.29),(r*.54*cos(a-.13),r*.54*sin(a-.13),.34),(rr*cos(a),rr*sin(a),.29)],.034,stone)
 elif i==15:
  for s in (-1,1):
   p=[(.10,-.33),(.49,-.02),(.68,.35),(.75,.85),(.66,1.16)]
   lines('Antler beam',[(s*x,y,.20+.12*y) for x,y in p],.074,brass)
   for x,y,u,v in [(.42,-.03,.82,.16),(.60,.24,1.02,.57),(.69,.50,1.17,.82),(.72,.74,.98,1.14)]:
    lines('Antler bifurcation',[(s*x,y,.22),(s*u,v,.28)],.046,brass)
   poly('Ear',[(s*x,y,.14) for x,y in [(.12,-.22),(.64,-.10),(.45,-.48),(.18,-.54)]],redmetal)
  poly('Stag mask',[(x,y,.18) for x,y in [(-.32,-.20),(.32,-.20),(.23,-.81),(0,-1.24),(-.23,-.81)]],stone,.14)
  for x in (-.185,.185):sphere('Eye',(x,-.50,.34),(.045,.065,.028),graph)
 elif i==16:
  for s in range(4):ellipse(0,0,.71,1.15,1.15,.053,[brass,redmetal,nickel,jade][s],s*pi/4,.34+s*.32)
  rod('Pole',(-.76,-.8,.14),(.76,.8,1.38),.045,nickel);sphere('Terra',(0,0,.72),(.32,.32,.32),stone)
 elif i==17:
  for k,(x,y,r,h,lean) in enumerate([(-.48,.24,.41,1.25,-.36),(.12,.06,.48,1.84,.12),(.59,.22,.31,1.07,.42),(-.08,-.50,.31,.89,-.24),(-.71,-.25,.25,.66,-.42)]):
   N=6;v=[(r*cos(t*C/N)+x+lean*z,r*sin(t*C/N)+y,z) for z in (.0,h*.72) for t in range(N)]+[(x+lean*h,y+.09,h)];f=[(t,(t+1)%N,N+(t+1)%N,N+t) for t in range(N)]+[(N+t,N+(t+1)%N,2*N) for t in range(N)]
   o=mesh('Cleaved crystal',v,f,jade,bevel=.018);o.data.materials.append(brass)
   if k==1:o.data.polygons[4].material_index=1
 elif i==18:
  for k in range(7):
   def rr(t):return 1.22*(1-.092*k)*(1+.11*sin(3*t)+.06*cos(5*t))
   loop('Agate growth band',lambda t:(rr(t)*cos(t),rr(t)*sin(t)*.77,.12+k*.044),.085,[stone,jade,nickel,redmetal,stone,brass,jade][k])
  sphere('Nucleus',(0,.0,.22),(.36,.22,.24),jade)
 elif i==19:
  cyl('Astronomical medal',0,0,0,1.23,.12,graph);ring('Reeded rim',0,0,.15,1.16,brass,.028)
  sphere('Moon',(0,0,.14),(.81,.81,.29),stone)
  for x,y,r in [(-.28,-.23,.14),(.21,.32,.12),(.38,-.16,.09),(-.39,.12,.075),(.02,.07,.07)]:
   ring('Crater',x,y,.14+.29*sqrt(1-(x*x+y*y)/.81**2),r,pale,.023)
  for k in range(56):
   a=C*k/56;rod('Dial marker',(.98*cos(a),.98*sin(a),.14),((1.10 if k%7==0 else 1.05)*cos(a),(1.10 if k%7==0 else 1.05)*sin(a),.14),.012,brass)
 elif i==20:
  ring('External hoop',0,0,.16,1.21,nickel,.081)
  for j in range(8):
   a=j*C/8
   poly('Iris leaf',[(r*cos(a+off),r*sin(a+off),.10+z) for off,r,z in [(0,1.15,0),(.68,1.14,.02),(1.10,.44,.12),(.32,.40,.07),(.09,.69,.02)]],(brass,redmetal,nickel,jade)[j%4],.076)
   sphere('Pivot',(1.01*cos(a+.18),1.01*sin(a+.18),.26),(.051,.051,.035),brass)
def look(o,p):o.rotation_euler=(Vector(p)-o.location).to_track_quat('-Z','Y').to_euler()
def render(i,dest):
 bpy.ops.wm.read_factory_settings(use_empty=True);s=bpy.context.scene
 s.render.engine='CYCLES';s.cycles.samples=22;s.cycles.max_bounces=4;s.cycles.use_denoising=False;s.cycles.seed=11;s.render.threads_mode='FIXED';s.render.threads=3
 s.render.resolution_x=540;s.render.resolution_y=342;s.render.resolution_percentage=100;s.render.film_transparent=True
 s.render.image_settings.file_format='PNG';s.render.image_settings.color_mode='RGBA';s.render.filepath=str(dest/f'{i:02}.png')
 s.world=bpy.data.worlds.new('Studio');s.world.use_nodes=True;s.world.node_tree.nodes['Background'].inputs['Color'].default_value=(.24,.27,.32,1);s.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.65;s.view_settings.view_transform='AgX';s.view_settings.look='AgX - Medium High Contrast'
 base_materials();global stone,redmetal,jade
 stone=mat('Limestone','e9d8b8',.13,.37,.14,'b9af95',9)
 redmetal=mat('Rose gold','a55739',.74,.25,.04,'e3a978',6)
 jade=mat('Bottle enamel','194b47',.52,.24,.085,'579e86',8)
 study(i)
 for p,power,w,h,col in [((-3.2,-4.2,6.2),820,4.2,1.6,(1,.91,.77)),((2.3,4,5),1100,2.4,4.6,(1,.94,.88)),((4,-.7,3),510,1.1,3.8,(.68,.78,1))]:
  d=bpy.data.lights.new('Stripbox','AREA');d.shape='RECTANGLE';d.energy=power;d.size=w;d.size_y=h;d.color=col
  o=bpy.data.objects.new('Stripbox',d);s.collection.objects.link(o);o.location=p;look(o,(0,0,.37))
 cam=bpy.data.cameras.new('Studio');o=bpy.data.objects.new('Camera',cam);s.collection.objects.link(o);s.camera=o;u=Vector((.11,-.53,1.00)).normalized();rr=Vector((-u.y,u.x,0)).normalized();up=u.cross(rr).normalized()
 bpy.context.view_layer.update();pts=[ob.matrix_world@Vector(p) for ob in s.objects if ob.type in ('MESH','CURVE') for p in ob.bound_box];xs=[p.dot(rr) for p in pts];ys=[p.dot(up) for p in pts]
 c=rr*((min(xs)+max(xs))/2)+up*((min(ys)+max(ys))/2);o.location=c+9*u;look(o,c);cam.type='ORTHO';cam.ortho_scale=max(max(xs)-min(xs),(max(ys)-min(ys))*540/342)*1.10
 bpy.ops.render.render(write_still=True)
args=sys.argv[sys.argv.index('--')+1:];dest=Path(args[0]);dest.mkdir(parents=True,exist_ok=True)
for idx in (list(map(int,args[1:])) or range(1,21)):render(idx,dest)
