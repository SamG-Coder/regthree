# Disco inferno
# A disco ball over a glowing checker dance floor; a crowd of velvet capsules dancing.
/$(?<grid>\p[[:checker:] hotpink cyan violet yellow *]{144,0.62})/iy
/\s[&disco 4 @0,6,0](?=spin:0.3)/
/(?<disc>\e[[:velvet:] hotpink violet cyan]{40,0.9})[@0,0.6,0](?=dance)/
