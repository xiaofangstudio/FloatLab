"""Draw FloatLab's temporary app icon (蓝色小方) and export a multi-size .ico."""
from PIL import Image, ImageDraw

S = 1024
R = int(S * 0.22)
img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
mask = Image.new("L", (S, S), 0)
ImageDraw.Draw(mask).rounded_rectangle((0, 0, S - 1, S - 1), radius=R, fill=255)

top = (95, 230, 255)
mid = (0, 208, 248)
bottom = (0, 180, 230)
grad = Image.new("RGBA", (S, S))
px = grad.load()
for y in range(S):
    t = y / (S - 1)
    if t < 0.55:
        k = t / 0.55
        c = tuple(int(top[i] * (1 - k) + mid[i] * k) for i in range(3))
    else:
        k = (t - 0.55) / 0.45
        c = tuple(int(mid[i] * (1 - k) + bottom[i] * k) for i in range(3))
    for x in range(S):
        px[x, y] = (*c, 255)
img.paste(grad, (0, 0), mask)

d = ImageDraw.Draw(img)
eye_w = int(S * 0.072)
eye_h = int(S * 0.225)
eye_r = eye_w // 2
for cx in (S * 0.405, S * 0.595):
    box = (int(cx - eye_w / 2), int(S * 0.32), int(cx + eye_w / 2), int(S * 0.32 + eye_h))
    d.rounded_rectangle(box, radius=eye_r, fill=(20, 24, 30, 255))

# soft top highlight to keep the icon reading as glass, not flat plastic
hi = Image.new("RGBA", (S, S), (0, 0, 0, 0))
hd = ImageDraw.Draw(hi)
hd.rounded_rectangle((0, 0, S - 1, S - 1), radius=R, fill=(255, 255, 255, 40))
hi.putalpha(hi.getchannel("A").point(lambda a: int(a * 0.55)))
img.alpha_composite(hi)

out = img.resize((256, 256), Image.LANCZOS)
out.save(r"D:\20533\deskbox\fangwork\FloatLab\app\build\floatlab.ico",
         sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)])
print("icon written")
