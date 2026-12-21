"""Reproducible, original 3D Mesht wallpaper assets (Blender 4.x).
Run with Blender's background Python; usage is in design/atlas/README.md.
"""
import bpy
import sys
import math
import random
from mathutils import Vector
from pathlib import Path
from math import sin,cos,pi

def srgb(hexstr):
    s=[int(hexstr[i:i+2],16)/255 for i in (0,2,4)]
    return tuple((v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4) for v in s)

def mat(name,hx,metal=0.,rough=.46,emission=0.,bump=0.,trans=0.,alpha=1.):
    rgba=srgb(hx)+(1.,)
    m=bpy.data.materials.new(name);m.diffuse_color=rgba;m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=rgba
    for k,v in [('Metallic',metal),('Roughness',rough),('Emission Strength',emission),('Transmission Weight',trans),('Alpha',alpha)]:p.inputs[k].default_value=v
    p.inputs['Emission Color'].default_value=rgba
    if bump:
        n=m.node_tree.nodes.new('ShaderNodeTexNoise');n.inputs['Scale'].default_value=104;n.inputs['Detail'].default_value=2.
        b=m.node_tree.nodes.new('ShaderNodeBump');b.inputs['Strength'].default_value=bump;b.inputs['Distance'].default_value=.04
        m.node_tree.links.new(n.outputs['Fac'],b.inputs['Height']);m.node_tree.links.new(b.outputs['Normal'],p.inputs['Normal'])
    return m

def bevel(o,b):
    if b:
        m=o.modifiers.new('Finished edge','BEVEL');m.width=b;m.segments=3
        n=o.modifiers.new('Weighted normals','WEIGHTED_NORMAL');n.keep_sharp=True
    return o

def box(name,xyz,dim,m,b=.045,r=0):
    bpy.ops.mesh.primitive_cube_add(size=1,location=xyz)
    o=bpy.context.object;o.name=name;o.dimensions=dim;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    o.rotation_euler.z=r;o.data.materials.append(m);return bevel(o,b)

def poly(name,coords,faces,m,b=.02):
    me=bpy.data.meshes.new(name);me.from_pydata(coords,[],faces);me.update()
    o=bpy.data.objects.new(name,me);bpy.context.collection.objects.link(o);o.data.materials.append(m)
    return bevel(o,b)

def cyl(name,xyz,r,d,m,b=.03,verts=72):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts,radius=r,depth=d,location=xyz)
    o=bpy.context.object;o.name=name;o.data.materials.append(m);bevel(o,b)
    for f in o.data.polygons:
        if len(f.vertices)==4:f.use_smooth=True
    return o

def gem(name,xyz,dim,m):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2,radius=1,location=xyz)
    o=bpy.context.object;o.name=name;o.scale=dim;o.data.materials.append(m)
    return o

def orb(name,xyz,dim,m):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32,ring_count=16,radius=1,location=xyz)
    o=bpy.context.object;o.name=name;o.scale=dim;o.data.materials.append(m)
    for p in o.data.polygons:p.use_smooth=True
    return o

def tube(name,coords,rad,m,loop=False):
    c=bpy.data.curves.new(name,'CURVE');c.dimensions='3D';c.resolution_u=12;c.bevel_depth=rad;c.bevel_resolution=3
    sp=c.splines.new('POLY');sp.points.add(len(coords)-1)
    for i,xyz in enumerate(coords):sp.points[i].co=(*xyz,1)
    sp.use_cyclic_u=loop
    o=bpy.data.objects.new(name,c);bpy.context.collection.objects.link(o);o.data.materials.append(m);return o

def ring(name,x,y,z,r,m,t=.027,ry=None,tilt=0,phase=0,a0=0,a1=6.283185307):
    ry=ry or r;pts=[]
    for i in range(97):
        a=a0+(a1-a0)*i/96;px=r*cos(a);py=ry*sin(a);pz=py*sin(tilt);py*=cos(tilt)
        pts.append((x+px*cos(phase)-py*sin(phase),y+px*sin(phase)+py*cos(phase),z+pz))
    return tube(name,pts,t,m,abs(a1-a0-2*pi)<.01)

