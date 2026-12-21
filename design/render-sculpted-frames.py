"""Generate Mesht's original sculpted frames, no textures or external models.

blender --background --threads 4 --python design/render-sculpted-frames.py -- /tmp/mesht-frames
Then run design/pack-sculpted-frames.py /tmp/mesht-frames via Python with Pillow.
"""
import math
from math import cos,sin,pi
from pathlib import Path
import random,sys
import bpy
from mathutils import Vector

OUT=Path(sys.argv[sys.argv.index('--')+1]);OUT.mkdir(exist_ok=True,parents=True)
S=2*pi
def material(name,col,metal=0,rough=.35,col2=None,scale=18,grain=(1,1,1),bump=.12):
 m=bpy.data.materials.new(name);m.use_nodes=True;m.diffuse_color=(*col,1)
 nd=m.node_tree.nodes;l=m.node_tree.links;bs=nd.get('Principled BSDF')
 bs.inputs['Base Color'].default_value=(*col,1);bs.inputs['Metallic'].default_value=metal
 bs.inputs['Roughness'].default_value=rough;bs.inputs['Coat Weight'].default_value=.23
 if col2:
  tex=nd.new('ShaderNodeTexNoise');tex.inputs['Scale'].default_value=scale;tex.inputs['Detail'].default_value=3
  coord=nd.new('ShaderNodeTexCoord');vec=nd.new('ShaderNodeVectorMath');vec.operation='MULTIPLY';vec.inputs[1].default_value=grain
  l.new(coord.outputs['Object'],vec.inputs[0]);l.new(vec.outputs[0],tex.inputs['Vector'])
  ramp=nd.new('ShaderNodeValToRGB');ramp.color_ramp.elements[0].position=.2;ramp.color_ramp.elements[0].color=(*col,1)
  ramp.color_ramp.elements[1].position=.83;ramp.color_ramp.elements[1].color=(*col2,1);l.new(tex.outputs['Fac'],ramp.inputs[0]);l.new(ramp.outputs[0],bs.inputs['Base Color'])
  b=nd.new('ShaderNodeBump');b.inputs['Strength'].default_value=bump;b.inputs['Distance'].default_value=.018;l.new(tex.outputs['Fac'],b.inputs['Height']);l.new(b.outputs[0],bs.inputs['Normal'])
 return m
def mesh(name,verts,faces,mat,smooth=True):
 me=bpy.data.meshes.new(name);me.from_pydata(verts,[],faces);me.update()
 obj=bpy.data.objects.new(name,me);bpy.context.collection.objects.link(obj)
 if isinstance(mat,list):
  for m in mat:me.materials.append(m)
 else:me.materials.append(mat)
 for f in me.polygons:f.use_smooth=smooth
 return obj
def ring(profile,mat,n=128,smooth=True):
 pts=[(r*cos(t*S/n),r*sin(t*S/n),z) for r,z in profile for t in range(n)]
 faces=[(q*n+t,q*n+(t+1)%n,((q+1)%len(profile))*n+(t+1)%n,((q+1)%len(profile))*n+t) for q in range(len(profile)) for t in range(n)]
 return mesh('Beveled annulus',pts,faces,mat,smooth)
def ringTube(radius,z,w,mat):return ring([(radius+w*cos(a*S/12),z+w*sin(a*S/12)) for a in range(12)],mat)
def band(inner,outer,mat,zi=.013,zo=.07,n=128):
 edge=min(.018,(outer-inner)/3)
 return ring([(inner,-.028),(outer,-.028),(outer,zo-edge),(outer-edge,zo),(inner+edge,zi),(inner,zi-edge)],mat,n=n)
def curve(name,path,mat,r):
 cr=bpy.data.curves.new(name,'CURVE');cr.dimensions='3D';cr.bevel_depth=r;cr.bevel_resolution=4
 spline=cr.splines.new('POLY');spline.points.add(len(path)-1)
 for p,v in zip(spline.points,path):p.co=(*v,1)
 ob=bpy.data.objects.new(name,cr);bpy.context.collection.objects.link(ob);ob.data.materials.append(mat);return ob
