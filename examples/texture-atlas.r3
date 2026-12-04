# Texture atlas: 13 procedural textures, one draw call
# A grid of tumbling boxes, each with a random procedural texture — all in one atlas, one draw.
/(?<grid>\b[[:checker:][:stripes:][:dots:][:noise:][:bricks:][:wood:][:marble:][:uvgrid:][:emoji:][:camo:][:tiles:][:circuit:][:scales:]]{144})(?=tumble:0.2)/iy
