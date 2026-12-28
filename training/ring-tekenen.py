# Maakt het plaatje van de ring op de pagina Ring (app/img/ring.webp) uit het eigen Blender-bestand van de Dartring.
#   blender -b "Tops dartring.blend" -P training/ring-tekenen.py
# Alleen de ring zelf, op een doorzichtige achtergrond: geen bord, surround of muur. Het Blender-bestand wordt niet bewaard.
import os
import sys

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

IMG = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'app', 'img')
UIT = os.path.abspath(sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.path.join(IMG, 'ring.webp'))
RING = ('Dartring V2', 'Pinnetjes')
BREED = 900
RAND = 0.015  # lucht rondom, als deel van het beeld

scene = bpy.data.scenes['Eindproduct']
bpy.context.window.scene = scene
for ob in scene.objects:
    if ob.type == 'MESH' and not any(c.name in RING for c in ob.users_collection):
        ob.hide_render = True
bpy.context.view_layer.update()

oog = bpy.data.cameras.new('app')
oog.lens = 150  # van ver weg, dan blijft de ring mooi rond
kijker = bpy.data.objects.new('app', oog)
kijker.location = (0, -5.4, 0.12)
kijker.rotation_euler = (Vector((0, -0.1, 0.02)) - kijker.location).to_track_quat('-Z', 'Y').to_euler()
scene.collection.objects.link(kijker)
scene.camera = kijker
scene.render.resolution_x = scene.render.resolution_y = 1000
scene.render.resolution_percentage = 100
bpy.context.view_layer.update()


def lamp(plek, maat, kracht, kleur):
    """Een groot zacht licht dat naar de ring kijkt."""
    d = bpy.data.lights.new('app', 'AREA')
    d.size = maat
    d.energy = kracht
    d.color = kleur
    ob = bpy.data.objects.new('app', d)
    ob.location = plek
    ob.rotation_euler = (Vector((0, -0.1, 0)) - ob.location).to_track_quat('-Z', 'Y').to_euler()
    scene.collection.objects.link(ob)


# Licht van linksboven en een randje van rechtsachter, zodat het wit vorm krijgt.
for ob in scene.objects:
    if ob.type == 'LIGHT' and ob.name.startswith('Studio'):
        ob.hide_render = True
lamp((-1.5, -2.6, 2.0), 0.8, 230, (1, 0.98, 0.95))
lamp((1.9, -1.8, -0.6), 1.2, 22, (0.93, 0.96, 1))
lamp((0.9, 1.6, 1.5), 1.0, 45, (1, 0.96, 0.9))

# Snijd het beeld precies om de ring heen.
punten = [
    world_to_camera_view(scene, kijker, ob.matrix_world @ v.co)
    for naam in RING
    for ob in bpy.data.collections[naam].objects
    if ob.type == 'MESH' and not ob.hide_render
    for v in ob.data.vertices
]
links, rechts = min(p.x for p in punten) - RAND, max(p.x for p in punten) + RAND
onder, boven = min(p.y for p in punten) - RAND, max(p.y for p in punten) + RAND
schaal = BREED / ((rechts - links) * 1000)
scene.render.resolution_percentage = round(schaal * 100)
scene.render.use_border = scene.render.use_crop_to_border = True
scene.render.border_min_x, scene.render.border_max_x = links, rechts
scene.render.border_min_y, scene.render.border_max_y = onder, boven

scene.render.engine = 'CYCLES'
scene.cycles.samples = 160
scene.cycles.use_denoising = True
scene.render.film_transparent = True
scene.render.image_settings.file_format = 'WEBP'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.image_settings.quality = 88
scene.render.filepath = UIT
bpy.ops.render.render(write_still=True, scene=scene.name)
