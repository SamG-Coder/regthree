# Quad view (editor-style viewports, orbiting RGB lights)
# A white knot lit by three orbiting red/green/blue point lights, shown in four viewports: perspective, top, front and side.
/\k[white 3](?=tumble:0.3)(?<ring>\p{Point}[red-lime-blue @0,2.5,0]{3,2.5})(?=orbit:2)\p{View=Quad}/gl