def leaf(name,r,a,z,length,width,theta,mat):
 c=Vector((r*cos(a),r*sin(a),z));p=Vector((cos(theta),sin(theta),0));q=Vector((-sin(theta),cos(theta),0))
 verts=[c-p*length,c-p*.28*length+q*width,c+p*.34*length+q*.76*width,c+p*length,
        c+p*.34*length-q*.76*width,c-p*.28*length-q*width,c+Vector((0,0,width*.6))]
 return mesh(name,verts,[(6,k,(k+1)%6) for k in range(6)],mat,True)
def sphere(r,t,z,size,mat,stretch=None):
 bpy.ops.mesh.primitive_uv_sphere_add(radius=size,segments=16,ring_count=8,location=(r*cos(t),r*sin(t),z))
 ob=bpy.context.object;ob.data.materials.append(mat)
 if stretch:ob.scale=stretch
 for f in ob.data.polygons:f.use_smooth=True
 return ob
def arc_points(r,a,b,z,num):
 return [(r*cos(a+(b-a)*i/(num-1)),r*sin(a+(b-a)*i/(num-1)),z) for i in range(num)]
def light(name,locus,energy,color,size,shape='DISK',size_y=None):
 d=bpy.data.lights.new(name,'AREA');d.energy=energy;d.color=color;d.shape=shape;d.size=size
 if size_y:d.size_y=size_y
 ob=bpy.data.objects.new(name,d);bpy.context.collection.objects.link(ob)
 ob.location=locus;ob.rotation_euler=(-ob.location).to_track_quat('-Z','Y').to_euler()
def setup():
 bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
 sc=bpy.context.scene
 bpy.ops.object.camera_add(location=(0,0,4));cam=bpy.context.object
 cam.rotation_euler=(0,0,0);cam.data.type='ORTHO';cam.data.ortho_scale=2;sc.camera=cam
 sc.render.engine='CYCLES';sc.cycles.samples=56;sc.cycles.use_denoising=False;sc.cycles.max_bounces=6;sc.cycles.glossy_bounces=4
 sc.world.use_nodes=True;sc.world.node_tree.nodes.get('Background').inputs[0].default_value=(.24,.27,.33,1)
 sc.world.node_tree.nodes.get('Background').inputs[1].default_value=.5
 sc.view_settings.view_transform='AgX';sc.view_settings.look='AgX - Medium High Contrast'
 sc.render.resolution_x=360;sc.render.resolution_y=360;sc.render.resolution_percentage=100
 sc.render.film_transparent=True;sc.render.image_settings.file_format='PNG';sc.render.image_settings.color_mode='RGBA'
 light('Large warm key',(-2.2,2.4,3.8),245,(1,.82,.64),3.7)
 light('Cool rim strip',(2.4,1.3,1.8),170,(.57,.79,1),1.2,'RECTANGLE',2.2)
 light('Warm bounce',(-1,-2,1.3),58,(1,.51,.28),1.35)
 light('Front strip',(1.2,-2.1,3.25),110,(1,.91,.8),.9,'RECTANGLE',2.5)
 return sc