def book(x,y,z,w,h,d,c,p,a=0):
    box('Lower cover',(x,y,z),(w,h,.09),c,.035,a)
    box('Page block',(x,y,z+d/2),(w-.11,h-.09,d-.1),p,.04,a)
    box('Upper cover',(x,y,z+d),(w,h,.11),c,.04,a)
    for ii in range(4):
        pos=.16+ii*.045
        def rot(j,k):return (x+j*cos(a)-k*sin(a),y+j*sin(a)+k*cos(a),z+pos)
        tube('Paper edge',[rot(-w*.44,-h*.5+.04),rot(w*.45,-h*.5+.04)],.009,c)
    return z+d

def leaf(x,y,z,length,w,rot,m,bend=.24):
    coords=[]
    for i in range(9):
        t=i/8;l=t*length;wid=w*sin(pi*t)**.7
        for p in (-1,0,1):coords.append((x+l*cos(rot)-p*wid*sin(rot),y+l*sin(rot)+p*wid*cos(rot),z+bend*sin(pi*t)+.06*t*(1-abs(p))))
    fs=[(i*3+j,i*3+j+3,i*3+j+4,i*3+j+1) for i in range(8) for j in range(2)]
    o=poly('Paper leaf',coords,fs,m,0)
    sol=o.modifiers.new('Thickness','SOLIDIFY');sol.thickness=.025
    return o

def cards(name,x,y,z,w,h,p,ink,angle=0,n=4,edge=True):
    box(name,(x,y,z),(w,h,.085),p,.028,angle)
    if edge:
        def nav(a,b):return(x+a*cos(angle)-b*sin(angle),y+a*sin(angle)+b*cos(angle),z+.048)
        tube('Blind deboss',[nav(-w*.42,-h*.36),nav(w*.42,-h*.36),nav(w*.42,h*.36),nav(-w*.42,h*.36)],.011,ink,True)
        for i in range(n):
            t=h*(.25-i*.12)
            tube('Letterpress lines',[nav(-w*.32,t),nav(w*(.28-(i%3)*.07),t)],.014,ink)

def paper():
    cream=mat('Cotton rag','e2c99e',rough=.58,bump=.2); linen=mat('Warm grey linen','9b7565',rough=.68,bump=.32)
    ivory=mat('Letter ivory','f6e5c4',rough=.54,bump=.2); edge=mat('Fold shadow','b78f63',rough=.58); wax=mat('Bordeaux wax','944442',.18,.26)
    book(-.85,.35,.08,4.35,2.7,.32,linen,cream,.19)
    cards('Loose embossed letter',.38,1.05,.51,3.8,2.0,ivory,edge,-.15,5)
    x,y,z=1,-.38,.67
    box('Envelope body',(x,y,z),(4.5,2.7,.16),cream,.07,-.12)
    def orient(a,b,c):return(x+a*cos(-.12)-b*sin(-.12),y+a*sin(-.12)+b*cos(-.12),z+c)
    W,H=2.15,1.23
    poly('Press-fold flap',[orient(-W,H,.09),orient(W,H,.09),orient(.2,-.37,.17)],[(0,1,2)],ivory)
    for d in (-1,1):
        tube('Fold',[orient(d*W,-H,.084),orient(.17,-.37,.143),orient(d*W,H,.09)],.018,edge)
    o=cyl('Wax seal',orient(.18,-.34,.203),.385,.12,wax,.06,verts=47)
    ring('Seal bevel',*orient(.18,-.34,.27),.285,edge,.018)
    tube('Mesht wax mark',[orient(-.02,-.48,.275),orient(.06,-.22,.275),orient(.14,-.38,.275),orient(.23,-.20,.275),orient(.35,-.43,.275)],.023,ivory)

