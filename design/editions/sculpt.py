"""Mesht Edition 1.6. Eleven original, procedurally modelled desktop instruments.
blender -b -t 3 -P design/editions/sculpt.py -- /tmp/editions 760 paper [..]
All dimensions are arbitrary scene units. No external geometry/textures/fonts required.
"""
import bpy,sys,math,random
from math import sin,cos,pi,sqrt
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view
from pathlib import Path
C=2*pi
def color(h):
    s=[int(h[i:i+2],16)/255 for i in (0,2,4)]
    return tuple(x/12.92 if x<.04045 else ((x+.055)/1.055)**2.4 for x in s)+(1,)
def mat(name,h,metal=0.,rough=.44,grain=0.,alt=None,scale=80):
    m=bpy.data.materials.new(name);m.use_nodes=True;m.diffuse_color=color(h)
    nodes=m.node_tree.nodes;edges=m.node_tree.links;p=nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=color(h);p.inputs['Metallic'].default_value=metal;p.inputs['Roughness'].default_value=rough
    if grain or alt:
        tx=nodes.new('ShaderNodeTexNoise');tx.inputs['Scale'].default_value=scale;tx.inputs['Detail'].default_value=3
        if grain:
            b=nodes.new('ShaderNodeBump');b.inputs['Strength'].default_value=grain;b.inputs['Distance'].default_value=.022
            edges.new(tx.outputs['Fac'],b.inputs['Height']);edges.new(b.outputs['Normal'],p.inputs['Normal'])
        if alt:
            ramp=nodes.new('ShaderNodeValToRGB');ramp.color_ramp.elements[0].position=.2;ramp.color_ramp.elements[1].position=.8
            ramp.color_ramp.elements[0].color=color(h);ramp.color_ramp.elements[1].color=color(alt)
            edges.new(tx.outputs['Fac'],ramp.inputs['Fac']);edges.new(ramp.outputs['Color'],p.inputs['Base Color'])
    return m
def mesh(name,v,f,m,smooth=False,bevel=0):
    me=bpy.data.meshes.new(name);me.from_pydata(v,[],f);me.update()
    o=bpy.data.objects.new(name,me);bpy.context.collection.objects.link(o);o.data.materials.append(m)
    if smooth:
        for p in me.polygons:p.use_smooth=True
    if bevel:
        b=o.modifiers.new('Broken edge','BEVEL');b.width=bevel;b.segments=3
        n=o.modifiers.new('Normals','WEIGHTED_NORMAL');n.keep_sharp=True
    return o
def cube(n,p,d,m,b=.045,r=0):
    sx,sy,sz=[a/2 for a in d];v=[(x,y,z) for z in (-sz,sz) for y in (-sy,sy) for x in (-sx,sx)]
    o=mesh(n,v,[(0,2,3,1),(4,5,7,6),(0,1,5,4),(1,3,7,5),(3,2,6,7),(2,0,4,6)],m,bevel=b);o.location=p;o.rotation_euler.z=r;return o
def form(n,profile,m,x=0,y=0,z=0,N=72):
    v=[(rad*cos(C*i/N),rad*sin(C*i/N),ht) for ht,rad in profile for i in range(N)]
    f=[(j*N+i,j*N+(i+1)%N,(j+1)*N+(i+1)%N,(j+1)*N+i) for j in range(len(profile)-1) for i in range(N)]
    f+=[tuple(reversed(range(N))),tuple((len(profile)-1)*N+i for i in range(N))]
    o=mesh(n,v,f,m,True);o.location=(x,y,z);return o
def cyl(n,x,y,z,r,h,m,b=.015):
    b=min(h*.24,r*.23,b);return form(n,[(0,r-b),(b,r),(h-b,r),(h,r-b)],m,x,y,z)
