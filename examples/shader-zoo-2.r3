# Shader zoo, part 2
# One sphere per new &shader preset: dissolve voronoi rim hologram mercury cosmos haze ink scanline disco.
/(\s[&dissolve 2] \s[&voronoi 2] \s[&rim cyan 2] \s[&hologram cyan 2] \s[&mercury 2])[@0,1.4,0](?=spin:0.3)/iy
/(\s[&cosmos 2] \s[&haze 2] \s[&ink orange 2] \b[&scanline 1.6] \s[&disco 2])[@0,-1.4,0](?=spin:0.3)/