def chain(copper):
 # The links are closed oval tubes. Alternating plane normals make neighbours
 # pass through the holes, and light produces their specular hits and occlusion.
 m=material('Hammered copper links',(.51,.21,.068),.86,.28,(.86,.39,.2),31,(1,1,1),.18) if copper else material('Curb silver',(.63,.73,.77),.84,.22,(.89,.94,.98),40,(1,1,1),.08)
 under=material('Recessed support',(.055,.016,.009) if copper else (.047,.055,.067),.45,.49)
 band(.857,.949,under,zi=-.02,zo=-.016)
 N=23 if copper else 22
 if copper:N=24
 for i in range(N):
  a=S*i/N;t=Vector((-sin(a),cos(a),0));outer=Vector((cos(a),sin(a),0))
  tilt=math.radians((20 if copper else 12) if i%2==0 else (66 if copper else -65))
  u=outer*cos(tilt)+Vector((0,0,sin(tilt)));center=outer*.907+Vector((0,0,.068))
  pts=[center+t*(.15*cos(o*S/48))+u*((.056 if copper else .060)*sin(o*S/48)) for o in range(48)]
  cr=curve('Closed link %02d'%i,pts,m,.024 if copper else .026);cr.data.splines[0].use_cyclic_u=True
 if copper:
  patina=material('Dark copper oxidation',(.17,.3,.22),.6,.33)
  for i in range(24):
   if i%3==0:
    a=S*(i+.22)/24;sphere(.905,a,.122,.016,patina,(1.2,.65,.5))
def bronze():
 metal=material('Oxidized bronze',(.23,.095,.028),.85,.28,(.36,.45,.26),26,(1.3,1.3,1),.28)
 pat=material('Oxide recesses',(.049,.135,.11),.57,.54,(.185,.29,.19),17)
 edge=material('Antiqued brass edges',(.52,.28,.09),.78,.26)
 band(.822,.975,metal,zi=.03,zo=.084)
 ringTube(.837,.058,.015,edge);ringTube(.955,.078,.016,edge)
 for i in range(16):
  a=i*S/16
  ax=a+S/32
  curve('Recessed radial seam',[(r*cos(ax),r*sin(ax),z) for r,z in [(.851,.056),(.888,.064),(.927,.08),(.944,.08)]],pat,.006)
  sphere(.897,a,.088,.028,pat,(1,1,.48));sphere(.897,a,.105,.017,edge,(1,1,.49))
def walnut():
 wood=material('Oil-finished walnut',(.032,.014,.007),.04,.41,(.22,.094,.035),6,(5,31,3),.19)
 edge=material('End grain',(.056,.026,.014),0,.44,(.15,.082,.041),15,(5,18,4))
 brass=material('Carving foil',(.37,.2,.063),.66,.35)
 band(.808,.971,wood,zi=.026,zo=.069)
 ringTube(.827,.051,.018,edge);ringTube(.953,.077,.022,wood);ringTube(.854,.062,.007,brass)
 for i in range(20):
  a=i*S/20
  for s in [-1,1]:
   leaf('Inlaid carved walnut leaf',.897,a+s*.015,.069,.061,.013,a+pi/2+s*.58,brass)
   curve('Carved vein',arc_points(.915,a-.022,a+.041,.079,5),edge,.003)
def limestone():
 cream=material('Tool-cut limestone',(.42,.34,.22),.03,.68,(.76,.655,.48),12,bump=.2)
 grout=material('Deep seams',(.13,.11,.08),0,.75)
 edge=material('Polished travertine',(.39,.31,.21),.06,.52,(.71,.56,.4),22,bump=.24)
 band(.81,.958,grout,zi=-.024,zo=-.016)
 ringTube(.826,.058,.019,edge)
 N=16
 for j in range(N):
  a=j*S/N;r0=.845;r1=.972;rng=random.Random(j+853);d=S/N*.425
  top=.09+rng.uniform(-.015,.013)
  profile=[(r0+.02,-d),(r1-.022,-d),(r1,-d+.029),(r1,d-.02),(r1-.019,d),(r0+.015,d),(r0,d-.031),(r0,-d+.021)]
  pts=[(r*cos(a+t),r*sin(a+t),z) for z in [.003,top-.036,top] for r,t in profile]
  for k in range(16,24):
   x,y,z=pts[k];rad=math.hypot(x,y);nor=math.atan2(y,x);rad=rad+(.014 if rad<.9 else -.014);nor=a+(nor-a)*.85
   pts[k]=(rad*cos(nor),rad*sin(nor),z)
  mesh('Hand cut limestone block',pts,[tuple(range(16,24))]+[(i*8+k,i*8+(k+1)%8,(i+1)*8+(k+1)%8,(i+1)*8+k) for i in [0,1] for k in range(8)],cream,False)
  for k in range(3):
   tt=a+rng.uniform(-d*.7,d*.65);rs=.903+rng.uniform(-.019,.025)
   curve('Tip of chisel',[(rs*cos(tt),rs*sin(tt),top+.001),((rs+.011)*cos(tt+.005),(rs+.011)*sin(tt+.005),top+.001)],edge,.0027)