def lines(n,pts,r,m,loop=False):
    cu=bpy.data.curves.new(n,'CURVE');cu.dimensions='3D';cu.resolution_u=1;cu.bevel_depth=r;cu.bevel_resolution=2;cu.resolution_u=3;cu.use_fill_caps=True
    s=cu.splines.new('POLY');s.points.add(len(pts)-1)
    for p,v in zip(s.points,pts):p.co=(*v,1)
    s.use_cyclic_u=loop;o=bpy.data.objects.new(n,cu);bpy.context.collection.objects.link(o);cu.materials.append(m);return o
def ring(n,x,y,z,r,m,t=.018):return lines(n,[(x+r*cos(a*C/96),y+r*sin(a*C/96),z) for a in range(96)],t,m,True)
def rod(n,p0,p1,r,m):
    delta=Vector(p1)-Vector(p0);o=cyl(n,*p0,r,delta.length,m,b=min(.02,r*.23));o.rotation_euler=delta.to_track_quat('Z','Y').to_euler();return o
def sphere(n,p,s,m):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32,ring_count=16,location=p);o=bpy.context.object;o.name=n;o.scale=s;o.data.materials.append(m)
    for f in o.data.polygons:f.use_smooth=True
    return o
def label(s,x,y,z,size,m,align='CENTER',r=0):
    c=bpy.data.curves.new('Type','FONT');c.body=s;c.size=size;c.align_x=align;c.align_y='CENTER';c.resolution_u=5;c.space_character=1.05
    o=bpy.data.objects.new('Printed '+s,c);bpy.context.collection.objects.link(o);c.materials.append(m);o.location=(x,y,z);o.rotation_euler.z=r;return o
def transform(x,y,z,a=0):
    return lambda u,v,w=0:(x+u*cos(a)-v*sin(a),y+u*sin(a)+v*cos(a),z+w)
def sheet(n,x,y,z,w,h,m,a=0):
    return cube(n,(x,y,z),(w,h,.035),m,.014,a)
def outline(tr,w,h,m,r=.012):
    return lines('Ruled border',[tr(-w/2,-h/2),tr(w/2,-h/2),tr(w/2,h/2),tr(-w/2,h/2)],r,m,True)
def envelope(x,y,z,w,h,a=0):
    p=transform(x,y,z+.035,a);sheet('Letter',x,y,z,w,h,rag,a)
    mesh('Folded triangular flap',[p(-w*.493,h*.485),p(0,-h*.19,.022),p(w*.493,h*.485)],[(0,1,2)],cream)
    lines('Crease',[p(-w*.49,-h*.495),p(-w*.123,-h*.06)],.008,pale);lines('Crease',[p(w*.49,-h*.495),p(w*.123,-h*.06)],.008,pale)
    lines('Flap edge',[p(-w*.494,h*.484,.013),p(0,-h*.19,.033),p(w*.494,h*.484,.013)],.009,pale)
    return p
def card(x,y,z,w,h,a,stock,ink,title):
    p=transform(x,y,z+.028,a);sheet('Index slip',x,y,z,w,h,stock,a)
    outline(p,w-.18,h-.14,ink,.008);label(title,*p(-w*.39,h*.22,.005),min(.18,w*.072),ink,'LEFT',a)
    for i,fr in enumerate([.68,.46,.59]):
        v=h*(.02-i*.12);lines('Printed rule',[p(-w*.38,v),p(w*(-.38+fr),v)],.006,ink)
def base_materials():
    global cream,rag,pale,ox,ink,nickel,brass,wood,leafM,lightleaf,paperedge,graph
    cream=mat('Unbleached cotton','f7e6c6',rough=.58,grain=.12);rag=mat('Pressed stock','e4cba3',rough=.6,grain=.15)
    paperedge=mat('Paper edges','cdb598',rough=.66,grain=.14);pale=mat('Letterpress sepia','947d61',rough=.6)
    ink=mat('Printers black','20211f',rough=.41);ox=mat('Oxblood lacquer','681926',.27,.23,.09,'8a2936',4)
    nickel=mat('Satin nickel','aaa9a1',.84,.29,.08);brass=mat('Aged brass','b89057',.8,.29,.06,'dfbd80',6)
    graph=mat('Anthracite enamel','26282a',.48,.29,.07,'3c4041',5)
    wood=mat('Oiled walnut','3c2119',.04,.27,.11,'85533a',7)
    leafM=mat('Pine silk','374f3a',.12,.42,.09);lightleaf=mat('Sage silk','839277',.12,.43,.09)
