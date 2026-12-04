# Conditional bells
# (?(DEFINE)…) defines group 1 without rendering it; the ring is group 2 (named groups count too). (\h)? is group 3, a coin flip made once at compile time; (?(3)yes|no) hangs a bell next to each heart if it landed, otherwise uses the defined torus knot.
/(?(DEFINE)(\N{torusknot}[gold!]))(?<ring>(\h[hotpink])?(?(3)\N{lathe:bell}[gold!]|\1)){12}(?=bob)/iy
