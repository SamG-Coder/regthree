# Time-lapse city (physical sky, 24h in 60s)
# A city of towers under a physically based Sky.js sky; the sun rises, crosses and sets every minute, shadows follow, then the moon takes over.
/(?<grid>(?:(?<tower>\b[gray-white 1.4]{2})|(?<tower>\b[gray-white 1.4]{5})|(?<tower>\b[gray-white 1.4]{9})){64,1.3})\p{Time=Cycle}\p{Shadow}/gy