def monogram(x,y,z,s,m):
    lines('Folded-M hallmark',[(x+dx*s,y+dy*s,z) for dx,dy in [(-.45,-.4),(-.45,.42),(0,-.02),(.45,.42),(.45,-.4)]],.044*s,m)
def add_letters():
    for i in range(5):envelope(-.32+i*.025,-.22+i*.035,.07+i*.041,4.0,2.38,-.20+i*.032)
    card(-.72,.45,.32,3.55,1.64,.15,cream,pale,'CORRESPONDANCE')
def paper():
    add_letters()
    # Inked, cast-brass seal on a signed correspondence slip; traditional turned handle.
    x,y=.63,.27
    cube('Rubber face',(x,y,.41),(1.91,1.06,.17),ink,.075,-.12)
    cube('Bevelled brass seal',(x,y,.58),(2.02,1.16,.31),brass,.135,-.12)
    cube('Lacquered shoulder',(x,y,.78),(1.80,.99,.14),ox,.08,-.12)
    form('Ferrule',[(0,.31),(.045,.36),(.09,.36),(.12,.29),(.26,.26),(.30,.29)],brass,x,y,.81)
    form('Turned lacquered beech',[(0,.29),(.06,.33),(.14,.31),(.22,.235),(.44,.185),(.62,.19),(.76,.255),(.87,.41),(.96,.54),(1.07,.59),(1.22,.55),(1.33,.42),(1.36,.27)],ox,x,y,1.09)
    cyl('Crown inlay',x,y,2.449,.29,.022,brass);monogram(x,y,2.475,.34,ox)
    for k in range(3):ring('Engraved ferrule',x,y,.94+.061*k,.268,brass,.013)
    # Bespoke cancellation dial printed onto the exposed corner.
    ux,uy=-1.24,-.60;ring('Postal crest',ux,uy,.289,.38,ox,.018);ring('Postal line',ux,uy,.29,.31,ox,.009)
    label('01',ux,uy,.293,.255,ox);lines('Cancel',[(ux+.12,uy+.15,.29),(-.17,uy+.27,.29)],.014,ox)
def manuscript():
    gold=mat('Dull gilt','b49150',.59,.48);stock=mat('Washi','eee0b7',rough=.74,grain=.25)
    x0=-2.41;dx=.73;n=6
    # Standing accordion folio: non-flat panels bearing printed woodblock mountain ranges.
    for i in range(n):
        xx=x0+i*dx; yy=.65 if i%2==0 else -.28; yn=.65 if i%2 else -.28
        p=lambda u,v,d=0:(xx+u*dx,yy+(yn-yy)*u-.009-d,v+.10)
        o=mesh('Accordion washi',[p(0,0),p(1,0),p(1,1.96),p(0,1.96)],[(0,1,2,3)],stock)
        s=o.modifiers.new('Paper thickness','SOLIDIFY');s.thickness=.035
        for layer,(z,am,m) in enumerate([(1.17,.23,lightleaf),(.86,.31,leafM),(.56,.13,ink)]):
            vs=[]
            for j in range(19):
                a=j/18;t=i+a;z1=z+am*(abs(sin(t*1.72+layer*1.2))*.8+sin(t*3.1)*.52+sin(t*10)*.09)
                vs.extend([p(a,z1,.006+layer*.006),p(a,.16,.006+layer*.006)])
            mesh('Printed mountain range',vs,[(j*2,j*2+1,j*2+3,j*2+2) for j in range(18)],m)
        if i in (0,n-1):rod('Gilt paper edge',p(0 if i==0 else 1,0),p(0 if i==0 else 1,1.98),.035,gold)
    x,y=1.02,-.98
    cube('Cinnabar chop',(x,y,.4),(.74,.74,.79),ox,.045,.15)
    form('Seal finial',[(0,.22),(.08,.27),(.16,.18),(.27,.19),(.37,.13),(.44,.02)],brass,x,y,.79)
    for j in range(4):lines('Silk cord',[(x+.26*t,y-.35-.032*j-.14*sin(t*C),.09+.035*sin(t*C)) for t in [i/48*5 for i in range(49)]],.017,ox)
