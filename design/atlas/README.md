# Mesht / Volume atlas

Original 3D compositions, not downloaded art. Each wallpaper starts as reusable modeling code in `render_atlas.py`: geometry, materials, lights and color grading are specified per scene. All 11 are baked to small, lossily compressed transparent WebP. The browser does not load Blender, meshes, shaders, a canvas or an animation loop to draw a wallpaper. For a small keyboard viewport the scene scales down. `prefers-contrast: more` and forced colors hide it, as does the user’s existing «Без рисунка».

Rebuild:

```sh
blender -b --factory-startup --python-exit-code 1 \
  --python design/atlas/render_atlas.py -- /tmp/mesht-volume 600
python design/atlas/pack_atlas.py /tmp/mesht-volume public/wallpapers
```

Requirements: Blender 4.x with Cycles on CPU and Pillow with WebP. Neither is needed by production. A list of edition IDs after the final width renders only those editions.