def slate():
 stone=material('Midnight slate',(.041,.06,.085),.25,.34,(.13,.185,.21),31,(1,1,1),.31)
 gold=material('Hairline bronze repair',(.46,.19,.026),.77,.25)
 band(.817,.975,stone,zi=.03,zo=.081,n=34)
 ringTube(.826,.045,.009,gold)
 for j in range(12):
  a=S*j/12;rng=random.Random(j+82)
  pts=[(r*cos(a+d),r*sin(a+d),.034+(r-.824)*.53) for r,d in [(.83,0),(.86,-.027),(.891,.009),(.908,.006),(.927,.026),(.959,.038)]]
  curve('Bronze fault line',pts,gold,rng.uniform(.004,.006))
 # Four low inlaid square studs break the circular slate.
 for i in range(4):
  a=i*S/4+pi/4;b=sphere(.9,a,.079,.031,gold,(1,.68,.5))
def brass():
 m=material('Machined brass',(.69,.355,.072),.83,.24)
 dark=material('Deep grooves',(.1,.04,.018),.65,.43)
 polish=material('Machined rim',(.82,.59,.22),.82,.22)
 band(.817,.926,m,zi=.042,zo=.085);ringTube(.832,.061,.016,polish);ringTube(.86,.064,.007,dark)
 for i in range(24):
  a=i*S/24;d=S/24*.32
  vs=[(r*cos(a+t),r*sin(a+t),z) for z in [0,.063] for r,t in [(.907,-d),(.987,-d*.72),(.987,d*.72),(.907,d)]]
  mesh('Gear tooth',vs,[(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],m,False)
  if i%6==0:
   ob=sphere(.903,a,.088,.028,polish,(1,1,.43))
   curve('Set screw slot',[(.903*cos(a+t),.903*sin(a+t),.101) for t in (-.019,.019)],dark,.0049)
  else:
   curve('Dial tick',[(r*cos(a),r*sin(a),z) for r,z in [(.88,.074),(.901,.08)]],dark,.004)
def glass():
 obsidian=material('Enamel bed',(.047,.063,.071),.59,.23)
 mats=[material('Colored glass facet',c,.57,.17) for c in [(.035,.22,.21),(.067,.46,.39),(.41,.59,.4),(.017,.12,.17)]]
 rim=material('Pewter',(.28,.39,.37),.78,.21)
 band(.813,.967,obsidian,zi=.036,zo=.062);ringTube(.82,.043,.012,rim)
 N=26
 for j in range(N):
  a=j*S/N;d=S/N*.465
  outline=[(.837,-d*.75),(.869,-d),(.945,-d),(.97,-d*.48),(.977,d*.5),(.949,d),(.867,d),(.836,d*.65)]
  vs=[(r*cos(a+t),r*sin(a+t),.043) for r,t in outline]
  vs.extend([(.887*cos(a-.02),.887*sin(a-.02),.12),(.938*cos(a+.016),.938*sin(a+.016),.105)])
  f=[(0,1,8),(1,2,9,8),(2,3,9),(3,4,9),(4,5,9),(5,6,8,9),(6,7,8),(7,0,8)]
  ob=mesh('Cut geometric glass tile',vs,f,mats,False)
  for i,face in enumerate(ob.data.polygons):face.material_index=(i+j)%len(mats)

for i,fn in enumerate([lambda:chain(False),lambda:chain(True),bronze,walnut,limestone,slate,brass,glass]):
 sc=setup();fn();sc.render.filepath=str(OUT/f'{i}.png');bpy.ops.render.render(write_still=True)