def archive():
    # Portable recording cassette, actual three-dimensional reel layers, tape, and hardware.
    alloy=mat('Brushed aluminium','c4c6c2',.80,.31,.15);steel=mat('Black oxide','363739',.55,.32,.16)
    oxide=mat('Tape oxide','3e332a',.34,.4);creamstr=mat('Calibration enamel','ece6d7',.18,.38)
    cube('Machined enclosure',(0,0,.32),(4.30,2.78,.53),steel,.18)
    cube('Recessed plate',(0,0,.595),(4.1,2.56,.075),graph,.14)
    cube('Recorder face',(0,.17,.661),(3.75,1.71,.075),alloy,.09)
    cube('Tape viewing well',(0,.19,.713),(3.12,1.15,.064),ink,.28)
    for xx in [-.94,.94]:
        for rr,h,zz,mm in [(.546,.05,.748,oxide),(.455,.045,.798,graph),(.357,.038,.845,creamstr),(.24,.02,.883,steel)]:
            cyl('Spool',xx,.19,zz,rr,h,mm)
        for k in range(3):ring('Tape layers',xx,.19,.798,.462+k*.027,steel,.008)
        for j in range(6):
            a=j*C/6;cube('Hub tooth',(xx+.208*cos(a),.19+.208*sin(a),.911),(.10,.09,.04),creamstr,.012,a)
    lines('Ribbon',[(-.85,-.339,.795),(.89,-.336,.795)],.018,oxide)
    cube('Edge slate',(0,-.987,.65),(2.60,.36,.065),alloy,.07)
    label('MESHT   /   C60',-.38,-.977,.696,.20,ink);label('A',1.50,-.909,.647,.32,creamstr)
    label('MAGNETIC   ARCHIVE',0,.929,.707,.118,ink)
    for xx in [-1.86,1.86]:
        for yy in [-1.09,1.09]:
            cyl('Countersunk screw',xx,yy,.628,.073,.029,alloy);cube('Slot',(xx,yy,.659),(.099,.015,.008),ink,.002,.52)
    for j in range(24):
        xx=-.96+j*.084;cube('Edge terminals',(xx,-1.37,.31),(.031,.12,.17),nickel if j%5==0 else graph,.009)
def leaf_shape(n,b,tip,w,m,lift=.04):
    b=Vector(b);t=Vector(tip);d=t-b;axis=Vector((-d.y,d.x,0))
    if axis.length<.05:axis=Vector((1,0,0))
    axis.normalize();verts=[];N=12
    for i in range(N+1):
        a=i/N;v=b+d*a;wt=w*sin(pi*a)**.82
        verts.extend([tuple(v-axis*wt),tuple(v+Vector((0,0,lift*sin(pi*a)))),tuple(v+axis*wt)])
    return mesh(n,verts,[(3*i+k,3*i+3+k,3*i+4+k,3*i+k+1) for i in range(N) for k in range(2)],m)
def fern(t,p,a0,a1,w,mm):
    n=21
    def stem(s):return (a0[0]+(a1[0]-a0[0])*s+.09*sin(pi*s),a0[1]+(a1[1]-a0[1])*s)
    lines('Stem',[p(*stem(i/24),.03) for i in range(25)],.015,mm)
    for i in range(1,n):
        s=i/n;u,v=stem(s)
        for side in (-1,1):
            ww=w*(1-s)**.6*min(1,s*9);end=(u+side*ww,v+.15+.09*sin(pi*s));vs=[]
            for j in range(7):
                f=j/6;dx=(end[0]-u)*f;dy=(end[1]-v)*f;wid=.038*sin(pi*f);vs.extend([p(u+dx,v+dy+wid,.039),p(u+dx,v+dy-wid,.039)])
            mesh('Silver leaf impression',vs,[(i*2,i*2+1,i*2+3,i*2+2) for i in range(6)],mm)