def manuscript():
    jade=mat('Celadon inkstone','5b7765',.13,.37,bump=.17); ink=mat('Dense black ink','172b23',.2,.26)
    paper=mat('Silk paper','e8d8a6',rough=.68,bump=.19); wood=mat('Lacquered shaft','745343',.21,.38); cinn=mat('Cinnabar','a04b3d',.25,.33)
    cards('Manuscript sheet',-.75,.25,.24,5.25,2.9,paper,wood,.13,2)
    for x,y,a in [(-2.2,.61,1.62),(-1.6,1.31,1.7)]:
        o=cyl('Manuscript scroll',(x,y,.38),.22,2.85,paper,.024)
        o.rotation_euler=(pi/2,0,a)
        for sign in (-1,1):
            ring('Scroll rod lip',x+sign*1.39*sin(a),y-sign*1.39*cos(a),.38,.19,wood,.025,tilt=pi/2,phase=a)
    box('Stone tray',(1.41,.4,.24),(2.65,2.08,.44),jade,.17,.1)
    cyl('Ink pool',(1.43,.39,.492),.68,.055,ink,.02)
    ring('Carved moat',1.43,.39,.51,.73,jade,.06)
    tube('Brush shaft',[(-1.52,-1.34,.48),(2.82,-.36,.63)],.067,wood)
    tube('Brush ferrule',[(1.94,-.55,.59),(2.31,-.48,.61)],.08,cinn)
    leaf(2.27,-.48,.57,.67,.092,.23,ink,.015)
    box('Signature stamp',(2.4,1.76,.39),(.55,.53,.74),cinn,.05,.30)
    for i in range(4):leaf(-1.55+i*.42,-.19+i*.25,.3,.85,.105,[-.62,.49,-.40,.75][i],jade,.10)

def archive():
    slate=mat('Satin graphite','43484d',.72,.35,bump=.21); black=mat('Anodized black','24272c',.66,.35); silver=mat('Brushed aluminium','939995',.72,.32,bump=.13); label=mat('Catalogue label','dcd9ce',.07,.62)
    for i in range(3):box('Microfilm file',(-2+.14*i,.31+.4*i,.13+i*.18),(2.8,1.91,.20),slate,.055,.17+i*.08)
    cards('Inventory card',-1.6,1.1,.64,2.3,1.2,label,black,-.17,4)
    for z in (.19,.48):
        cyl('Film reel',(.72,.21,z),1.45,.16,black,.045)
        ring('Spun aluminium rim',.72,.21,z+.1,1.37,silver,.045)
    cyl('Centre axle',(.72,.21,.65),.37,.36,slate,.05)
    ring('Inside reel engraving',.72,.21,.581,1.09,slate,.02)
    ring('Spindle',.72,.21,.843,.19,silver,.024)
    for j in range(6):
        a=j*pi/3
        cyl('Reel cutout',(.72+.83*cos(a),.21+.83*sin(a),.58),.25,.017,slate,.02,verts=32)
    for i in range(11):
        x=-.49+i*.28;y=-1.52+.17*cos(i*.53);z=.1+.043*i
        box('Film strip',(x,y,z),(.32,.43,.042),black,.015,.05)
        for j in (-1,1):box('Film perforation',(x,y+j*.16,z+.023),(.078,.055,.011),silver,.01)
        box('Microfilm image',(x,y,z+.016),(.14,.19,.015),slate,.018)

