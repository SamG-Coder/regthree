# Tilt-shift toy city with a camera dolly
# A grid of towers that looks like a miniature: tilt-shift blur, depth AO, a warm LUT, and an AnimationMixer flying the camera.
/^(?<grid>(?:(?<tower>\b[white sand gray coral]{5})|(?<tower>\b[white sand]{2})|\c[green 0.8]){144,1.1})(*TILTSHIFT:7)(*SSAO:1.5)(*LUT:warm)(*DOLLY:24)/g
