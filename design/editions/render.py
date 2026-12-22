"""Blender 4.x offline render; no imported assets, no network, deterministic."""
import bpy,sys,math
from mathutils import Vector
from pathlib import Path
src=Path(__file__).resolve().parent
exec(compile((src/'sculpt.py').read_text(),str(src/'sculpt.py'),'exec'))
if (src/'cabinet.py').is_file():exec(compile((src/'cabinet.py').read_text(),str(src/'cabinet.py'),'exec'))
def look(obj,at):obj.rotation_euler=(Vector(at)-obj.location).to_track_quat('-Z','Y').to_euler()
def scene(theme,size,out):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s=bpy.context.scene;s.render.engine='CYCLES';s.cycles.samples=32;s.cycles.adaptive_threshold=.09;s.cycles.max_bounces=4;s.cycles.transparent_max_bounces=4
    s.cycles.use_denoising=False;s.render.resolution_x=size;s.render.resolution_y=round(size*.80);s.render.resolution_percentage=100
    s.render.threads_mode='FIXED';s.render.threads=3;s.render.film_transparent=True
    s.render.image_settings.file_format='PNG';s.render.image_settings.color_mode='RGBA';s.render.filepath=str(out)
    s.view_settings.view_transform='AgX';s.view_settings.look='AgX - Medium High Contrast'
    s.world=bpy.data.worlds.new('Infinite studio');s.world.use_nodes=True;s.world.node_tree.nodes['Background'].inputs['Color'].default_value=(.42,.45,.5,1);s.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.55
    def area(name,pt,power,w,h,hx):
        d=bpy.data.lights.new(name,'AREA');d.energy=power;d.shape='RECTANGLE';d.size=w;d.size_y=h;d.color=color(hx)[:3]
        obj=bpy.data.objects.new(name,d);s.collection.objects.link(obj);obj.location=pt;look(obj,(0,0,.7))
    area('Softbox',(-4.4,-5.7,7.2),970,5,4,'fff1dd');area('Long rim',(.7,4.0,6.1),1100,2.4,5,'ffe6c4')
    area('Silver reflector',(4.1,-.4,4.0),430,1.8,5.5,'dbe7fd')
    base_materials();globals()[theme]()
    cam=bpy.data.cameras.new('Portrait camera');o=bpy.data.objects.new('Portrait camera',cam);s.collection.objects.link(o);s.camera=o
    dir=Vector((4.8,-8.7,5.95 if theme not in ['archive','light','rose'] else 8.90));unit=dir.normalized()
    # Frame the actual projected mesh & curve bounds. One camera formalism across the collection.
    bpy.context.view_layer.update()
    bound=[]
    for obj in s.objects:
        if obj.type in ['MESH','CURVE','FONT']:
            for xyz in obj.bound_box:bound.append(obj.matrix_world @ Vector(xyz))
    right=Vector((-unit.y,unit.x,0)).normalized();vert=unit.cross(right).normalized()
    vx=[p.dot(right) for p in bound];vy=[p.dot(vert) for p in bound]
    rx=(min(vx)+max(vx))*.5;uy=(min(vy)+max(vy))*.5
    at=right*rx+vert*uy;o.location=at+unit*13;look(o,at)
    cam.type='ORTHO';cam.ortho_scale=max(max(vx)-min(vx),(max(vy)-min(vy))/.8)*1.12
    bpy.ops.render.render(write_still=True)
args=sys.argv[sys.argv.index('--')+1:];dest=Path(args[0]);dest.mkdir(parents=True,exist_ok=True)
for theme in args[2:]:scene(theme,int(args[1]),dest/(theme+'.png'))