def cyanotype():
    slate=mat('Enamel blue','204975',.45,.37,bump=.19); crystal=mat('Machined cyan','85d0e6',.55,.28)
    white=mat('Engraved scale','d6edf0',.23,.38); deep=mat('Blueprint stock','234a70',.12,.6,bump=.24)
    cards('Blueprint',-1.25,-.53,.1,3.7,2.55,deep,crystal,-.27,5)
    box('Instrument saddle',(.8,.52,.25),(3.55,2.64,.42),slate,.16,.12)
    ring('Astrolabe outer',.81,.58,1.12,1.54,crystal,.095,tilt=.56,phase=.08)
    ring('Astrolabe fine inner',.81,.58,1.12,1.31,white,.04,tilt=.56,phase=.08)
    ring('Ecliptic hoop',.81,.58,1.12,.94,crystal,.055,tilt=-.48,phase=.78)
    ring('Pivot hoop',.81,.58,1.12,.75,white,.044,tilt=1.0,phase=-.4)
    orb('Centre globe',(.81,.58,1.12),(.59,.59,.59),slate)
    ring('Equatorial engraving',.81,.58,1.12,.60,crystal,.021,tilt=.4,phase=1.31)
    for i in range(24):
        a=i*pi/12;x,y,z=.81+1.49*cos(a),.58+1.27*sin(a),1.15+.78*sin(a)
        orb('Division counter',(x,y,z),(.023,.023,.023),white)
    for x,y,z in [(2.63,-1.34,.22),(-1.84,1.31,.2),(2.88,-1.1,.15)]:
        gem('Reference crystal',(x,y,z),(.23,.30,.21),crystal)

def binding():
    page=mat('Page edges','c5b88b',rough=.67,bump=.24); cover=mat('Green linen','5c6e4a',.04,.67,bump=.42); brown=mat('Warm binder','796248',.14,.6,bump=.31); brass=mat('Antique brass','c59962',.78,.32); dark=mat('Press board','344236',rough=.62,bump=.24)
    book(-.58,.44,.14,4.3,2.6,.37,dark,page,-.13)
    book(-.65,.42,.54,3.9,2.38,.36,cover,page,.21)
    book(-1.12,.48,.96,2.84,1.78,.3,brown,page,-.25)
    for y in (-.19,.07,.35,.63):
        tube('Raised binding stitch',[(-2.08,y,.97),(-1.81,y+.22,1.32),(-1.48,y+.19,1.32)],.031,brass)
    for i in range(10):
        x=.32+i*.29;y=-1.34+.31*sin(i*.27);z=.16+min(i,6)*.028
        ring('Cast linked oval',x,y,z,.22,brass,.045,ry=.14,tilt=.85 if i%2 else .12,phase=.4*cos(i*.3))
    box('Folio clasp',(1.72,.25,.48),(.47,.37,.09),brass,.043,.19)
    ring('Clasp latch',1.76,.18,.55,.13,dark,.023)
    cards('Binder’s mark',-1.08,.33,1.35,1.15,.45,page,brown,-.25,1)

def dark():
    graphite=mat('Graphite ceramic','33333c',.29,.43,bump=.2); metal=mat('Smoked metal','51525a',.66,.32); flame=mat('Signal pilot','e78355',.08,.35,emission=1.8); arm=mat('Trim copper','a46e55',.68,.30); paper=mat('Plate ink','989594',.43,.40)
    box('Radio plinth',(.0,.24,.18),(4.75,2.45,.35),graphite,.09,-.08)
    box('Receiver body',(-.34,.24,.68),(3.70,1.92,.75),metal,.11,-.08)
    box('Blackened front panel',(-.34,-.70,.69),(3.4,.07,.56),graphite,.06,-.08)
    for i in range(11):
        box('Speaker slot',(-1.78+i*.11,-.767,.74),(.035,.056,.28),metal,.02)
    box('Dial display',(.61,-.77,.76),(1.32,.08,.28),arm,.035)
    box('Pilot pulse',(.63,-.82,.76),(.91,.018,.024),flame,.009)
    for xy in [(-.56,-.63),(1.01,-.63),(-.56,.54),(1.01,.54)]:
        cyl('Trim screw',(*xy,1.063),.053,.025,paper,.008)
    cyl('Antenna collar',(1.43,.61,.8),.22,.8,arm)
    tube('Whip antenna',[(1.43,.61,1.16),(1.64,.67,2.88)],.04,metal)
    orb('Antenna bead',(1.64,.67,2.88),(.063,.063,.063),flame)
    for i in range(3):
        ring('Signal cast arc',1.45,.68,1.97+i*.17,.58+i*.245,arm,.016,ry=.41+i*.09,tilt=.78,phase=.74,a0=.22,a1=3.36)