def cyanotype():
    slate=mat('Cyanotype sensitizer','133b64',.06,.42,.16,'235784',8)
    porcelain=mat('Silver halide','c4eaed',.15,.41)
    card(-.6,.16,.07,3.72,2.5,-.05,rag,pale,'FIG. IV')
    # Tilt a botanical contact frame on foldout foot and support strut.
    ang=.90;X,Y,Z=-.2,-.77,.16
    def p(u,v,q=0):return(X+u,Y+v*cos(ang)-q*sin(ang),Z+v*sin(ang)+q*cos(ang))
    obj=cube('Contact easel',p(0,1.10), (3.4,2.20,.12),wood,.035);obj.rotation_euler.x=ang
    obj=cube('Prussian blue exposure',p(0,1.10,.09),(3.18,1.98,.042),slate,.015);obj.rotation_euler.x=ang
    for xx in [-1.60,1.60]:rod('Brass frame',p(xx,.08,.113),p(xx,2.12,.113),.041,brass)
    for yy in [.09,2.1]:rod('Brass frame',p(-1.6,yy,.113),p(1.6,yy,.113),.042,brass)
    pp=lambda u,v,q:p(u,v,q+.121)
    fern('sprig',pp,(-.23,.20),(.35,1.95),.71,porcelain);fern('sprig',pp,(-.16,.22),(-1,1.58),.37,porcelain)
    for x in [-1.3,1.3]:
        rod('Foldout prop',p(x,1.67,-.08),(x+.05,.98,.14),.055,brass);sphere('Rubber foot',(x+.05,.98,.13),(.09,.09,.06),ink)
    for x in [-1.12,1.12]:
        q=p(x,.02,.11);rod('Thumb screw',q,(q[0],q[1]-.12,q[2]+.03),.095,nickel)
def binding():
    olive=mat('Enamelled book press','3d513e',.51,.27,.09,'58634a',4)
    x=0;y=0
    cube('Press bed',(x,y,.28),(3.75,2.06,.35),olive,.15)
    for sx in (-1,1):
        for sy in (-1,1):cyl('Cast iron foot',sx*1.42,sy*.64,.03,.19,.16,graph)
    for j,(zz,mm) in enumerate([(.53,ox),(.61,rag),(.69,rag),(.78,rag),(.86,ox)]):
        cube('Unbound signature',(-.08,-.10,zz),(2.74,1.68,.08),mm,.035,-.08 if j<2 else -.06)
    cube('Upper platen',(0,0,1.045),(3.06,1.78,.24),olive,.09)
    for sx in [-1,1]:
        cyl('Pillar',sx*1.55,0,.45,.10,1.25,brass);cyl('Pillar foot',sx*1.55,0,.42,.19,.22,graph);cyl('Pillar collar',sx*1.55,0,1.52,.157,.15,brass)
    cube('Bridge',(0,0,1.72),(3.5,.51,.28),olive,.12)
    cyl('Socket',0,0,1.82,.33,.2,brass);cyl('Screw shaft',0,0,1.13,.124,1.16,graph)
    lines('Helical screw thread',[(.142*cos(C*12*t),.142*sin(C*12*t),1.18+t*1.13) for t in [j/360 for j in range(361)]],.026,nickel)
    cyl('Handle boss',0,0,2.30,.174,.19,brass)
    rod('Cross handle',(-.93,-.35,2.40),(1.02,.37,2.40),.06,nickel)
    for xx,yy in [(-.93,-.35),(1.02,.37)]:sphere('Hand grip',(xx,yy,2.40),(.127,.127,.127),wood)
    label('MESHT',0,-.76,1.178,.16,brass)