def light():
    ivory=mat('Matte porcelain','f4f1e4',.06,.40,bump=.12); blue=mat('Dust blue glaze','7399be',.25,.34); silver=mat('Mica highlight','c4dae9',.1,.27); paper=mat('Letter stock','d9e3ea',rough=.7,bump=.2)
    cards('Airmail sheet',-1.08,-.43,.14,3.7,2.15,paper,blue,.19,4)
    cards('Return stub',-1.51,.91,.15,2.25,1.65,ivory,blue,.48,2)
    verts=[(-1.75,-.82,.79),(-.82,.91,1.56),(2.55,1.06,2.21),(1.03,-1.15,.67),(.19,-.52,1.30),(.02,.71,1.47)]
    for j,f in enumerate([(0,2,4),(1,5,2),(4,2,3),(4,5,2),(1,2,5),(0,4,3)]):
        o=poly('Folded wing',verts,[f],[ivory,ivory,blue,silver,blue,blue][j],.012);so=o.modifiers.new('Porcelain edge','SOLIDIFY');so.thickness=.035
    tube('Folded spine',[verts[i] for i in (0,4,2)],.024,silver)
    for i in range(13):
        a=(i/12)*pi*1.49
        x=-1.35+1.77*cos(a);y=-.3+1.37*sin(a);z=.13+.028*i
        orb('Air route pin',(x,y,z),(.043,.043,.043),blue)
    cyl('Air mail seal',(2.2,-1.05,.15),.40,.15,silver,.05,verts=48)
    ring('Blind-stamped circle',2.2,-1.05,.225,.27,blue,.018)

def aurora():
    vio=mat('Glass indigo','605398',.41,.28); lil=mat('Blue purple rim','bfa3ec',.35,.24,emission=.37); teal=mat('Pale ice edge','568d9a',.45,.29,emission=.15); glacier=mat('Frosted glass','91bdc9',.24,.23,trans=.13)
    for j in range(4):
        coords=[];fs=[]
        for i in range(44):
            t=i/43;x=-2.9+5.8*t
            yy=(j-1.5)*.51+.65*sin(2*pi*t+.66*j)
            z=.72+.67*sin(pi*t)+.32*sin(pi*2*t+.45*j)
            coords.extend([(x,yy,z-.19),(x,yy+.31,z+.19)])
        fs=[(2*i,2*i+1,2*i+3,2*i+2) for i in range(43)]
        o=poly('Folded optical ribbon',coords,fs,[vio,glacier,vio,teal][j],0);o.modifiers.new('Tensioned ribbon edge','SOLIDIFY').thickness=.045
        for f in o.data.polygons:f.use_smooth=True
        tube('Polished spectral edge',coords[1::2],.027,[lil,lil,teal,teal][j])
    for i,(x,y,z,r) in enumerate([(-2.1,-.88,.18,.16),(2.36,-.72,.2,.17),(1.7,1.03,.22,.21),(-.63,1.72,.16,.11),(-2.38,.49,.42,.21),(.88,-1.60,.32,.16),(.12,1.36,1.83,.08)]):
        gem('Frost crystal',(x,y,z),(r,r,r*1.4),[glacier,vio,teal][i%3])
    for i in range(2):
        ring('Phase marker',.54,.17,.18,2.48+i*.14,teal,.016,ry=1.65+i*.09,a0=pi*.78,a1=pi*2.08)

def ember():
    iron=mat('Blackened brass','69432d',.72,.34,bump=.2); brass=mat('Gold-toned mounts','c48e54',.65,.28); fire=mat('Lantern core','ffd18a',.09,.24,emission=2.6)
    glass=mat('Smoked amber glass','b97640',.07,.23,trans=.44,alpha=.43); tile=mat('Burnt sienna porcelain','713623',.24,.4,bump=.19)
    box('Travelling lantern case',(-1.42,.51,.23),(3.0,1.78,.42),tile,.11,.21)
    box('Catch',(-1.37,-.34,.31),(.53,.083,.22),brass,.03,.21)
    x,y=.75,.06
    for zz,rr,dd,mm in [(0.23,1.16,.35,iron),(.48,.91,.16,brass),(.59,.63,.1,iron),(1.69,.75,.19,brass),(1.86,.52,.20,iron),(2.04,.33,.15,brass)]:
        cyl('Lantern casting',(x,y,zz),rr,dd,mm,.048,verts=48)
    cyl('Frosted chimney',(x,y,1.13),.71,1.08,glass,.085,verts=56)
    orb('Lamp flame inner',(x,y,.96),(.22,.22,.43),fire)
    for i in range(5):
        a=i*2*pi/5
        tube('Protective cage',[(x+.76*cos(a),y+.76*sin(a),.58),(x+.82*cos(a),y+.82*sin(a),1.15),(x+.74*cos(a),y+.74*sin(a),1.69)],.053,iron)
    ring('Folded handle',x,y,2.01,.55,iron,.065,tilt=pi/2,phase=.47,a0=0,a1=pi)
    for i,(a,b) in enumerate([(-.9,-1.28),(-1.26,-1.05),(-1.69,-1.18),(2.09,-.86)]):gem('Warm enamel shard',(a,b,.16),(.19,.13,.09),[tile,iron,brass][i%3])

def forest():
    bark=mat('Coarse bark','493724',.03,.66,bump=.4); maple=mat('Endgrain maple','a98c65',.04,.66,bump=.33); ink=mat('Latewood','775d3f',rough=.58); sap=mat('Forest foliage','718a53',.18,.42); jade=mat('Dark sap','414f39',.15,.39)
    cyl('Bark slab',(-.45,.34,.25),1.65,.48,bark,.09,verts=56)
    cyl('Maple cut',(-.45,.34,.51),1.53,.085,maple,.04,verts=88)
    for i in range(1,13):
        pts=[]
        for j in range(86):
            p=j*pi/43; r=.108*i*(1+.04*sin(3*p+i*.3)+.03*cos(7*p+.2))
            pts.append((-.49+r*cos(p)+i*.003,.30+r*sin(p)-i*.003,.558))
        tube('Annual growth ring',pts,.011 if i%3 else .018,ink,True)
    tube('Twig',[(-1.92,-.75,.28),(-.13,-1.02,.37),(1.76,.02,.59),(2.64,.57,.65)],.026,jade)
    for i in range(10):
        x=-1.05+i*.29; y=-1.05+i*.129;z=.39+i*.026
        leaf(x,y,z,.72+i*.024,.11,.65 if i%2 else -.70,sap if i%3 else jade,.18)
    for i,(x,y,z) in enumerate([(1.2,-1.31,.15),(2.11,-.63,.18),(2.23,.73,.11),(-2.35,.71,.12)]):
        gem('River stone',(x,y,z),(.37,.27,.15),jade if i%2 else ink)

def rose():
    silk=mat('Dried blush petals','b76884',.12,.44,bump=.14); light=mat('Pink vellum','dc9aae',.12,.46,bump=.15); dust=mat('Wine pigment','71405f',.24,.39,bump=.20); brass=mat('Rose gold','bf8d82',.56,.33); ivory=mat('Pale specimen card','d2a4a8',rough=.58,bump=.23)
    cards('Herbarium page',-1.16,.0,.15,3.62,2.49,dust,brass,-.14,4)
    cards('Axis label',-1.59,-.34,.21,1.86,.91,ivory,dust,-.14,3)
    x,y=.65,.38
    for rr,n,law,zz in [(.75,7,.55,.35),(1.00,10,.64,.41),(.56,7,.58,.52),(.36,6,.47,.68)]:
        for i in range(n):
            a=i*2*pi/n+rr*2.4
            leaf(x+.22*cos(a),y+.22*sin(a),zz,rr*1.13,rr*.36,a,[silk,light,dust][i%3],law*rr)
    orb('Rose bud',(x,y,.75),(.27,.26,.23),silk)
    tube('Stem',[(x,y,.44),(x-.05,y-.63,.27),(x-.72,y-1.62,.23)],.055,brass)
    leaf(.44,-.64,.30,.78,.18,.22,dust,.25);leaf(.10,-.97,.24,.82,.22,3.22,silk,.18)
    for xx,yy in [(2.08,-.93),(2.46,.22),(-2.06,1.1),(.48,1.72)]:
        leaf(xx,yy,.17,.44,.12,.43,silk,.13)

base_colors={'paper':'f2e7d0','manuscript':'edebd8','archive':'111215','cyanotype':'173557','binding':'333e31','dark':'18191b','light':'eaf0f6','aurora':'10132d','ember':'21160d','forest':'0b1a14','rose':'261722'}
designs={f.__name__:f for f in (paper,manuscript,archive,cyanotype,binding,dark,light,aurora,ember,forest,rose)}

def scene(theme,size,out):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc=bpy.context.scene;sc.render.engine='CYCLES';sc.cycles.samples=40;sc.cycles.use_denoising=False;sc.cycles.adaptive_threshold=.055
    sc.cycles.max_bounces=5;sc.cycles.transparent_max_bounces=6;sc.cycles.diffuse_bounces=2;sc.cycles.glossy_bounces=2
    sc.render.resolution_x=size;sc.render.resolution_y=round(size*.76);sc.render.resolution_percentage=100
    sc.render.threads_mode='FIXED';sc.render.threads=3
    sc.render.film_transparent=True;sc.render.image_settings.file_format='PNG';sc.render.image_settings.color_mode='RGBA';sc.render.filepath=str(out)
    sc.view_settings.view_transform='AgX';sc.view_settings.look='AgX - Medium High Contrast'
    sc.world=bpy.data.worlds.new('Studio');sc.world.use_nodes=True;sc.world.node_tree.nodes['Background'].inputs['Color'].default_value=(.24,.24,.25,1);sc.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.48
    def area(name,xyz,power,sz,hx):
        d=bpy.data.lights.new(name,'AREA');d.energy=power;d.shape='DISK';d.size=sz;d.color=srgb(hx)
        o=bpy.data.objects.new(name,d);sc.collection.objects.link(o);o.location=xyz;o.rotation_euler=(Vector((0,0,.4))-o.location).to_track_quat('-Z','Y').to_euler()
    accent={'paper':'ffe8ce','manuscript':'f4e3bf','archive':'d1e4fd','cyanotype':'82bde9','binding':'ffe0b0','dark':'ff9463','light':'cee1ff','aurora':'86ebff','ember':'ff873e','forest':'b7cf9f','rose':'ffa2be'}[theme]
    area('Large softbox',(-4.3,-4.4,8.3),1650,7,'fff3df')
    area('Focused rim',(1.9,3.1,4.9),1210,3.6,accent)
    area('Bounce',(-4.7,1.2,2.0),380,4.2,'dddfff')
    designs[theme]()
    cam=bpy.data.cameras.new('Studio camera');o=bpy.data.objects.new('Studio camera',cam);sc.collection.objects.link(o);sc.camera=o
    o.location=(5.4,-8.6,8.3);o.rotation_euler=(Vector((0,0,.65))-o.location).to_track_quat('-Z','Y').to_euler()
    cam.type='ORTHO';cam.ortho_scale=7.6
    bpy.ops.render.render(write_still=True)

if __name__=='__main__':
    args=sys.argv[sys.argv.index('--')+1:];dest=Path(args[0]);dest.mkdir(parents=True,exist_ok=True)
    size=int(args[1]);themes=args[2:] or designs.keys()
    for theme in themes:scene(theme,size,dest/(theme+'.png'))
