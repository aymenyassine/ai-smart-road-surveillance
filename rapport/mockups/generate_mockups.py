#!/usr/bin/env python3
"""
High-craft UI mockup generator for AI Smart Road Surveillance (EMSI PFA).
Renders 8 crisp Retina (1600x980) React 19 + Tailwind CSS 4 style screens
covering all roles (ADMIN, REPORT_MANAGER, OPERATOR) and all REST/WS/S3 endpoints.
"""
import math
import os
import cairo

OUT_DIR = os.path.dirname(os.path.abspath(__file__))
W, H = 1600, 980

# ==============================================================================
# DESIGN SYSTEM PALETTE (ALIGNED WITH EMSI REPORT)
# ==============================================================================
def hex_rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i+2], 16) / 255.0 for i in (0, 2, 4))

C_BG          = hex_rgb("#F1F5F9")
C_WHITE       = hex_rgb("#FFFFFF")
C_SLATE_50    = hex_rgb("#F8FAFC")
C_SLATE_100   = hex_rgb("#F1F5F9")
C_SLATE_200   = hex_rgb("#E2E8F0")
C_SLATE_300   = hex_rgb("#CBD5E1")
C_SLATE_400   = hex_rgb("#94A3B8")
C_SLATE_500   = hex_rgb("#64748B")
C_SLATE_600   = hex_rgb("#475569")
C_SLATE_700   = hex_rgb("#334155")
C_NAVY        = hex_rgb("#0F172A")
C_DARKNAVY    = hex_rgb("#1E293B")

C_BURGUNDY    = hex_rgb("#8B1E3F")
C_BURG_DARK   = hex_rgb("#64142D")
C_BURG_SOFT   = hex_rgb("#FDF2F4")
C_BURG_BORDER = hex_rgb("#F4C6D2")

C_GREEN       = hex_rgb("#10B981")
C_GREEN_DARK  = hex_rgb("#047857")
C_GREEN_SOFT  = hex_rgb("#ECFDF5")

C_AMBER       = hex_rgb("#F59E0B")
C_AMBER_DARK  = hex_rgb("#B45309")
C_AMBER_SOFT  = hex_rgb("#FEF3C7")

C_RED         = hex_rgb("#EF4444")
C_RED_DARK    = hex_rgb("#B91C1C")
C_RED_SOFT    = hex_rgb("#FEE2E2")

C_BLUE        = hex_rgb("#2563EB")
C_BLUE_DARK   = hex_rgb("#1D4ED8")
C_BLUE_SOFT   = hex_rgb("#EFF6FF")

C_TEAL        = hex_rgb("#0D9488")
C_TEAL_SOFT   = hex_rgb("#F0FDFA")

C_PURPLE      = hex_rgb("#7C3AED")
C_PURPLE_SOFT = hex_rgb("#F5F3FF")

# ==============================================================================
# LOW-LEVEL CAIRO PRIMITIVES (NATIVE FREETYPE/FONTCONFIG UTF-8)
# ==============================================================================
def rrect(ctx, x, y, w, h, r=8):
    r = min(r, w / 2.0, h / 2.0)
    ctx.new_sub_path()
    ctx.arc(x + w - r, y + r, r, -math.pi / 2, 0)
    ctx.arc(x + w - r, y + h - r, r, 0, math.pi / 2)
    ctx.arc(x + r, y + h - r, r, math.pi / 2, math.pi)
    ctx.arc(x + r, y + r, r, math.pi, 3 * math.pi / 2)
    ctx.close_path()

def fill_rrect(ctx, x, y, w, h, r, color, alpha=1.0):
    rrect(ctx, x, y, w, h, r)
    ctx.set_source_rgba(*color, alpha)
    ctx.fill()

def stroke_rrect(ctx, x, y, w, h, r, color, lw=1.0, alpha=1.0, dash=None):
    ctx.save()
    rrect(ctx, x, y, w, h, r)
    ctx.set_source_rgba(*color, alpha)
    ctx.set_line_width(lw)
    if dash:
        ctx.set_dash(dash)
    ctx.stroke()
    ctx.restore()

def card(ctx, x, y, w, h, r=12, fill=C_WHITE, border=C_SLATE_200, shadow=True, lw=1.2):
    if shadow:
        for dx, dy, a in [(0, 4, 0.045), (0, 2, 0.04), (0, 1, 0.03)]:
            fill_rrect(ctx, x + dx, y + dy, w, h, r, C_NAVY, a)
    fill_rrect(ctx, x, y, w, h, r, fill, 1.0)
    if border:
        stroke_rrect(ctx, x, y, w, h, r, border, lw)

def _set_font(ctx, size, weight="normal", mono=False):
    fam = "DejaVu Sans Mono" if mono else "DejaVu Sans"
    wt = cairo.FONT_WEIGHT_BOLD if weight == "bold" else cairo.FONT_WEIGHT_NORMAL
    ctx.select_font_face(fam, cairo.FONT_SLANT_NORMAL, wt)
    ctx.set_font_size(size)

def _wrap_lines(ctx, txt, max_w):
    out = []
    for para in str(txt).split("\n"):
        if not max_w:
            out.append(para)
            continue
        words = para.split(" ")
        cur = ""
        for w in words:
            cand = w if not cur else f"{cur} {w}"
            if ctx.text_extents(cand).x_advance <= max_w:
                cur = cand
            else:
                if cur:
                    out.append(cur)
                cur = w
        out.append(cur)
    return out

def measure_text(ctx, txt, size=13, weight="normal", mono=False):
    ctx.save()
    _set_font(ctx, size, weight, mono)
    ext = ctx.text_extents(str(txt))
    fe = ctx.font_extents()
    ctx.restore()
    return ext.x_advance, fe[0] + fe[1]

def draw_text(ctx, x, y, txt, size=13, weight="normal", color=C_DARKNAVY,
              align="left", max_w=None, mono=False, alpha=1.0, line_spacing=1.28):
    ctx.save()
    _set_font(ctx, size, weight, mono)
    ascent, descent, fheight, _, _ = ctx.font_extents()
    lines = _wrap_lines(ctx, txt, max_w)
    step = size * line_spacing
    ctx.set_source_rgba(*color, alpha)
    max_line_w = 0.0
    for idx, line in enumerate(lines):
        ext = ctx.text_extents(line)
        lw_px = ext.x_advance
        max_line_w = max(max_line_w, lw_px)
        if align == "center":
            tx = (x + (max_w - lw_px) / 2.0) if max_w is not None else (x - lw_px / 2.0)
        elif align == "right":
            tx = (x + max_w - lw_px) if max_w is not None else (x - lw_px)
        else:
            tx = x
        ctx.move_to(tx, y + ascent + idx * step)
        ctx.show_text(line)
    ctx.new_path()
    ctx.restore()
    return max_line_w, len(lines) * step

def pill(ctx, x, y, label, bg, fg, border=None, dot=False, size=11, mono=False, h=24, pad_x=10):
    tw, th = measure_text(ctx, label, size=size, weight="bold", mono=mono)
    extra = 12 if dot else 0
    w = tw + pad_x * 2 + extra
    fill_rrect(ctx, x, y, w, h, h / 2.0, bg)
    if border:
        stroke_rrect(ctx, x, y, w, h, h / 2.0, border, 1.0)
    if dot:
        ctx.new_path()
        ctx.arc(x + pad_x + 3, y + h / 2.0, 3.5, 0, 2 * math.pi)
        ctx.set_source_rgb(*fg)
        ctx.fill()
    draw_text(ctx, x + pad_x + extra, y + (h - th) / 2.0 - 0.5, label,
              size=size, weight="bold", color=fg, mono=mono)
    return w

def button(ctx, x, y, w, h, label, bg=C_BURGUNDY, fg=C_WHITE, border=None, size=12.5, r=8):
    if bg != C_WHITE:
        fill_rrect(ctx, x, y + 2, w, h, r, bg, 0.22)
    fill_rrect(ctx, x, y, w, h, r, bg)
    if border:
        stroke_rrect(ctx, x, y, w, h, r, border, 1.2)
    _, th = measure_text(ctx, label, size=size, weight="bold")
    draw_text(ctx, x + w / 2.0, y + (h - th) / 2.0 - 0.5, label,
              size=size, weight="bold", color=fg, align="center")

def input_field(ctx, x, y, w, h, label, value, placeholder=False, dropdown=False, mono=False, icon=None):
    if label:
        draw_text(ctx, x, y - 20, label, size=11.5, weight="bold", color=C_SLATE_600)
    fill_rrect(ctx, x, y, w, h, 8, C_WHITE)
    stroke_rrect(ctx, x, y, w, h, 8, C_SLATE_300, 1.2)
    tx = x + (30 if icon else 12)
    if icon == "search":
        ctx.save()
        ctx.set_source_rgb(*C_SLATE_400)
        ctx.set_line_width(1.6)
        ctx.arc(x + 15, y + h / 2.0 - 1, 5, 0, 2 * math.pi)
        ctx.stroke()
        ctx.move_to(x + 19, y + h / 2.0 + 3)
        ctx.line_to(x + 23, y + h / 2.0 + 7)
        ctx.stroke()
        ctx.restore()
    _, th = measure_text(ctx, value, size=12.5, mono=mono)
    draw_text(ctx, tx, y + (h - th) / 2.0, value, size=12.5,
              color=C_SLATE_400 if placeholder else C_DARKNAVY, mono=mono)
    if dropdown:
        ctx.save()
        ctx.set_source_rgb(*C_SLATE_500)
        ctx.set_line_width(1.6)
        cx, cy = x + w - 16, y + h / 2.0 - 2
        ctx.move_to(cx - 4, cy)
        ctx.line_to(cx, cy + 4.5)
        ctx.line_to(cx + 4, cy)
        ctx.stroke()
        ctx.restore()

def plate_badge(ctx, x, y, plate_str, w=122, h=28, size=12.5):
    fill_rrect(ctx, x, y, w, h, 5, C_WHITE)
    stroke_rrect(ctx, x, y, w, h, 5, C_NAVY, 1.8)
    # Left blue accent band
    rrect(ctx, x + 1.5, y + 1.5, 12, h - 3, 3)
    ctx.set_source_rgb(*C_BLUE)
    ctx.fill()
    # Plate text
    _, th = measure_text(ctx, plate_str, size=size, weight="bold", mono=True)
    draw_text(ctx, x + 14 + (w - 15) / 2.0, y + (h - th) / 2.0 - 0.5, plate_str,
              size=size, weight="bold", color=C_NAVY, align="center", mono=True)

def toggle_switch(ctx, x, y, on=True):
    w, h = 40, 22
    fill_rrect(ctx, x, y, w, h, h / 2.0, C_GREEN if on else C_SLATE_300)
    cx = x + w - 11 if on else x + 11
    ctx.arc(cx, y + h / 2.0, 8, 0, 2 * math.pi)
    ctx.set_source_rgb(*C_WHITE)
    ctx.fill()

def draw_logo(ctx, x, y, size=28):
    # Modern stylized road perspective icon inside burgundy rounded square
    fill_rrect(ctx, x, y, size, size, 7, C_BURGUNDY)
    ctx.save()
    ctx.set_source_rgb(*C_WHITE)
    ctx.set_line_width(2.0)
    ctx.move_to(x + size * 0.22, y + size * 0.80)
    ctx.line_to(x + size * 0.40, y + size * 0.22)
    ctx.move_to(x + size * 0.78, y + size * 0.80)
    ctx.line_to(x + size * 0.60, y + size * 0.22)
    ctx.stroke()
    ctx.set_line_width(1.6)
    ctx.set_dash([3, 3])
    ctx.move_to(x + size * 0.50, y + size * 0.78)
    ctx.line_to(x + size * 0.50, y + size * 0.24)
    ctx.stroke()
    ctx.restore()

def draw_nav_icon(ctx, kind, cx, cy, color):
    ctx.save()
    ctx.new_path()
    ctx.set_source_rgb(*color)
    ctx.set_line_width(1.6)
    if kind == "dash":
        for dx, dy in [(-6, -6), (2, -6), (-6, 2), (2, 2)]:
            rrect(ctx, cx + dx, cy + dy, 5.5, 5.5, 1.5)
            ctx.stroke()
    elif kind == "live":
        ctx.new_path(); ctx.arc(cx, cy, 3, 0, 2 * math.pi); ctx.fill()
        ctx.new_path(); ctx.arc(cx, cy, 7, -0.8, 0.8); ctx.stroke()
        ctx.new_path(); ctx.arc(cx, cy, 7, math.pi - 0.8, math.pi + 0.8); ctx.stroke()
    elif kind == "alert":
        ctx.move_to(cx, cy - 7); ctx.line_to(cx + 7.5, cy + 6); ctx.line_to(cx - 7.5, cy + 6); ctx.close_path(); ctx.stroke()
        ctx.move_to(cx, cy - 2); ctx.line_to(cx, cy + 2); ctx.stroke()
        ctx.new_path(); ctx.arc(cx, cy + 4.3, 0.8, 0, 2 * math.pi); ctx.fill()
    elif kind == "list":
        for dy in [-5, 0, 5]:
            ctx.move_to(cx - 6, cy + dy); ctx.line_to(cx + 6, cy + dy); ctx.stroke()
    elif kind == "plus":
        ctx.new_path(); ctx.arc(cx, cy, 7, 0, 2 * math.pi); ctx.stroke()
        ctx.move_to(cx - 3.5, cy); ctx.line_to(cx + 3.5, cy); ctx.stroke()
        ctx.move_to(cx, cy - 3.5); ctx.line_to(cx, cy + 3.5); ctx.stroke()
    elif kind == "hist":
        ctx.new_path(); ctx.arc(cx, cy, 7, 0, 2 * math.pi); ctx.stroke()
        ctx.move_to(cx, cy - 4); ctx.line_to(cx, cy); ctx.line_to(cx + 3.5, cy + 2); ctx.stroke()
    elif kind == "sim":
        ctx.move_to(cx - 4, cy - 6); ctx.line_to(cx + 6, cy); ctx.line_to(cx - 4, cy + 6); ctx.close_path(); ctx.stroke()
    elif kind == "users":
        ctx.new_path(); ctx.arc(cx - 2, cy - 3, 3.2, 0, 2 * math.pi); ctx.stroke()
        ctx.new_path(); ctx.arc(cx - 2, cy + 6, 5.5, math.pi, 2 * math.pi); ctx.stroke()
        ctx.new_path(); ctx.arc(cx + 5, cy - 2, 2.2, 0, 2 * math.pi); ctx.stroke()
    elif kind == "settings":
        ctx.new_path(); ctx.arc(cx, cy, 6.5, 0, 2 * math.pi); ctx.stroke()
        ctx.new_path(); ctx.arc(cx, cy, 2.5, 0, 2 * math.pi); ctx.stroke()
    ctx.new_path()
    ctx.restore()

# ==============================================================================
# REALISTIC VECTOR CAR & 3D ROAD CAMERA SCENE
# ==============================================================================
def draw_car_side(ctx, cx, cy, scale=1.0, body_color=C_BLUE, accent=C_DARKNAVY, kind="sedan"):
    ctx.save()
    ctx.translate(cx, cy)
    ctx.scale(scale, scale)
    # Ground shadow
    ctx.save()
    ctx.translate(0, 32)
    ctx.scale(1.0, 0.16)
    ctx.arc(0, 0, 108, 0, 2 * math.pi)
    ctx.set_source_rgba(*C_NAVY, 0.22)
    ctx.fill()
    ctx.restore()

    # Body path
    ctx.new_path()
    if kind == "suv":
        pts = [(-98, 16), (-95, -8), (-62, -16), (-42, -50), (48, -50), (74, -14), (98, -6), (102, 16), (92, 24), (-90, 24)]
    elif kind == "truck":
        pts = [(-105, 18), (-105, -52), (35, -52), (35, -14), (42, -42), (82, -42), (98, -12), (104, 18), (94, 24), (-96, 24)]
    else:  # sedan
        pts = [(-102, 16), (-96, -8), (-60, -16), (-32, -46), (38, -46), (68, -16), (98, -8), (104, 14), (94, 24), (-92, 24)]
    ctx.move_to(*pts[0])
    for p in pts[1:]:
        ctx.line_to(*p)
    ctx.close_path()

    grad = cairo.LinearGradient(0, -52, 0, 26)
    r, g, b = body_color
    grad.add_color_stop_rgb(0.0, min(1, r * 1.25), min(1, g * 1.25), min(1, b * 1.25))
    grad.add_color_stop_rgb(0.55, r, g, b)
    grad.add_color_stop_rgb(1.0, r * 0.68, g * 0.68, b * 0.68)
    ctx.set_source(grad)
    ctx.fill_preserve()
    ctx.set_source_rgb(*accent)
    ctx.set_line_width(2.0)
    ctx.stroke()

    # Windows
    if kind != "truck":
        w_grad = cairo.LinearGradient(0, -44, 0, -14)
        w_grad.add_color_stop_rgb(0, 0.78, 0.89, 0.98)
        w_grad.add_color_stop_rgb(1, 0.45, 0.62, 0.78)
        ctx.set_source(w_grad)
        ctx.move_to(-50, -18); ctx.line_to(-28, -40); ctx.line_to(-3, -40); ctx.line_to(-3, -18); ctx.close_path(); ctx.fill()
        ctx.move_to(4, -18); ctx.line_to(4, -40); ctx.line_to(34, -40); ctx.line_to(58, -18); ctx.close_path(); ctx.fill()
    else:
        ctx.set_source_rgb(0.76, 0.87, 0.96)
        ctx.move_to(46, -18); ctx.line_to(50, -36); ctx.line_to(78, -36); ctx.line_to(89, -18); ctx.close_path(); ctx.fill()

    # Headlight & Taillight
    ctx.set_source_rgb(1.0, 0.95, 0.65)
    rrect(ctx, 88, -4, 13, 8, 3); ctx.fill()
    ctx.set_source_rgb(0.92, 0.22, 0.22)
    rrect(ctx, -100, -4, 11, 8, 3); ctx.fill()

    # Wheels
    for wx in (-62, 62):
        ctx.arc(wx, 22, 20, 0, 2 * math.pi)
        ctx.set_source_rgb(*C_NAVY); ctx.fill()
        ctx.arc(wx, 22, 11.5, 0, 2 * math.pi)
        ctx.set_source_rgb(*C_SLATE_300); ctx.fill()
        ctx.arc(wx, 22, 4.5, 0, 2 * math.pi)
        ctx.set_source_rgb(*C_SLATE_600); ctx.fill()
    ctx.restore()

def draw_camera_viewport(ctx, x, y, w, h, cam_label, plate, conf, car_color=C_BLUE,
                         bbox_color=C_AMBER, alert_tag="VEHICLE_MATCH", show_hud=True,
                         car_kind="sedan", fps_text="58 FPS · 42 ms"):
    ctx.save()
    rrect(ctx, x, y, w, h, 10)
    ctx.clip()

    # Sky gradient
    sky_h = h * 0.34
    sky = cairo.LinearGradient(0, y, 0, y + sky_h)
    sky.add_color_stop_rgb(0, 0.56, 0.74, 0.90)
    sky.add_color_stop_rgb(1, 0.82, 0.90, 0.96)
    ctx.set_source(sky)
    ctx.rectangle(x, y, w, sky_h)
    ctx.fill()

    # Horizon buildings / urban backdrop (Godot 3D vibe)
    ctx.set_source_rgb(0.68, 0.76, 0.84)
    for bx, bw, bh in [(0.04, 0.11, 0.14), (0.17, 0.08, 0.19), (0.28, 0.12, 0.11),
                       (0.62, 0.10, 0.17), (0.74, 0.14, 0.13), (0.89, 0.09, 0.18)]:
        ctx.rectangle(x + w * bx, y + sky_h - h * bh, w * bw, h * bh)
        ctx.fill()

    # Grass shoulders
    ctx.set_source_rgb(0.32, 0.52, 0.36)
    ctx.rectangle(x, y + sky_h, w, h - sky_h)
    ctx.fill()

    # 3D Perspective Asphalt Highway
    road = cairo.LinearGradient(0, y + sky_h, 0, y + h)
    road.add_color_stop_rgb(0, 0.25, 0.29, 0.35)
    road.add_color_stop_rgb(1, 0.14, 0.17, 0.22)
    ctx.set_source(road)
    ctx.move_to(x + w * 0.26, y + sky_h)
    ctx.line_to(x + w * 0.74, y + sky_h)
    ctx.line_to(x + w * 0.98, y + h)
    ctx.line_to(x + w * 0.02, y + h)
    ctx.close_path()
    ctx.fill()

    # Road edge lines
    ctx.set_source_rgba(1, 1, 1, 0.7)
    ctx.set_line_width(2.2)
    ctx.move_to(x + w * 0.27, y + sky_h); ctx.line_to(x + w * 0.05, y + h); ctx.stroke()
    ctx.move_to(x + w * 0.73, y + sky_h); ctx.line_to(x + w * 0.95, y + h); ctx.stroke()

    # Dashed center lane divider
    ctx.save()
    ctx.set_source_rgba(1, 1, 1, 0.85)
    ctx.set_line_width(2.6)
    ctx.set_dash([14, 12])
    ctx.move_to(x + w * 0.50, y + sky_h); ctx.line_to(x + w * 0.50, y + h); ctx.stroke()
    ctx.restore()

    # Virtual IoT Sensor Loop line on road
    ctx.save()
    ctx.set_source_rgba(*C_TEAL, 0.75)
    ctx.set_line_width(2.0)
    ctx.set_dash([6, 4])
    sy = y + h * 0.79
    ctx.move_to(x + w * 0.12, sy); ctx.line_to(x + w * 0.88, sy); ctx.stroke()
    ctx.restore()

    # Overhead ANPR gantry bar
    ctx.set_source_rgba(*C_SLATE_700, 0.85)
    ctx.rectangle(x + w * 0.15, y + sky_h * 0.42, w * 0.70, 5)
    ctx.fill()

    # Distant background car (left lane)
    draw_car_side(ctx, x + w * 0.36, y + h * 0.47, scale=0.42 * (w / 620.0), body_color=C_SLATE_400, kind="sedan")

    # Main detected car (front-right lane)
    sc = 1.05 * (w / 620.0)
    car_x = x + w * 0.56
    car_y = y + h * 0.67
    draw_car_side(ctx, car_x, car_y, scale=sc, body_color=car_color, kind=car_kind)

    # YOLO Vehicle Bounding Box
    bw = 235 * sc
    bh = 104 * sc
    bx = car_x - bw / 2.0
    by = car_y - bh * 0.56
    ctx.save()
    ctx.set_source_rgba(*bbox_color, 0.10)
    ctx.rectangle(bx, by, bw, bh); ctx.fill()
    ctx.set_source_rgb(*bbox_color)
    ctx.set_line_width(2.5)
    ctx.rectangle(bx, by, bw, bh); ctx.stroke()
    # Corner brackets
    cl = 14
    ctx.set_line_width(4.0)
    for px, py, sx, sy2 in [(bx, by, 1, 1), (bx + bw, by, -1, 1), (bx, by + bh, 1, -1), (bx + bw, by + bh, -1, -1)]:
        ctx.move_to(px, py + sy2 * cl); ctx.line_to(px, py); ctx.line_to(px + sx * cl, py); ctx.stroke()
    ctx.restore()

    # YOLO label pill above bbox
    lbl = f"{plate}  ·  YOLO {conf}%"
    lw_t, _ = measure_text(ctx, lbl, size=10.5, weight="bold", mono=True)
    fill_rrect(ctx, bx, by - 24, lw_t + 16, 22, 4, bbox_color)
    draw_text(ctx, bx + 8, by - 20, lbl, size=10.5, weight="bold", color=C_NAVY if bbox_color == C_AMBER else C_WHITE, mono=True)

    # Plate sub-bbox (green) on car bumper
    pbx = car_x + 60 * sc
    pby = car_y + 4 * sc
    ctx.set_source_rgb(*C_GREEN)
    ctx.set_line_width(2.0)
    ctx.rectangle(pbx, pby, 42 * sc, 16 * sc); ctx.stroke()

    if show_hud:
        # Top-left HUD glass pill (auto-sized)
        top_lbl = f"DIRECT · {cam_label}"
        tw_c, _ = measure_text(ctx, top_lbl, size=10.5, weight="bold")
        fill_rrect(ctx, x + 10, y + 10, tw_c + 34, 26, 6, C_NAVY, 0.78)
        ctx.new_path()
        ctx.arc(x + 22, y + 23, 4.2, 0, 2 * math.pi)
        ctx.set_source_rgb(*C_RED); ctx.fill()
        draw_text(ctx, x + 32, y + 16, top_lbl, size=10.5, weight="bold", color=C_WHITE)

        # Top-right FPS / ONNX HUD
        tw_f, _ = measure_text(ctx, fps_text, size=10.5, weight="bold", mono=True)
        fill_rrect(ctx, x + w - tw_f - 24, y + 10, tw_f + 14, 26, 6, C_NAVY, 0.75)
        draw_text(ctx, x + w - tw_f - 17, y + 16, fps_text, size=10.5, weight="bold", color=C_GREEN, mono=True)

        # Bottom HUD strip (adapts cleanly to compact vs full viewport)
        fill_rrect(ctx, x + 10, y + h - 34, w - 20, 24, 6, C_NAVY, 0.78)
        if w < 420:
            cam_code = cam_label.split(" ")[0]
            bot_txt = f"Capteur IoT actif  |  MinIO S3 : {cam_code.lower()}/frame.jpg"
        else:
            bot_txt = "Capteur IoT : LOOP-02 déclenché  |  MinIO S3 : cam02/2026-11-29/8f3a.jpg"
        draw_text(ctx, x + 18, y + h - 28, bot_txt, size=9.5, color=C_SLATE_200, mono=True)
        if alert_tag:
            tw_a, _ = measure_text(ctx, alert_tag, size=9.5, weight="bold", mono=True)
            fill_rrect(ctx, x + w - tw_a - 28, y + h - 32, tw_a + 14, 20, 4, C_BURGUNDY)
            draw_text(ctx, x + w - tw_a - 21, y + h - 28, alert_tag, size=9.5, weight="bold", color=C_WHITE, mono=True)

    ctx.restore()
    stroke_rrect(ctx, x, y, w, h, 10, C_SLATE_300, 1.2)

# ==============================================================================
# SHARED APPLICATION SHELL (BROWSER CHROME + RBAC SIDEBAR + TOPBAR)
# ==============================================================================
def new_canvas():
    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, W, H)
    ctx = cairo.Context(surf)
    ctx.set_antialias(cairo.ANTIALIAS_BEST)
    return surf, ctx

def draw_browser_frame(ctx, url, role_pill_text, role_pill_color):
    # Outer white-shadowed window background
    fill_rrect(ctx, 0, 0, W, H, 0, C_BG)
    # Browser chrome bar (height 38)
    ctx.set_source_rgb(*C_NAVY)
    ctx.rectangle(0, 0, W, 38)
    ctx.fill()
    # Traffic light dots
    for i, col in enumerate([hex_rgb("#FF5F56"), hex_rgb("#FFBD2E"), hex_rgb("#27C93F")]):
        ctx.arc(22 + i * 18, 19, 5.5, 0, 2 * math.pi)
        ctx.set_source_rgb(*col); ctx.fill()
    # URL bar
    fill_rrect(ctx, 250, 7, 740, 24, 6, C_DARKNAVY)
    stroke_rrect(ctx, 250, 7, 740, 24, 6, C_SLATE_700, 1.0)
    draw_text(ctx, 266, 12, f"https://smartroad.emsi.local{url}", size=11, color=C_SLATE_300, mono=True)
    # Right RBAC context badge in chrome
    pill(ctx, W - 245, 7, f"RBAC : {role_pill_text}", role_pill_color, C_WHITE, size=10.5, mono=True, h=24, pad_x=12)

def draw_app_shell(ctx, role_code, active_key, url, page_title, page_sub,
                   user_name, initials, endpoint_tag):
    role_colors = {
        "ADMIN": C_BURGUNDY,
        "REPORT_MANAGER": C_BLUE,
        "OPERATOR": C_TEAL,
    }
    rcol = role_colors[role_code]
    draw_browser_frame(ctx, url, role_code, rcol)

    # Sidebar (x=0..240, y=38..H)
    SB_W = 240
    ctx.set_source_rgb(*C_NAVY)
    ctx.rectangle(0, 38, SB_W, H - 38)
    ctx.fill()
    ctx.set_source_rgb(*C_SLATE_700)
    ctx.rectangle(SB_W, 38, 1, H - 38)
    ctx.fill()

    # Sidebar brand
    draw_logo(ctx, 20, 56, 34)
    draw_text(ctx, 64, 56, "Smart Road", size=16, weight="bold", color=C_WHITE)
    draw_text(ctx, 64, 76, "AI Surveillance · PFA", size=10.5, color=C_SLATE_400)
    ctx.set_source_rgba(*C_SLATE_700, 0.8)
    ctx.rectangle(16, 104, SB_W - 32, 1); ctx.fill()

    # RBAC-filtered Navigation Menus
    menus = {
        "OPERATOR": [
            ("NAVIGATION OPÉRATEUR", None, None),
            ("Tableau de bord", "dash", "dash"),
            ("Supervision live", "live", "live"),
            ("Alertes en attente", "alert", "alerts"),
            ("Historique & Stats", "hist", "hist"),
        ],
        "REPORT_MANAGER": [
            ("GESTION SIGNALEMENTS", None, None),
            ("Registre signalements", "list", "reports"),
            ("Nouveau signalement", "plus", "new_report"),
        ],
        "ADMIN": [
            ("SUPERVISION GLOBALE", None, None),
            ("Tableau de bord", "dash", "dash"),
            ("Pilotage simulation 3D", "sim", "sim"),
            ("Historique & Stats", "hist", "hist"),
            ("ADMINISTRATION", None, None),
            ("Utilisateurs & RBAC", "users", "admin_users"),
            ("Paramètres & Audit", "settings", "admin_settings"),
        ],
    }

    ny = 122
    for label, icon, key in menus[role_code]:
        if key is None:
            draw_text(ctx, 20, ny + 4, label, size=9.5, weight="bold", color=C_SLATE_400)
            ny += 28
            continue
        is_act = (key == active_key)
        if is_act:
            fill_rrect(ctx, 12, ny, SB_W - 24, 40, 8, C_BURGUNDY)
            fg = C_WHITE
        else:
            fg = C_SLATE_300
        draw_nav_icon(ctx, icon, 34, ny + 20, fg)
        draw_text(ctx, 54, ny + 12, label, size=12.5, weight="bold" if is_act else "normal", color=fg)
        if key == "alerts" or (key == "live" and role_code == "OPERATOR"):
            badge_n = "7" if key == "alerts" else "LIVE"
            bc = C_RED if key == "alerts" else C_GREEN
            tw, _ = measure_text(ctx, badge_n, size=9.5, weight="bold")
            fill_rrect(ctx, SB_W - 26 - tw - 10, ny + 11, tw + 12, 18, 9, bc)
            draw_text(ctx, SB_W - 26 - tw - 4, ny + 14, badge_n, size=9.5, weight="bold", color=C_WHITE)
        ny += 46

    # Sidebar bottom status card (System health)
    fill_rrect(ctx, 14, H - 148, SB_W - 28, 130, 10, C_DARKNAVY)
    stroke_rrect(ctx, 14, H - 148, SB_W - 28, 130, 10, C_SLATE_700, 1.0)
    draw_text(ctx, 26, H - 136, "ÉTAT PIPELINE TEMPS RÉEL", size=9.5, weight="bold", color=C_SLATE_400)
    statuses = [
        ("WebSocket Push", "Connecté", C_GREEN),
        ("Simulation Godot", "RUNNING", C_GREEN),
        ("Worker IA ONNX", "42 ms CPU", C_BLUE),
        ("Redis PEL", "0 en attente", C_TEAL),
    ]
    sy = H - 114
    for s_lbl, s_val, s_col in statuses:
        ctx.arc(31, sy + 7, 3.5, 0, 2 * math.pi)
        ctx.set_source_rgb(*s_col); ctx.fill()
        draw_text(ctx, 42, sy, s_lbl, size=10.5, color=C_SLATE_300)
        draw_text(ctx, SB_W - 24, sy, s_val, size=10, weight="bold", color=s_col, align="right", mono=True)
        sy += 22

    # Topbar (x=SB_W+1..W, y=38..106)
    ctx.set_source_rgb(*C_WHITE)
    ctx.rectangle(SB_W + 1, 38, W - SB_W - 1, 68)
    ctx.fill()
    ctx.set_source_rgb(*C_SLATE_200)
    ctx.rectangle(SB_W + 1, 106, W - SB_W - 1, 1.2)
    ctx.fill()

    # Title + Subtitle
    draw_text(ctx, SB_W + 28, 50, page_title, size=19, weight="bold", color=C_NAVY)
    draw_text(ctx, SB_W + 28, 76, page_sub, size=11.5, color=C_SLATE_500)

    # Endpoint pill in topbar
    tw_e, _ = measure_text(ctx, endpoint_tag, size=10.5, weight="bold", mono=True)
    ep_x = W - 260 - tw_e - 28
    pill(ctx, ep_x, 59, endpoint_tag, C_SLATE_100, C_SLATE_600, border=C_SLATE_300, size=10.5, mono=True, h=26)

    # User profile chip on right
    ux = W - 242
    ctx.arc(ux + 18, 72, 17, 0, 2 * math.pi)
    ctx.set_source_rgb(*rcol); ctx.fill()
    draw_text(ctx, ux + 18, 65, initials, size=12, weight="bold", color=C_WHITE, align="center")
    draw_text(ctx, ux + 44, 56, user_name, size=12, weight="bold", color=C_NAVY)
    draw_text(ctx, ux + 44, 73, role_code, size=10, weight="bold", color=rcol, mono=True)

    return SB_W + 28, 126  # content origin (cx, cy)

# ==============================================================================
# SCREEN 1 : AUTHENTIFICATION JWT (POST /api/v1/auth/login)
# ==============================================================================
def make_01_login():
    surf, ctx = new_canvas()
    draw_browser_frame(ctx, "/login", "AUTHENTIFICATION JWT", C_BURGUNDY)

    # Split screen: Left Hero (x=0..760), Right Login Card (x=760..W)
    grad = cairo.LinearGradient(0, 38, 760, H)
    grad.add_color_stop_rgb(0, *C_NAVY)
    grad.add_color_stop_rgb(0.65, *C_DARKNAVY)
    grad.add_color_stop_rgb(1, *C_BURG_DARK)
    ctx.set_source(grad)
    ctx.rectangle(0, 38, 760, H - 38)
    ctx.fill()

    # Subtle decorative geometric rings on hero
    for r, a in [(280, 0.05), (400, 0.035), (520, 0.025)]:
        ctx.arc(120, 820, r, 0, 2 * math.pi)
        ctx.set_source_rgba(1, 1, 1, a)
        ctx.set_line_width(1.5)
        ctx.stroke()

    # Branding on Left Hero
    draw_logo(ctx, 64, 96, 46)
    draw_text(ctx, 126, 98, "AI Smart Road Surveillance", size=24, weight="bold", color=C_WHITE)
    draw_text(ctx, 126, 128, "Plateforme académique de surveillance routière virtuelle · EMSI", size=12.5, color=C_SLATE_300)

    draw_text(ctx, 64, 198, "Détection 3D, reconnaissance ALPR\net arbitrage humain en temps réel.",
              size=30, weight="bold", color=C_WHITE, max_w=620, line_spacing=1.22)
    draw_text(ctx, 64, 300, "Accès sécurisé par jeton JWT stateless, chiffrement BCrypt et cloisonnement strict des privilèges (ADMIN, REPORT_MANAGER, OPERATOR).",
              size=13.5, color=C_SLATE_300, max_w=600, line_spacing=1.4)

    # Embedded mini live camera preview card inside Hero
    fill_rrect(ctx, 64, 392, 630, 330, 14, C_NAVY, 0.55)
    stroke_rrect(ctx, 64, 392, 630, 330, 14, C_SLATE_600, 1.2)
    draw_camera_viewport(ctx, 78, 406, 602, 260, "Cam02 · Scène Godot 4", "12345-A-26", "97.5",
                         car_color=C_BLUE, bbox_color=C_AMBER, alert_tag="YOLO11n + ONNX", show_hud=True)
    # 3 mini stack badges below preview
    bx = 78
    for lbl, col in [("Godot 4 + MQTT", C_TEAL), ("MinIO S3 + Redis Streams", C_AMBER),
                     ("Spring Boot 3.5 + PG 18", C_GREEN), ("ONNX CPU", C_PURPLE)]:
        bw = pill(ctx, bx, 682, lbl, C_DARKNAVY, col, border=col, dot=True, size=10.5, h=26)
        bx += bw + 10

    # Role matrix teaser at bottom of Hero
    draw_text(ctx, 64, 760, "CLOISONNEMENT RBAC (MOINDRE PRIVILÈGE)", size=10.5, weight="bold", color=C_SLATE_400)
    roles_info = [
        ("ADMIN", "Comptes, seuils OCR & pilotage simulation", C_BURGUNDY),
        ("REPORT_MANAGER", "Registre véhicules recherchés & photos MinIO", C_BLUE),
        ("OPERATOR", "Supervision live WebSocket & arbitrage alertes", C_TEAL),
    ]
    ry = 786
    for rc, desc, col in roles_info:
        w_p = pill(ctx, 64, ry, rc, col, C_WHITE, size=10, mono=True, h=22)
        draw_text(ctx, 64 + w_p + 12, ry + 4, desc, size=12, color=C_SLATE_200)
        ry += 32

    # Right Side : Login Card
    cx, cy, cw, ch = 870, 130, 620, 740
    card(ctx, cx, cy, cw, ch, r=16)

    pill(ctx, cx + 44, cy + 36, "POST /api/v1/auth/login", C_BURG_SOFT, C_BURGUNDY, border=C_BURG_BORDER, size=10.5, mono=True, h=24)
    draw_text(ctx, cx + 44, cy + 74, "Connexion à la plateforme", size=24, weight="bold", color=C_NAVY)
    draw_text(ctx, cx + 44, cy + 108, "Identifiez-vous pour accéder à votre espace métier autorisé.", size=13, color=C_SLATE_500)

    input_field(ctx, cx + 44, cy + 180, cw - 88, 46, "Identifiant utilisateur (login)", "k.mansouri@smartroad.emsi.ma")
    input_field(ctx, cx + 44, cy + 266, cw - 88, 46, "Mot de passe (vérifié via BCrypt)", "••••••••••••••••••••")
    draw_text(ctx, cx + cw - 48, cy + 246, "Afficher", size=11, weight="bold", color=C_BURGUNDY, align="right")

    # Remember & Security status row
    fill_rrect(ctx, cx + 44, cy + 334, 18, 18, 4, C_BURGUNDY)
    draw_text(ctx, cx + 49, cy + 336, "v", size=11, weight="bold", color=C_WHITE)
    draw_text(ctx, cx + 72, cy + 335, "Maintenir la session JWT active (expire dans 8 h)", size=12, color=C_SLATE_600)

    # Primary CTA button
    button(ctx, cx + 44, cy + 382, cw - 88, 48, "Se connecter  →", bg=C_BURGUNDY, fg=C_WHITE, size=14, r=10)

    # Security info callout
    fill_rrect(ctx, cx + 44, cy + 454, cw - 88, 72, 10, C_GREEN_SOFT)
    stroke_rrect(ctx, cx + 44, cy + 454, cw - 88, 72, 10, C_GREEN, 1.0)
    draw_text(ctx, cx + 62, cy + 466, "Contrôle d'accès stateless (Spring Security + JWT)", size=12, weight="bold", color=C_GREEN_DARK)
    draw_text(ctx, cx + 62, cy + 486, "Un compte désactivé (actif=false) ou un mot de passe erroné retourne HTTP 401/403 et enregistre l'événement dans audit_logs.",
              size=11, color=C_SLATE_600, max_w=cw - 124)

    # Quick demo role cards (academic demo convenience)
    draw_text(ctx, cx + 44, cy + 550, "COMPTES DE DÉMONSTRATION FICTIFS (ENVIRONNEMENT PFA)", size=10, weight="bold", color=C_SLATE_400)
    demos = [
        ("ADMIN", "y.benali", C_BURGUNDY),
        ("REPORT_MANAGER", "s.idrissi", C_BLUE),
        ("OPERATOR", "k.mansouri", C_TEAL),
    ]
    dx = cx + 44
    dw = (cw - 88 - 20) / 3.0
    for r_lbl, u_lbl, col in demos:
        fill_rrect(ctx, dx, cy + 574, dw, 74, 10, C_SLATE_50)
        stroke_rrect(ctx, dx, cy + 574, dw, 74, 10, C_SLATE_200, 1.1)
        fill_rrect(ctx, dx + 10, cy + 584, dw - 20, 20, 4, col)
        draw_text(ctx, dx + dw / 2.0, cy + 588, r_lbl, size=9.5, weight="bold", color=C_WHITE, align="center", mono=True)
        draw_text(ctx, dx + dw / 2.0, cy + 614, u_lbl, size=12, weight="bold", color=C_NAVY, align="center", mono=True)
        draw_text(ctx, dx + dw / 2.0, cy + 631, "Pré-remplir", size=10, color=C_SLATE_500, align="center")
        dx += dw + 10

    # Footer health bar inside card
    ctx.set_source_rgb(*C_SLATE_200)
    ctx.rectangle(cx + 44, cy + 676, cw - 88, 1); ctx.fill()
    pill(ctx, cx + 44, cy + 692, "Backend Spring Boot : EN LIGNE", C_GREEN_SOFT, C_GREEN_DARK, dot=True, size=10.5)
    draw_text(ctx, cx + cw - 44, cy + 698, "Périmètre 100 % synthétique · EMSI 2026–2027", size=10.5, color=C_SLATE_400, align="right")

    surf.write_to_png(os.path.join(OUT_DIR, "01_login.png"))

# ==============================================================================
# SCREEN 2 : DASHBOARD PRINCIPAL (GET /api/v1/stats/overview + alerts/pending)
# ==============================================================================
def make_02_dashboard():
    surf, ctx = new_canvas()
    cx, cy = draw_app_shell(
        ctx, "OPERATOR", "dash", "/dashboard",
        "Tableau de bord de surveillance",
        "Vue synthétique temps réel des détections, alertes et performances du pipeline IA",
        "K. Mansouri", "KM", "GET /api/v1/stats/overview"
    )
    CW = W - cx - 28  # 1304px

    # Row 1: 4 KPI Cards
    kpis = [
        ("VÉHICULES DÉTECTÉS (24H)", "1 248", "+14,2 % vs hier", C_BLUE, C_BLUE_SOFT, "4 caméras · 58 FPS"),
        ("ALERTES EN ATTENTE", "7", "3 critiques · 2 écarts · 2 OCR", C_BURGUNDY, C_BURG_SOFT, "Action opérateur requise"),
        ("PRÉCISION OCR MOYENNE", "96,4 %", "Seuil actif : 80,0 %", C_GREEN_DARK, C_GREEN_SOFT, "RapidOCR ONNX · 42 ms"),
        ("SIGNALEMENTS ACTIFS", "24", "4 correspondances aujourd'hui", C_AMBER_DARK, C_AMBER_SOFT, "Référentiel PostgreSQL 18"),
    ]
    kw = (CW - 48) / 4.0
    for i, (lbl, val, sub, col, soft, foot) in enumerate(kpis):
        kx = cx + i * (kw + 16)
        card(ctx, kx, cy, kw, 134, r=12)
        # Left colored accent bar
        fill_rrect(ctx, kx, cy + 16, 4.5, 102, 2, col)
        draw_text(ctx, kx + 18, cy + 16, lbl, size=10, weight="bold", color=C_SLATE_500)
        draw_text(ctx, kx + 18, cy + 38, val, size=30, weight="bold", color=C_NAVY)
        pill(ctx, kx + 18, cy + 80, sub, soft, col, size=10, h=22, pad_x=8)
        draw_text(ctx, kx + 18, cy + 110, foot, size=10.5, color=C_SLATE_400)

    # Row 2: Left Area/Line Chart (Recharts) + Right Donut Chart (Alert types)
    y2 = cy + 154
    chart_w = 830
    donut_w = CW - chart_w - 18
    card(ctx, cx, y2, chart_w, 340, r=12)
    draw_text(ctx, cx + 22, y2 + 18, "Évolution horaire des passages et alertes (Recharts 3)", size=14.5, weight="bold", color=C_NAVY)
    draw_text(ctx, cx + 22, y2 + 40, "Agrégation temps réel sur les 12 dernières heures · Synchronisé via TanStack Query v5", size=11, color=C_SLATE_500)
    # Legend pills top-right
    pill(ctx, cx + chart_w - 235, y2 + 20, "Passages détectés", C_BLUE_SOFT, C_BLUE, dot=True, size=10, h=22)
    pill(ctx, cx + chart_w - 102, y2 + 20, "Alertes", C_BURG_SOFT, C_BURGUNDY, dot=True, size=10, h=22)

    # Plot grid
    px0, py0, pw, ph = cx + 56, y2 + 78, chart_w - 84, 218
    for i in range(5):
        gy = py0 + i * (ph / 4.0)
        ctx.set_source_rgb(*C_SLATE_200)
        ctx.set_line_width(1.0)
        ctx.move_to(px0, gy); ctx.line_to(px0 + pw, gy); ctx.stroke()
        val_y = str(200 - i * 50)
        draw_text(ctx, px0 - 10, gy - 7, val_y, size=10, color=C_SLATE_400, align="right", mono=True)

    hours = ["08h", "09h", "10h", "11h", "12h", "13h", "14h", "15h", "16h", "17h", "18h", "19h"]
    passages = [68, 112, 134, 120, 158, 146, 182, 165, 148, 174, 138, 96]
    alerts_h = [6, 12, 18, 10, 22, 16, 32, 24, 18, 28, 14, 10]

    def pt_xy(idx, val):
        return px0 + idx * (pw / (len(hours) - 1)), py0 + ph * (1.0 - val / 200.0)

    # Blue area gradient
    ctx.save()
    ctx.move_to(px0, py0 + ph)
    for i, v in enumerate(passages):
        ctx.line_to(*pt_xy(i, v))
    ctx.line_to(px0 + pw, py0 + ph)
    ctx.close_path()
    ag = cairo.LinearGradient(0, py0, 0, py0 + ph)
    ag.add_color_stop_rgba(0, *C_BLUE, 0.25)
    ag.add_color_stop_rgba(1, *C_BLUE, 0.02)
    ctx.set_source(ag); ctx.fill()
    ctx.restore()

    # Blue line + dots
    ctx.set_source_rgb(*C_BLUE); ctx.set_line_width(2.6)
    for i, v in enumerate(passages):
        x_, y_ = pt_xy(i, v)
        ctx.move_to(x_, y_) if i == 0 else ctx.line_to(x_, y_)
    ctx.stroke()
    for i, v in enumerate(passages):
        x_, y_ = pt_xy(i, v)
        ctx.arc(x_, y_, 4, 0, 2 * math.pi); ctx.set_source_rgb(*C_WHITE); ctx.fill()
        ctx.arc(x_, y_, 4, 0, 2 * math.pi); ctx.set_source_rgb(*C_BLUE); ctx.set_line_width(2); ctx.stroke()
        draw_text(ctx, x_, py0 + ph + 10, hours[i], size=10, color=C_SLATE_500, align="center", mono=True)

    # Burgundy alerts line
    ctx.set_source_rgb(*C_BURGUNDY); ctx.set_line_width(2.4)
    for i, v in enumerate(alerts_h):
        x_, y_ = pt_xy(i, v)
        ctx.move_to(x_, y_) if i == 0 else ctx.line_to(x_, y_)
    ctx.stroke()
    for i, v in enumerate(alerts_h):
        x_, y_ = pt_xy(i, v)
        ctx.arc(x_, y_, 3.5, 0, 2 * math.pi); ctx.set_source_rgb(*C_BURGUNDY); ctx.fill()

    # Right Card: Donut Chart (Répartition par type d'alerte)
    dx = cx + chart_w + 18
    card(ctx, dx, y2, donut_w, 340, r=12)
    draw_text(ctx, dx + 22, y2 + 18, "Répartition des alertes", size=14.5, weight="bold", color=C_NAVY)
    draw_text(ctx, dx + 22, y2 + 40, "Classification métier Spring Boot", size=11, color=C_SLATE_500)

    dcx, dcy, dr = dx + donut_w / 2.0, y2 + 156, 72
    segs = [
        (0.52, C_RED, "VEHICLE_MATCH", "26 (52 %)"),
        (0.28, C_BURGUNDY, "ATTRIBUTE_MISMATCH", "14 (28 %)"),
        (0.20, C_AMBER, "LOW_CONFIDENCE", "10 (20 %)"),
    ]
    ang = -math.pi / 2
    for frac, col, _, _ in segs:
        ctx.new_path()
        ctx.set_source_rgb(*col)
        ctx.set_line_width(24)
        ctx.arc(dcx, dcy, dr, ang, ang + frac * 2 * math.pi - 0.04)
        ctx.stroke()
        ang += frac * 2 * math.pi
    draw_text(ctx, dcx, dcy - 18, "50", size=26, weight="bold", color=C_NAVY, align="center")
    draw_text(ctx, dcx, dcy + 12, "Alertes (24h)", size=10.5, color=C_SLATE_500, align="center")

    ly = y2 + 252
    for _, col, lbl, val in segs:
        fill_rrect(ctx, dx + 24, ly + 2, 11, 11, 3, col)
        draw_text(ctx, dx + 42, ly, lbl, size=10.5, weight="bold", color=C_DARKNAVY, mono=True)
        draw_text(ctx, dx + donut_w - 24, ly, val, size=11, weight="bold", color=C_SLATE_600, align="right")
        ly += 25

    # Row 3: Pending alerts queue + Active cameras status (strict grid alignment with Row 2)
    y3 = y2 + 358
    q_w = chart_w
    cam_w = donut_w
    card(ctx, cx, y3, q_w, H - y3 - 22, r=12)
    draw_text(ctx, cx + 22, y3 + 18, "Alertes récentes en attente d'arbitrage", size=14.5, weight="bold", color=C_NAVY)
    button(ctx, cx + q_w - 204, y3 + 14, 184, 32, "Ouvrir supervision  →", bg=C_BURGUNDY, fg=C_WHITE, size=11.5)

    # Table header
    ty = y3 + 60
    fill_rrect(ctx, cx + 18, ty, q_w - 36, 30, 6, C_SLATE_100)
    cols = [(cx + 28, "HEURE"), (cx + 105, "PLAQUE LUE"), (cx + 240, "CAMÉRA"),
            (cx + 315, "TYPE D'ALERTE"), (cx + 495, "OCR"), (cx + 595, "STATUT"), (cx + 732, "ACTION")]
    for xh, lh in cols:
        draw_text(ctx, xh, ty + 8, lh, size=10, weight="bold", color=C_SLATE_500)

    rows = [
        ("14:32:08", "12345-A-26", "Cam02", "VEHICLE_MATCH", C_RED_SOFT, C_RED_DARK, "97,5 %", "NEW", C_BURG_SOFT, C_BURGUNDY),
        ("14:29:41", "88412-B-06", "Cam01", "ATTRIBUTE_MISMATCH", C_BURG_SOFT, C_BURGUNDY, "94,1 %", "UNDER_REVIEW", C_AMBER_SOFT, C_AMBER_DARK),
        ("14:26:15", "402?9-D-11", "Cam04", "LOW_CONFIDENCE", C_AMBER_SOFT, C_AMBER_DARK, "61,8 %", "NEW", C_BURG_SOFT, C_BURGUNDY),
        ("14:21:03", "55901-C-26", "Cam03", "VEHICLE_MATCH", C_RED_SOFT, C_RED_DARK, "98,2 %", "NEW", C_BURG_SOFT, C_BURGUNDY),
    ]
    ry = ty + 42
    for hr, pl, cam, typ, tbg, tfg, conf, st, sbg, sfg in rows:
        draw_text(ctx, cx + 28, ry + 6, hr, size=11, color=C_SLATE_600, mono=True)
        plate_badge(ctx, cx + 102, ry, pl, w=116, h=26, size=10.8)
        draw_text(ctx, cx + 240, ry + 6, cam, size=11, weight="bold", color=C_DARKNAVY)
        pill(ctx, cx + 312, ry + 2, typ, tbg, tfg, size=9.2, mono=True, h=22, pad_x=7)
        draw_text(ctx, cx + 495, ry + 6, conf, size=11, weight="bold", color=C_DARKNAVY, mono=True)
        pill(ctx, cx + 592, ry + 2, st, sbg, sfg, size=9.2, mono=True, h=22, pad_x=7)
        button(ctx, cx + 730, ry, 78, 26, "Examiner", bg=C_SLATE_100, fg=C_BURGUNDY, border=C_BURG_BORDER, size=10.5, r=6)
        ctx.set_source_rgb(*C_SLATE_100); ctx.rectangle(cx + 22, ry + 36, q_w - 44, 1); ctx.fill()
        ry += 48

    # Right card: Active cameras & health
    card(ctx, dx, y3, cam_w, H - y3 - 22, r=12)
    draw_text(ctx, dx + 22, y3 + 18, "Caméras virtuelles (4/4)", size=14.5, weight="bold", color=C_NAVY)
    draw_text(ctx, dx + 22, y3 + 40, "Flux Godot 4 · Capteurs IoT MQTT", size=11, color=C_SLATE_500)
    cams = [
        ("Cam01 · Voie Nord Entrée", "342 passages", "59 FPS", C_GREEN),
        ("Cam02 · Portique Central", "418 passages", "58 FPS", C_GREEN),
        ("Cam03 · Échangeur Est", "286 passages", "60 FPS", C_GREEN),
        ("Cam04 · Sortie Sud", "202 passages", "57 FPS", C_GREEN),
    ]
    cy_c = y3 + 72
    for cname, cpass, cfps, ccol in cams:
        fill_rrect(ctx, dx + 18, cy_c, cam_w - 36, 46, 8, C_SLATE_50)
        stroke_rrect(ctx, dx + 18, cy_c, cam_w - 36, 46, 8, C_SLATE_200, 1.0)
        ctx.arc(dx + 34, cy_c + 23, 5, 0, 2 * math.pi); ctx.set_source_rgb(*ccol); ctx.fill()
        draw_text(ctx, dx + 48, cy_c + 8, cname, size=11.5, weight="bold", color=C_NAVY)
        draw_text(ctx, dx + 48, cy_c + 25, cpass, size=10.5, color=C_SLATE_500)
        pill(ctx, dx + cam_w - 92, cy_c + 12, cfps, C_GREEN_SOFT, C_GREEN_DARK, size=10, mono=True, h=22, pad_x=8)
        cy_c += 56

    surf.write_to_png(os.path.join(OUT_DIR, "02_dashboard_overview.png"))

# ==============================================================================
# SCREEN 3 : SUPERVISION EN DIRECT & ARBITRAGE ALERTES
# (WS Push + GET /alerts/pending + GET /media/presign/{id} + POST /alerts/{id}/decision)
# ==============================================================================
def make_03_live_supervision():
    surf, ctx = new_canvas()
    cx, cy = draw_app_shell(
        ctx, "OPERATOR", "live", "/supervision",
        "Supervision en direct & Arbitrage des alertes",
        "Flux caméras temps réel, médias MinIO par URL présignée et décision humaine obligatoire",
        "K. Mansouri", "KM", "WS + POST /api/v1/alerts/{id}/decision"
    )
    CW = W - cx - 28  # 1304

    # Left column: Live Camera Viewport + Pending Alerts strip (width 720)
    lw = 716
    rw = CW - lw - 18

    # Camera card
    card(ctx, cx, cy, lw, 470, r=12)
    draw_text(ctx, cx + 20, cy + 16, "Flux Caméra 02 — Portique Central", size=14.5, weight="bold", color=C_NAVY)
    # Camera switcher tabs
    tx = cx + lw - 270
    for cam_id, act in [("Cam01", False), ("Cam02", True), ("Cam03", False), ("Cam04", False)]:
        fill_rrect(ctx, tx, cy + 12, 58, 26, 6, C_DARKNAVY if act else C_SLATE_100)
        draw_text(ctx, tx + 29, cy + 18, cam_id, size=10.5, weight="bold", color=C_WHITE if act else C_SLATE_600, align="center", mono=True)
        tx += 63

    draw_camera_viewport(ctx, cx + 18, cy + 50, lw - 36, 344, "Cam02", "12345-A-26", "97.5",
                         car_color=C_BLUE, bbox_color=C_AMBER, alert_tag="ATTRIBUTE_MISMATCH",
                         show_hud=True, car_kind="sedan", fps_text="58 FPS · ONNX 42 ms")

    # Bottom bar of camera card
    draw_text(ctx, cx + 20, cy + 412, "Passage #EV-89412  ·  14 h 32 min 08 s", size=12, weight="bold", color=C_NAVY)
    draw_text(ctx, cx + 20, cy + 432, "Cliché servi en HTTPS direct depuis MinIO (URL présignée valide 15 min)", size=11, color=C_SLATE_500)
    button(ctx, cx + lw - 190, cy + 414, 170, 34, "Zoom haute déf. S3", bg=C_SLATE_100, fg=C_DARKNAVY, border=C_SLATE_300, size=11.5)

    # Bottom-left: Live Queue of Pending Alerts (3 alert types clearly showcased!)
    qy = cy + 488
    qh = H - qy - 22
    card(ctx, cx, qy, lw, qh, r=12)
    draw_text(ctx, cx + 20, qy + 16, "File d'alertes reçues en temps réel (WebSocket)", size=14, weight="bold", color=C_NAVY)
    pill(ctx, cx + lw - 138, qy + 14, "3 en attente", C_BURG_SOFT, C_BURGUNDY, dot=True, size=10.5, h=24)

    q_items = [
        (True,  "12345-A-26", "ATTRIBUTE_MISMATCH", C_BURG_SOFT, C_BURGUNDY, "Cam02 · 14:32:08", "Couleur détectée : Bleu vs Réf. : Noir", "UNDER_REVIEW"),
        (False, "55901-C-26", "VEHICLE_MATCH",      C_RED_SOFT,  C_RED_DARK, "Cam03 · 14:31:22", "Correspondance exacte · Berline grise", "NEW"),
        (False, "402?9-D-11", "LOW_CONFIDENCE",     C_AMBER_SOFT,C_AMBER_DARK,"Cam04 · 14:28:54", "Score OCR 61,8 % < seuil 80 % (sans fiche)", "NEW"),
    ]
    iy = qy + 54
    for sel, pl, typ, bg, fg, meta, desc, st in q_items:
        fill_rrect(ctx, cx + 16, iy, lw - 32, 82, 10, C_BURG_SOFT if sel else C_SLATE_50)
        stroke_rrect(ctx, cx + 16, iy, lw - 32, 82, 10, C_BURGUNDY if sel else C_SLATE_200, 1.6 if sel else 1.0)
        plate_badge(ctx, cx + 28, iy + 14, pl, w=116, h=26, size=11)
        pill(ctx, cx + 156, iy + 16, typ, bg, fg, size=9.8, mono=True, h=22, pad_x=8)
        draw_text(ctx, cx + 28, iy + 50, desc, size=11.5, color=C_SLATE_600)
        draw_text(ctx, cx + lw - 28, iy + 16, meta, size=10.5, color=C_SLATE_500, align="right", mono=True)
        pill(ctx, cx + lw - 134, iy + 46, st, C_AMBER_SOFT if st == "UNDER_REVIEW" else C_BLUE_SOFT,
             C_AMBER_DARK if st == "UNDER_REVIEW" else C_BLUE, size=9.5, mono=True, h=22)
        iy += 92

    # Right column: Alert Arbitration Panel (height = full content height)
    rx = cx + lw + 18
    card(ctx, rx, cy, rw, H - cy - 22, r=12)
    # Header strip
    fill_rrect(ctx, rx, cy, rw, 62, 12, C_BURGUNDY)
    ctx.set_source_rgb(*C_BURGUNDY); ctx.rectangle(rx, cy + 44, rw, 18); ctx.fill()
    draw_text(ctx, rx + 20, cy + 12, "Panneau d'arbitrage — Alerte #AL-408", size=14.5, weight="bold", color=C_WHITE)
    draw_text(ctx, rx + 20, cy + 34, "Statut courant : UNDER_REVIEW  ·  Examen humain obligatoire", size=11, color=C_BURG_SOFT)

    # Plate + Alert Type + Confidence Meter
    plate_badge(ctx, rx + 20, cy + 78, "12345-A-26", w=145, h=34, size=14)
    pill(ctx, rx + 178, cy + 83, "ATTRIBUTE_MISMATCH", C_BURG_SOFT, C_BURGUNDY, border=C_BURG_BORDER, size=10.5, mono=True, h=24)

    # OCR Confidence bar
    draw_text(ctx, rx + 20, cy + 126, "Confiance YOLO : 98,1 %", size=11, weight="bold", color=C_SLATE_600)
    draw_text(ctx, rx + rw - 20, cy + 126, "Confiance OCR : 97,5 %", size=11, weight="bold", color=C_GREEN_DARK, align="right")
    fill_rrect(ctx, rx + 20, cy + 146, rw - 40, 8, 4, C_SLATE_200)
    fill_rrect(ctx, rx + 20, cy + 146, (rw - 40) * 0.975, 8, 4, C_GREEN)

    # Side-by-side Image Comparison (Captured MinIO vs Reference MinIO)
    draw_text(ctx, rx + 20, cy + 170, "COMPARAISON VISUELLE (URLs PRÉSIGNÉES MINIO S3)", size=10, weight="bold", color=C_SLATE_500)
    img_w = (rw - 52) / 2.0
    # Left image: Captured
    fill_rrect(ctx, rx + 20, cy + 190, img_w, 134, 10, C_SLATE_100)
    stroke_rrect(ctx, rx + 20, cy + 190, img_w, 134, 10, C_BLUE, 1.2)
    draw_car_side(ctx, rx + 20 + img_w / 2.0, cy + 258, scale=0.88, body_color=C_BLUE, kind="sedan")
    pill(ctx, rx + 28, cy + 198, "Capture Cam02", C_NAVY, C_WHITE, size=9.5, h=20, pad_x=7)
    draw_text(ctx, rx + 20 + img_w / 2.0, cy + 304, "Bleu · Berline", size=10.5, weight="bold", color=C_BLUE_DARK, align="center")

    # Right image: Reference
    rx2 = rx + 32 + img_w
    fill_rrect(ctx, rx2, cy + 190, img_w, 134, 10, C_SLATE_100)
    stroke_rrect(ctx, rx2, cy + 190, img_w, 134, 10, C_BURGUNDY, 1.2)
    draw_car_side(ctx, rx2 + img_w / 2.0, cy + 258, scale=0.88, body_color=C_DARKNAVY, kind="sedan")
    pill(ctx, rx2 + 8, cy + 198, "Photo référence", C_BURGUNDY, C_WHITE, size=9.5, h=20, pad_x=7)
    draw_text(ctx, rx2 + img_w / 2.0, cy + 304, "Noir · Berline (fiche)", size=10.5, weight="bold", color=C_BURGUNDY, align="center")

    # Attribute comparison diff table
    ty = cy + 340
    fill_rrect(ctx, rx + 20, ty, rw - 40, 178, 10, C_SLATE_50)
    stroke_rrect(ctx, rx + 20, ty, rw - 40, 178, 10, C_SLATE_200, 1.0)
    draw_text(ctx, rx + 34, ty + 12, "ATTRIBUT", size=9.5, weight="bold", color=C_SLATE_500)
    draw_text(ctx, rx + 165, ty + 12, "DÉTECTÉ (IA)", size=9.5, weight="bold", color=C_SLATE_500)
    draw_text(ctx, rx + 320, ty + 12, "SIGNALEMENT", size=9.5, weight="bold", color=C_SLATE_500)
    draw_text(ctx, rx + rw - 34, ty + 12, "ÉTAT", size=9.5, weight="bold", color=C_SLATE_500, align="right")

    comp = [
        ("Matricule", "12345-A-26", "12345-A-26", "OK", C_GREEN_SOFT, C_GREEN_DARK),
        ("Catégorie", "Berline", "Berline", "OK", C_GREEN_SOFT, C_GREEN_DARK),
        ("Couleur", "Bleu (ROI)", "Noir", "ÉCART", C_RED_SOFT, C_RED_DARK),
        ("Motif fiche", "—", "Véhicule recherché", "ACTIF", C_BURG_SOFT, C_BURGUNDY),
    ]
    cry = ty + 38
    for attr, det, ref, st, bg, fg in comp:
        ctx.set_source_rgb(*C_SLATE_200); ctx.rectangle(rx + 30, cry - 6, rw - 60, 1); ctx.fill()
        draw_text(ctx, rx + 34, cry + 4, attr, size=11, weight="bold", color=C_SLATE_600)
        draw_text(ctx, rx + 165, cry + 4, det, size=11, color=C_NAVY)
        draw_text(ctx, rx + 320, cry + 4, ref, size=11, color=C_NAVY)
        pill(ctx, rx + rw - 88, cry + 1, st, bg, fg, size=9.5, mono=True, h=20, pad_x=7)
        cry += 35

    # Comment / Justification box
    draw_text(ctx, rx + 20, cy + 534, "Commentaire / Motif d'arbitrage (obligatoire si rejet)", size=11.5, weight="bold", color=C_SLATE_600)
    fill_rrect(ctx, rx + 20, cy + 556, rw - 40, 88, 8, C_WHITE)
    stroke_rrect(ctx, rx + 20, cy + 556, rw - 40, 88, 8, C_SLATE_300, 1.2)
    draw_text(ctx, rx + 32, cy + 568, "Plaque confirmée visuellement sur cliché Cam02, mais carrosserie bleue différente de la fiche de référence noire. Anomalie confirmée pour suivi.",
              size=11.5, color=C_DARKNAVY, max_w=rw - 64)

    # Notice banner (no autonomous coercion)
    fill_rrect(ctx, rx + 20, cy + 658, rw - 40, 46, 8, C_AMBER_SOFT)
    draw_text(ctx, rx + 32, cy + 668, "Aide à la décision uniquement : aucune sanction autonome n'est appliquée. La décision sera horodatée dans audit_logs.",
              size=10.5, color=C_AMBER_DARK, max_w=rw - 64)

    # Action Buttons (DISMISSED / CONFIRMED)
    bw2 = (rw - 54) / 2.0
    button(ctx, rx + 20, cy + 722, bw2, 46, "✕  Rejeter (DISMISSED)", bg=C_WHITE, fg=C_RED_DARK, border=C_RED, size=13, r=9)
    button(ctx, rx + 34 + bw2, cy + 722, bw2, 46, "✓  Confirmer (CONFIRMED)", bg=C_GREEN_DARK, fg=C_WHITE, size=13, r=9)

    # Audit footer
    draw_text(ctx, rx + rw / 2.0, cy + 784, "Envoi sécurisé : POST /api/v1/alerts/408/decision (Bearer JWT)",
              size=10.5, color=C_SLATE_400, align="center", mono=True)

    surf.write_to_png(os.path.join(OUT_DIR, "03_live_supervision.png"))

# ==============================================================================
# SCREEN 4 : REGISTRE DES SIGNALEMENTS (GET /api/v1/reports + PUT /close)
# ==============================================================================
def make_04_reports_registry():
    surf, ctx = new_canvas()
    cx, cy = draw_app_shell(
        ctx, "REPORT_MANAGER", "reports", "/reports",
        "Registre des véhicules signalés",
        "Consultation, recherche multi-critères, modification et clôture des signalements fictifs",
        "S. Idrissi", "SI", "GET /api/v1/reports · PUT /{id}/close"
    )
    CW = W - cx - 28

    # Top stats + Primary CTA bar
    card(ctx, cx, cy, CW, 88, r=12)
    input_field(ctx, cx + 18, cy + 28, 300, 42, "Rechercher par matricule ou modèle", "12345-A-26", icon="search")
    input_field(ctx, cx + 334, cy + 28, 170, 42, "Statut", "Tous (ACTIF / CLOS)", dropdown=True)
    input_field(ctx, cx + 520, cy + 28, 175, 42, "Catégorie", "Toutes catégories", dropdown=True)
    input_field(ctx, cx + 711, cy + 28, 155, 42, "Couleur", "Toutes", dropdown=True)
    # Mini counters
    pill(ctx, cx + 886, cy + 37, "24 ACTIFS", C_BURG_SOFT, C_BURGUNDY, dot=True, size=10.5, mono=True, h=26)
    pill(ctx, cx + 992, cy + 37, "18 CLOS", C_SLATE_100, C_SLATE_600, size=10.5, mono=True, h=26)
    button(ctx, cx + CW - 205, cy + 28, 187, 42, "+ Nouveau signalement", bg=C_BURGUNDY, fg=C_WHITE, size=12.5, r=8)

    # Main Split: Left Table (820px) + Right Detail Drawer (466px)
    y2 = cy + 106
    tw_l = 820
    dw_r = CW - tw_l - 18
    th_m = H - y2 - 22

    card(ctx, cx, y2, tw_l, th_m, r=12)
    draw_text(ctx, cx + 22, y2 + 18, "Fiches enregistrées (42 résultats)", size=14.5, weight="bold", color=C_NAVY)
    draw_text(ctx, cx + tw_l - 22, y2 + 20, "Tri : Date de création décroissante", size=11, color=C_SLATE_500, align="right")

    # Header
    hy = y2 + 54
    fill_rrect(ctx, cx + 16, hy, tw_l - 32, 32, 6, C_SLATE_100)
    for xh, lh in [(cx + 28, "IMMATRICULATION"), (cx + 178, "VÉHICULE & CATÉGORIE"), (cx + 392, "COULEUR"),
                   (cx + 495, "MOTIF FICTIF"), (cx + 662, "STATUT"), (cx + 742, "DATE")]:
        draw_text(ctx, xh, hy + 9, lh, size=10, weight="bold", color=C_SLATE_500)

    items = [
        (True,  "12345-A-26", "Renault Mégane", "Berline", "Bleu",  C_BLUE,       "Véhicule recherché", "ACTIF", "29/11"),
        (False, "88412-B-06", "Dacia Duster",   "SUV",     "Blanc", C_SLATE_300,  "Défaut signalé",     "ACTIF", "28/11"),
        (False, "55901-C-26", "Peugeot 308",    "Berline", "Gris",  C_SLATE_500,  "Véhicule recherché", "ACTIF", "27/11"),
        (False, "73104-A-01", "Mercedes Sprinter","Utilitaire","Rouge",C_RED,     "Anomalie parc",      "ACTIF", "25/11"),
        (False, "90624-C-07", "Volkswagen Golf","Berline", "Noir",  C_NAVY,       "Contrôle clôturé",   "CLOS",  "21/11"),
        (False, "31845-B-26", "Iveco Daily",    "Camion",  "Blanc", C_SLATE_300,  "Alerte levée",       "CLOS",  "18/11"),
    ]
    ry = hy + 42
    for sel, pl, mod, cat, coln, colrgb, mot, st, dt in items:
        if sel:
            fill_rrect(ctx, cx + 16, ry - 4, tw_l - 32, 72, 8, C_BURG_SOFT)
            stroke_rrect(ctx, cx + 16, ry - 4, tw_l - 32, 72, 8, C_BURG_BORDER, 1.2)
        plate_badge(ctx, cx + 26, ry + 16, pl, w=126, h=28, size=11.5)
        draw_text(ctx, cx + 178, ry + 11, mod, size=12.5, weight="bold", color=C_NAVY)
        draw_text(ctx, cx + 178, ry + 31, cat, size=11, color=C_SLATE_500)
        ctx.arc(cx + 400, ry + 28, 6, 0, 2 * math.pi)
        ctx.set_source_rgb(*colrgb); ctx.fill()
        stroke_rrect(ctx, cx + 394, ry + 22, 12, 12, 6, C_SLATE_400, 0.8)
        draw_text(ctx, cx + 414, ry + 21, coln, size=11.5, color=C_DARKNAVY)
        draw_text(ctx, cx + 495, ry + 21, mot, size=11.5, color=C_SLATE_600)
        pill(ctx, cx + 658, ry + 18, st,
             C_BURG_SOFT if st == "ACTIF" else C_SLATE_100,
             C_BURGUNDY if st == "ACTIF" else C_SLATE_500,
             border=C_BURG_BORDER if st == "ACTIF" else C_SLATE_300, size=10, mono=True, h=24)
        draw_text(ctx, cx + 742, ry + 22, dt, size=11, color=C_SLATE_500, mono=True)
        if not sel:
            ctx.set_source_rgb(*C_SLATE_100); ctx.rectangle(cx + 24, ry + 64, tw_l - 48, 1); ctx.fill()
        ry += 80

    # Pagination footer
    draw_text(ctx, cx + 24, y2 + th_m - 36, "Affichage 1–6 sur 42 fiches", size=11.5, color=C_SLATE_500)
    button(ctx, cx + tw_l - 210, y2 + th_m - 44, 90, 32, "← Préc.", bg=C_WHITE, fg=C_SLATE_500, border=C_SLATE_300, size=11)
    button(ctx, cx + tw_l - 110, y2 + th_m - 44, 90, 32, "Suiv. →", bg=C_DARKNAVY, fg=C_WHITE, size=11)

    # Right Detail Drawer
    rx = cx + tw_l + 18
    card(ctx, rx, y2, dw_r, th_m, r=12)
    draw_text(ctx, rx + 22, y2 + 18, "Détail de la fiche sélectionnée", size=14.5, weight="bold", color=C_NAVY)
    pill(ctx, rx + dw_r - 92, y2 + 16, "ACTIF", C_BURG_SOFT, C_BURGUNDY, border=C_BURG_BORDER, dot=True, size=10.5, mono=True, h=24)

    # Reference photo from MinIO
    fill_rrect(ctx, rx + 22, y2 + 56, dw_r - 44, 195, 12, C_BLUE_SOFT)
    stroke_rrect(ctx, rx + 22, y2 + 56, dw_r - 44, 195, 12, C_SLATE_200, 1.2)
    draw_car_side(ctx, rx + dw_r / 2.0, y2 + 152, scale=1.42, body_color=C_BLUE, kind="sedan")
    pill(ctx, rx + 34, y2 + 68, "MinIO S3 · smartroad-references", C_NAVY, C_WHITE, size=9.5, mono=True, h=22)
    draw_text(ctx, rx + 34, y2 + 228, "megane-bleue-ref.jpg  (URL présignée HTTPS)", size=10, color=C_SLATE_600, mono=True)

    plate_badge(ctx, rx + 22, y2 + 270, "12345-A-26", w=155, h=36, size=15)
    draw_text(ctx, rx + 192, y2 + 273, "Renault Mégane", size=15, weight="bold", color=C_NAVY)
    draw_text(ctx, rx + 192, y2 + 293, "Berline · Bleu · Fiche #SIG-0142", size=11.5, color=C_SLATE_500)

    # Metadata grid
    my = y2 + 328
    metas = [
        ("Motif fictif", "Véhicule recherché (scénario PFA)"),
        ("Créée par", "S. Idrissi (REPORT_MANAGER) · 29/11/2026 09:15"),
        ("Clé objet S3", "references/2026-11/sig_0142_megane.jpg"),
        ("Alertes liées", "3 détections (2 confirmées, 1 en examen)"),
    ]
    for mk, mv in metas:
        fill_rrect(ctx, rx + 22, my, dw_r - 44, 48, 8, C_SLATE_50)
        draw_text(ctx, rx + 34, my + 7, mk.upper(), size=9.5, weight="bold", color=C_SLATE_400)
        draw_text(ctx, rx + 34, my + 24, mv, size=11.5, color=C_DARKNAVY, mono=(mk == "Clé objet S3"))
        my += 56

    # Action buttons
    bw = (dw_r - 56) / 2.0
    button(ctx, rx + 22, y2 + th_m - 68, bw, 44, "Modifier la fiche", bg=C_WHITE, fg=C_DARKNAVY, border=C_SLATE_300, size=12.5)
    button(ctx, rx + 34 + bw, y2 + th_m - 68, bw, 44, "Clôturer (CLOS)", bg=C_BURGUNDY, fg=C_WHITE, size=12.5)

    surf.write_to_png(os.path.join(OUT_DIR, "04_reports_registry.png"))

# ==============================================================================
# SCREEN 5 : CRÉATION / MODIFICATION D'UN SIGNALEMENT (POST /api/v1/reports)
# ==============================================================================
def make_05_report_form():
    surf, ctx = new_canvas()
    cx, cy = draw_app_shell(
        ctx, "REPORT_MANAGER", "new_report", "/reports/new",
        "Enregistrement d'un véhicule recherché",
        "Création d'une fiche de référence fictive et dépôt de la photo sur MinIO S3",
        "S. Idrissi", "SI", "POST /api/v1/reports"
    )
    CW = W - cx - 28
    CH = H - cy - 22

    lw = 760
    rw = CW - lw - 18

    # Left Form Card
    card(ctx, cx, cy, lw, CH, r=12)
    draw_text(ctx, cx + 26, cy + 22, "1. Identification & attributs de référence", size=15.5, weight="bold", color=C_NAVY)
    draw_text(ctx, cx + 26, cy + 44, "Ces attributs servent au moteur AlertService pour distinguer VEHICLE_MATCH et ATTRIBUTE_MISMATCH.", size=11.5, color=C_SLATE_500)
    ctx.set_source_rgb(*C_SLATE_200); ctx.rectangle(cx + 26, cy + 72, lw - 52, 1); ctx.fill()

    # Row 1: Plate + Live Preview
    input_field(ctx, cx + 26, cy + 114, 340, 46, "Immatriculation fictive *", "12345-A-26", mono=True)
    draw_text(ctx, cx + 388, cy + 94, "Aperçu plaque normalisée (regex validé)", size=11.5, weight="bold", color=C_SLATE_600)
    fill_rrect(ctx, cx + 388, cy + 114, 344, 46, 8, C_GREEN_SOFT)
    stroke_rrect(ctx, cx + 388, cy + 114, 344, 46, 8, C_GREEN, 1.0)
    plate_badge(ctx, cx + 402, cy + 123, "12345-A-26", w=145, h=28, size=12.5)
    draw_text(ctx, cx + 562, cy + 130, "✓ Format valide", size=11.5, weight="bold", color=C_GREEN_DARK)

    # Row 2: Catégorie + Marque + Modèle
    input_field(ctx, cx + 26, cy + 206, 224, 46, "Catégorie *", "Berline", dropdown=True)
    input_field(ctx, cx + 266, cy + 206, 224, 46, "Marque *", "Renault")
    input_field(ctx, cx + 506, cy + 206, 226, 46, "Modèle *", "Mégane IV")

    # Row 3: Visual Color Swatches
    draw_text(ctx, cx + 26, cy + 278, "Couleur dominante attendue (comparaison ROI OpenCV) *", size=11.5, weight="bold", color=C_SLATE_600)
    colors = [
        ("Bleu", C_BLUE, True), ("Noir", C_NAVY, False), ("Blanc", C_WHITE, False),
        ("Gris", C_SLATE_500, False), ("Rouge", C_RED, False), ("Vert", C_GREEN_DARK, False),
    ]
    sx = cx + 26
    for clbl, crgb, sel in colors:
        fill_rrect(ctx, sx, cy + 302, 108, 42, 8, C_BLUE_SOFT if sel else C_SLATE_50)
        stroke_rrect(ctx, sx, cy + 302, 108, 42, 8, C_BLUE if sel else C_SLATE_200, 1.8 if sel else 1.0)
        ctx.arc(sx + 22, cy + 323, 9, 0, 2 * math.pi); ctx.set_source_rgb(*crgb); ctx.fill()
        stroke_rrect(ctx, sx + 13, cy + 314, 18, 18, 9, C_SLATE_400, 0.8)
        draw_text(ctx, sx + 39, cy + 316, clbl, size=11.5, weight="bold" if sel else "normal", color=C_NAVY)
        sx += 118

    # Row 4: Motif & Statut
    input_field(ctx, cx + 26, cy + 394, 456, 46, "Motif du signalement fictif *", "Véhicule recherché — Scénario démonstration 02")
    input_field(ctx, cx + 500, cy + 394, 232, 46, "Statut initial", "ACTIF (vérification active)", dropdown=True)

    # Row 5: Notes
    draw_text(ctx, cx + 26, cy + 468, "Notes complémentaires pour l'opérateur de surveillance", size=11.5, weight="bold", color=C_SLATE_600)
    fill_rrect(ctx, cx + 26, cy + 490, lw - 52, 92, 8, C_WHITE)
    stroke_rrect(ctx, cx + 26, cy + 490, lw - 52, 92, 8, C_SLATE_300, 1.2)
    draw_text(ctx, cx + 40, cy + 504, "Véhicule simulé circulant sur la voie rapide Nord -> Sud. En cas de divergence de couleur sur la même immatriculation, le moteur génère automatiquement une alerte ATTRIBUTE_MISMATCH.",
              size=12, color=C_SLATE_600, max_w=lw - 80)

    # Validation summary banner
    fill_rrect(ctx, cx + 26, cy + 606, lw - 52, 54, 10, C_SLATE_50)
    stroke_rrect(ctx, cx + 26, cy + 606, lw - 52, 54, 10, C_SLATE_200, 1.0)
    draw_text(ctx, cx + 42, cy + 618, "Validation Jakarta Bean Validation & Persistance PostgreSQL 18", size=11.5, weight="bold", color=C_NAVY)
    draw_text(ctx, cx + 42, cy + 636, "Contrôle d'unicité sur matricule actif · Aucun BLOB en base (seule photo_ref_key S3 est stockée).", size=11, color=C_SLATE_500)

    # Bottom action buttons
    button(ctx, cx + 26, cy + CH - 68, 160, 44, "Annuler", bg=C_WHITE, fg=C_SLATE_600, border=C_SLATE_300, size=13)
    button(ctx, cx + lw - 270, cy + CH - 68, 244, 44, "✓  Enregistrer la fiche active", bg=C_BURGUNDY, fg=C_WHITE, size=13)

    # Right Card: Photo Reference Upload (MinIO)
    rx = cx + lw + 18
    card(ctx, rx, cy, rw, CH, r=12)
    draw_text(ctx, rx + 24, cy + 22, "2. Photo de référence (MinIO S3)", size=15.5, weight="bold", color=C_NAVY)
    draw_text(ctx, rx + 24, cy + 44, "Stockée dans le bucket isolé smartroad-references", size=11.5, color=C_SLATE_500)

    # Preview box
    fill_rrect(ctx, rx + 24, cy + 80, rw - 48, 250, 12, C_BLUE_SOFT)
    stroke_rrect(ctx, rx + 24, cy + 80, rw - 48, 250, 12, C_BLUE, 1.2)
    draw_car_side(ctx, rx + rw / 2.0, cy + 204, scale=1.65, body_color=C_BLUE, kind="sedan")
    pill(ctx, rx + 36, cy + 94, "Prévisualisation haute qualité", C_NAVY, C_WHITE, size=10, h=22)

    # File metadata card
    fill_rrect(ctx, rx + 24, cy + 348, rw - 48, 72, 10, C_GREEN_SOFT)
    stroke_rrect(ctx, rx + 24, cy + 348, rw - 48, 72, 10, C_GREEN, 1.0)
    draw_text(ctx, rx + 40, cy + 362, "megane-bleue-ref.jpg", size=12.5, weight="bold", color=C_NAVY, mono=True)
    draw_text(ctx, rx + 40, cy + 384, "JPEG · 1280 × 720 px · 412 Ko · Prêt pour upload S3", size=11, color=C_GREEN_DARK)
    pill(ctx, rx + rw - 110, cy + 368, "VALIDE", C_GREEN_DARK, C_WHITE, size=10, mono=True, h=22)

    # Drag & drop zone
    fill_rrect(ctx, rx + 24, cy + 440, rw - 48, 134, 12, C_SLATE_50)
    stroke_rrect(ctx, rx + 24, cy + 440, rw - 48, 134, 12, C_SLATE_400, 1.5, dash=[6, 5])
    draw_text(ctx, rx + rw / 2.0, cy + 472, "Glisser-déposer une nouvelle image ici", size=13, weight="bold", color=C_NAVY, align="center")
    draw_text(ctx, rx + rw / 2.0, cy + 496, "Formats acceptés : JPG, PNG, WebP (max. 4 Mo)", size=11, color=C_SLATE_500, align="center")
    button(ctx, rx + rw / 2.0 - 95, cy + 524, 190, 34, "Parcourir les fichiers", bg=C_WHITE, fg=C_BURGUNDY, border=C_BURGUNDY, size=11.5)

    # Live preview of how Operator will see it
    fill_rrect(ctx, rx + 24, cy + 596, rw - 48, 146, 10, C_BURG_SOFT)
    stroke_rrect(ctx, rx + 24, cy + 596, rw - 48, 146, 10, C_BURG_BORDER, 1.0)
    draw_text(ctx, rx + 40, cy + 610, "RAPPEL DE SÉCURITÉ & CYCLE DE VIE", size=10, weight="bold", color=C_BURGUNDY)
    draw_text(ctx, rx + 40, cy + 634, "• Dès l'enregistrement, la fiche passe à l'état ACTIF et participe immédiatement aux rapprochements SQL.\n• L'opérateur visualise cette photo directement depuis MinIO via une URL présignée temporaire.\n• Données 100 % fictives dédiées à la simulation académique.",
              size=11, color=C_DARKNAVY, max_w=rw - 80, line_spacing=1.35)

    surf.write_to_png(os.path.join(OUT_DIR, "05_report_form.png"))

# ==============================================================================
# SCREEN 6 : HISTORIQUE DES DÉTECTIONS & ANALYSE STATISTIQUE
# (GET /api/v1/history/detections + GET /api/v1/stats/overview)
# ==============================================================================
def make_06_history_analytics():
    surf, ctx = new_canvas()
    cx, cy = draw_app_shell(
        ctx, "OPERATOR", "hist", "/history",
        "Historique des détections & Analyse statistique",
        "Archives filtrables des passages analysés, décisions d'arbitrage et indicateurs Recharts 3",
        "K. Mansouri", "KM", "GET /api/v1/history/detections"
    )
    CW = W - cx - 28

    # Filter toolbar
    card(ctx, cx, cy, CW, 82, r=12)
    input_field(ctx, cx + 18, cy + 25, 220, 40, "Période", "7 derniers jours", dropdown=True)
    input_field(ctx, cx + 252, cy + 25, 195, 40, "Caméra", "Toutes (Cam01–04)", dropdown=True)
    input_field(ctx, cx + 461, cy + 25, 215, 40, "Type / Décision", "Toutes les décisions", dropdown=True)
    input_field(ctx, cx + 690, cy + 25, 250, 40, "Plaque", "Filtrer par matricule...", placeholder=True, icon="search")
    button(ctx, cx + 958, cy + 25, 146, 40, "Appliquer filtres", bg=C_DARKNAVY, fg=C_WHITE, size=12)
    button(ctx, cx + CW - 178, cy + 25, 160, 40, "Exporter CSV", bg=C_WHITE, fg=C_BURGUNDY, border=C_BURGUNDY, size=12)

    # Row 2: Two Charts side by side (Bar chart 7 days + Decision breakdown)
    y2 = cy + 98
    c1w = 780
    c2w = CW - c1w - 18

    card(ctx, cx, y2, c1w, 270, r=12)
    draw_text(ctx, cx + 22, y2 + 16, "Volume des détections & alertes (7 derniers jours)", size=14, weight="bold", color=C_NAVY)
    pill(ctx, cx + c1w - 220, y2 + 16, "Passages", C_BLUE_SOFT, C_BLUE, dot=True, size=10, h=22)
    pill(ctx, cx + c1w - 122, y2 + 16, "Confirmées", C_GREEN_SOFT, C_GREEN_DARK, dot=True, size=10, h=22)

    # Grouped bar chart
    bx0, by0, bw, bh = cx + 52, y2 + 64, c1w - 82, 166
    for i in range(4):
        gy = by0 + i * (bh / 3.0)
        ctx.set_source_rgb(*C_SLATE_200); ctx.set_line_width(1.0)
        ctx.move_to(bx0, gy); ctx.line_to(bx0 + bw, gy); ctx.stroke()
        draw_text(ctx, bx0 - 10, gy - 6, str(1500 - i * 500), size=9.5, color=C_SLATE_400, align="right", mono=True)

    days = ["Lun 23", "Mar 24", "Mer 25", "Jeu 26", "Ven 27", "Sam 28", "Dim 29"]
    det_v = [980, 1140, 1290, 1080, 1410, 860, 1248]
    cnf_v = [210, 290, 340, 250, 420, 180, 360]
    step = bw / len(days)
    for i, d in enumerate(days):
        gx = bx0 + i * step + 18
        h1 = bh * (det_v[i] / 1500.0)
        h2 = bh * (cnf_v[i] / 1500.0)
        fill_rrect(ctx, gx, by0 + bh - h1, 24, h1, 4, C_BLUE)
        fill_rrect(ctx, gx + 28, by0 + bh - h2, 24, h2, 4, C_GREEN)
        draw_text(ctx, gx + 26, by0 + bh + 8, d, size=10.5, color=C_SLATE_500, align="center")

    # Right chart: Decisions & OCR stats
    c2x = cx + c1w + 18
    card(ctx, c2x, y2, c2w, 270, r=12)
    draw_text(ctx, c2x + 22, y2 + 16, "Synthèse des issues d'arbitrage", size=14, weight="bold", color=C_NAVY)
    draw_text(ctx, c2x + 22, y2 + 37, "Sur 284 alertes traitées (7 jours)", size=11, color=C_SLATE_500)

    bars = [
        ("Alertes confirmées (CONFIRMED)", 168, 0.59, C_GREEN_DARK),
        ("Alertes rejetées (DISMISSED)", 92, 0.32, C_BLUE),
        ("En cours d'examen (UNDER_REVIEW)", 17, 0.06, C_AMBER),
        ("Nouvelles non ouvertes (NEW)", 7, 0.03, C_BURGUNDY),
    ]
    bry = y2 + 72
    for lbl, cnt, pct, col in bars:
        draw_text(ctx, c2x + 22, bry, lbl, size=11, weight="bold", color=C_DARKNAVY)
        draw_text(ctx, c2x + c2w - 22, bry, f"{cnt}  ({int(pct*100)} %)", size=11, weight="bold", color=col, align="right", mono=True)
        fill_rrect(ctx, c2x + 22, bry + 20, c2w - 44, 10, 5, C_SLATE_100)
        fill_rrect(ctx, c2x + 22, bry + 20, max(12, (c2w - 44) * pct), 10, 5, col)
        bry += 46

    # Row 3: Full Paginated History Table
    y3 = y2 + 286
    th_b = H - y3 - 22
    card(ctx, cx, y3, CW, th_b, r=12)
    draw_text(ctx, cx + 22, y3 + 16, "Journal des passages archivés (PostgreSQL detection_events)", size=14, weight="bold", color=C_NAVY)
    draw_text(ctx, cx + CW - 22, y3 + 18, "8 008 passages · Index B-Tree (captured_at DESC)", size=11, color=C_SLATE_500, align="right", mono=True)

    hy = y3 + 50
    fill_rrect(ctx, cx + 18, hy, CW - 36, 32, 6, C_SLATE_100)
    for xh, lh in [(cx + 30, "HORODATAGE"), (cx + 180, "CAMÉRA"), (cx + 265, "PLAQUE EXTRAITE"),
                   (cx + 425, "CATÉGORIE / COULEUR"), (cx + 620, "YOLO / OCR"), (cx + 765, "TYPE ALERTE"),
                   (cx + 955, "ISSUE FINALE"), (cx + 1110, "OPÉRATEUR"), (cx + 1220, "MÉDIA")]:
        draw_text(ctx, xh, hy + 9, lh, size=9.5, weight="bold", color=C_SLATE_500)

    hrows = [
        ("29/11 14:32:08", "Cam02", "12345-A-26", "Berline · Bleu", "98% / 97%", "ATTRIBUTE_MISMATCH", C_BURG_SOFT, C_BURGUNDY, "CONFIRMED", C_GREEN_SOFT, C_GREEN_DARK, "K. Mansouri"),
        ("29/11 14:30:19", "Cam01", "74136-B-11", "SUV · Blanc",    "96% / 95%", "— (Normal)",         C_SLATE_100, C_SLATE_500,"Sans alerte",C_SLATE_100, C_SLATE_500, "Automatique"),
        ("29/11 14:28:54", "Cam04", "402?9-D-11", "Utilitaire · Gris","91% / 62%","LOW_CONFIDENCE",     C_AMBER_SOFT,C_AMBER_DARK,"DISMISSED",  C_RED_SOFT,  C_RED_DARK,  "K. Mansouri"),
        ("29/11 14:26:02", "Cam03", "55901-C-26", "Berline · Gris", "99% / 98%", "VEHICLE_MATCH",      C_RED_SOFT,  C_RED_DARK, "CONFIRMED",  C_GREEN_SOFT,C_GREEN_DARK,"K. Mansouri"),
        ("29/11 14:23:44", "Cam01", "64281-D-04", "Camion · Blanc", "95% / 94%", "— (Normal)",         C_SLATE_100, C_SLATE_500,"Sans alerte",C_SLATE_100, C_SLATE_500, "Automatique"),
        ("29/11 14:19:11", "Cam02", "88412-B-06", "SUV · Blanc",    "97% / 96%", "VEHICLE_MATCH",      C_RED_SOFT,  C_RED_DARK, "DISMISSED",  C_RED_SOFT,  C_RED_DARK,  "K. Mansouri"),
    ]
    ry = hy + 42
    for dt, cam, pl, cc, sc, typ, tbg, tfg, iss, ibg, ifg, op in hrows:
        draw_text(ctx, cx + 30, ry + 6, dt, size=11, color=C_SLATE_600, mono=True)
        draw_text(ctx, cx + 180, ry + 6, cam, size=11.5, weight="bold", color=C_NAVY)
        plate_badge(ctx, cx + 262, ry, pl, w=122, h=26, size=11)
        draw_text(ctx, cx + 425, ry + 6, cc, size=11.5, color=C_DARKNAVY)
        draw_text(ctx, cx + 620, ry + 6, sc, size=11, weight="bold", color=C_BLUE_DARK, mono=True)
        pill(ctx, cx + 762, ry + 2, typ, tbg, tfg, size=9.5, mono=True, h=22, pad_x=7)
        pill(ctx, cx + 952, ry + 2, iss, ibg, ifg, size=9.5, mono=True, h=22, pad_x=8)
        draw_text(ctx, cx + 1110, ry + 6, op, size=11, color=C_SLATE_600)
        button(ctx, cx + 1212, ry + 1, 64, 24, "Cliché", bg=C_SLATE_100, fg=C_BURGUNDY, border=C_BURG_BORDER, size=10, r=5)
        ctx.set_source_rgb(*C_SLATE_100); ctx.rectangle(cx + 22, ry + 34, CW - 44, 1); ctx.fill()
        ry += 44

    # Pagination
    draw_text(ctx, cx + 24, y3 + th_b - 34, "Page 1 / 1 335", size=11, color=C_SLATE_500)
    button(ctx, cx + CW - 204, y3 + th_b - 42, 86, 30, "← Préc.", bg=C_WHITE, fg=C_SLATE_500, border=C_SLATE_300, size=11)
    button(ctx, cx + CW - 108, y3 + th_b - 42, 86, 30, "Suiv. →", bg=C_DARKNAVY, fg=C_WHITE, size=11)

    surf.write_to_png(os.path.join(OUT_DIR, "06_history_analytics.png"))

# ==============================================================================
# SCREEN 7 : PILOTAGE SIMULATION 3D & TÉLÉMÉTRIE PIPELINE (ADMIN)
# (POST /api/v1/simulations/control + MQTT commands/status + Worker /health)
# ==============================================================================
def make_07_admin_simulation():
    surf, ctx = new_canvas()
    cx, cy = draw_app_shell(
        ctx, "ADMIN", "sim", "/admin/simulation",
        "Pilotage de la simulation 3D & Télémétrie IoT",
        "Contrôle distant de Godot 4 via MQTT (smartroad/commands) et supervision de la chaîne IA",
        "Y. Benali", "YB", "POST /api/v1/simulations/control"
    )
    CW = W - cx - 28

    # Top Control Banner Card
    card(ctx, cx, cy, CW, 112, r=12)
    pill(ctx, cx + 22, cy + 20, "SESSION ACTIVE : RUNNING", C_GREEN_SOFT, C_GREEN_DARK, border=C_GREEN, dot=True, size=11, mono=True, h=26)
    draw_text(ctx, cx + 22, cy + 56, "Session #SIM-2026-042  ·  Scénario : Trafic urbain dense (4 voies)", size=15.5, weight="bold", color=C_NAVY)
    draw_text(ctx, cx + 22, cy + 80, "Démarrée à 13:45:00  ·  Durée : 00 h 47 min  ·  Topic MQTT : smartroad/commands & smartroad/status", size=11, color=C_SLATE_500, mono=True)

    # Big 4 MQTT Command buttons on right
    bx = cx + CW - 548
    button(ctx, bx,       cy + 34, 122, 44, "▶  START",  bg=C_SLATE_100, fg=C_SLATE_400, border=C_SLATE_200, size=12)
    button(ctx, bx + 134, cy + 34, 122, 44, "‖  PAUSE",  bg=C_AMBER,     fg=C_WHITE, size=12)
    button(ctx, bx + 268, cy + 34, 130, 44, "↻  RESUME", bg=C_SLATE_100, fg=C_SLATE_400, border=C_SLATE_200, size=12)
    button(ctx, bx + 410, cy + 34, 118, 44, "■  STOP",   bg=C_RED_DARK,  fg=C_WHITE, size=12)

    # Row 2: Left Scenario Configuration (540px) + Right 2x2 Multi-Camera Grid (746px)
    y2 = cy + 128
    lw = 532
    rw = CW - lw - 18

    # Left Card: Scenario & Traffic Parameters
    card(ctx, cx, y2, lw, 468, r=12)
    draw_text(ctx, cx + 22, y2 + 18, "Configuration du scénario Godot 4", size=14.5, weight="bold", color=C_NAVY)
    draw_text(ctx, cx + 22, y2 + 39, "Paramètres envoyés au moteur 3D avant ou pendant la session", size=11, color=C_SLATE_500)

    input_field(ctx, cx + 22, y2 + 92, lw - 44, 42, "Scénario prédéfini", "Trafic urbain dense — 4 voies + véhicules cibles", dropdown=True)
    input_field(ctx, cx + 22, y2 + 168, (lw - 58) / 2.0, 42, "Conditions d'éclairage", "Jour clair (ensoleillé)", dropdown=True)
    input_field(ctx, cx + 36 + (lw - 58) / 2.0, y2 + 168, (lw - 58) / 2.0, 42, "Intervalle capture", "Sur capteur IoT (QoS 1)", dropdown=True)

    # Sliders: Densité + Ratio signalés
    sliders = [
        ("Densité du trafic simulé", "45 véh./min", 0.72, C_BLUE),
        ("Fréquence d'injection de plaques signalées", "15 %", 0.35, C_BURGUNDY),
        ("Taux d'anomalies visuelles (ATTRIBUTE_MISMATCH)", "8 %", 0.22, C_AMBER),
    ]
    sy = y2 + 234
    for slbl, sval, spct, scol in sliders:
        draw_text(ctx, cx + 22, sy, slbl, size=11.5, weight="bold", color=C_DARKNAVY)
        draw_text(ctx, cx + lw - 22, sy, sval, size=11.5, weight="bold", color=scol, align="right", mono=True)
        fill_rrect(ctx, cx + 22, sy + 22, lw - 44, 8, 4, C_SLATE_200)
        fill_rrect(ctx, cx + 22, sy + 22, (lw - 44) * spct, 8, 4, scol)
        ctx.new_path()
        ctx.arc(cx + 22 + (lw - 44) * spct, sy + 26, 7.5, 0, 2 * math.pi)
        ctx.set_source_rgb(*C_WHITE); ctx.fill()
        ctx.new_path()
        ctx.arc(cx + 22 + (lw - 44) * spct, sy + 26, 7.5, 0, 2 * math.pi)
        ctx.set_source_rgb(*scol); ctx.set_line_width(2.2); ctx.stroke()
        sy += 52

    # Vehicle categories distribution pills
    draw_text(ctx, cx + 22, y2 + 394, "RÉPARTITION DES CATÉGORIES DE VÉHICULES", size=9.5, weight="bold", color=C_SLATE_400)
    px = cx + 22
    for clbl, cbg, cfg in [("Voitures 62 %", C_BLUE_SOFT, C_BLUE), ("Utilitaires 18 %", C_TEAL_SOFT, C_TEAL),
                           ("Camions 12 %", C_AMBER_SOFT, C_AMBER_DARK), ("Bus 8 %", C_PURPLE_SOFT, C_PURPLE)]:
        pw = pill(ctx, px, y2 + 416, clbl, cbg, cfg, size=10, h=24, pad_x=9)
        px += pw + 8

    # Right Card: 2x2 Live Camera Grid (Godot 4)
    rx = cx + lw + 18
    card(ctx, rx, y2, rw, 468, r=12)
    draw_text(ctx, rx + 22, y2 + 18, "Mosaïque caméras virtuelles Godot 4 (Cam01 – Cam04)", size=14.5, weight="bold", color=C_NAVY)
    pill(ctx, rx + rw - 166, y2 + 16, "Télémétrie : 58 FPS", C_GREEN_SOFT, C_GREEN_DARK, dot=True, size=10.5, mono=True, h=24)

    cw2 = (rw - 56) / 2.0
    ch2 = 188
    cams_data = [
        (0, 0, "Cam01 · Voie Nord",   "74136-B-11", "96.2", C_SLATE_600, C_GREEN, "sedan"),
        (1, 0, "Cam02 · Portique",    "12345-A-26", "97.5", C_BLUE,      C_AMBER, "sedan"),
        (0, 1, "Cam03 · Échangeur",   "55901-C-26", "98.2", C_BURGUNDY,  C_RED,   "suv"),
        (1, 1, "Cam04 · Sortie Sud",  "31845-B-26", "93.8", C_TEAL,      C_GREEN, "truck"),
    ]
    for col_i, row_i, clbl, pl, cf, ccol, bcol, ckind in cams_data:
        vx = rx + 22 + col_i * (cw2 + 12)
        vy = y2 + 54 + row_i * (ch2 + 14)
        draw_camera_viewport(ctx, vx, vy, cw2, ch2, clbl, pl, cf,
                             car_color=ccol, bbox_color=bcol, alert_tag=None, show_hud=True,
                             car_kind=ckind, fps_text="58 FPS")

    # Row 3: Full-width Pipeline Telemetry Strip (Docker Services Health)
    y3 = y2 + 484
    th3 = H - y3 - 22
    card(ctx, cx, y3, CW, th3, r=12)
    draw_text(ctx, cx + 22, y3 + 16, "Santé & Télémétrie du pipeline distribué (Docker Compose · smartroad-net)", size=14, weight="bold", color=C_NAVY)
    draw_text(ctx, cx + CW - 22, y3 + 18, "GET /health (Worker IA) · Mosquitto · Redis Streams · MinIO S3 · PostgreSQL 18", size=10.5, color=C_SLATE_500, align="right", mono=True)

    svcs = [
        ("Eclipse Mosquitto", "Broker MQTT :1883", "QoS 1 · 14 msg/s", "EN LIGNE", C_TEAL, C_TEAL_SOFT),
        ("Redis Streams", "smartroad:passages", "Queue : 3 · PEL : 0", "SAIN", C_RED_DARK, C_RED_SOFT),
        ("MinIO (S3)", "captures / references", "412 Mo · Presign OK", "EN LIGNE", C_BURGUNDY, C_BURG_SOFT),
        ("Worker IA ONNX", "YOLO11n + RapidOCR", "42 ms CPU · 23,8 FPS", "ACTIF", C_PURPLE, C_PURPLE_SOFT),
        ("PostgreSQL 18", "6 tables · Flyway v4", "Pool HikariCP 4/10", "EN LIGNE", C_BLUE, C_BLUE_SOFT),
    ]
    sw = (CW - 44 - 48) / 5.0
    for i, (sname, ssub, smet, sst, scol, sbg) in enumerate(svcs):
        sx = cx + 22 + i * (sw + 12)
        fill_rrect(ctx, sx, y3 + 52, sw, th3 - 68, 10, C_SLATE_50)
        stroke_rrect(ctx, sx, y3 + 52, sw, th3 - 68, 10, C_SLATE_200, 1.0)
        fill_rrect(ctx, sx, y3 + 52, sw, 5, 3, scol)
        draw_text(ctx, sx + 14, y3 + 66, sname, size=12.5, weight="bold", color=C_NAVY)
        draw_text(ctx, sx + 14, y3 + 85, ssub, size=10.5, color=C_SLATE_500, mono=True)
        draw_text(ctx, sx + 14, y3 + 112, smet, size=11.5, weight="bold", color=scol, mono=True)
        pill(ctx, sx + 14, y3 + 138, sst, sbg, scol, dot=True, size=9.5, mono=True, h=22)

    surf.write_to_png(os.path.join(OUT_DIR, "07_admin_simulation.png"))

# ==============================================================================
# SCREEN 8 : ADMINISTRATION — COMPTES RBAC, PARAMÈTRES & AUDIT (ADMIN)
# (GET/POST/PUT /api/v1/admin/users + /settings + /audit-logs)
# ==============================================================================
def make_08_admin_users_audit():
    surf, ctx = new_canvas()
    cx, cy = draw_app_shell(
        ctx, "ADMIN", "admin_users", "/admin/users",
        "Administration — Comptes RBAC, Paramètres & Audit",
        "Gestion des utilisateurs, calibrage des seuils IA et journalisation complète des actions",
        "Y. Benali", "YB", "/api/v1/admin/{users,settings,audit-logs}"
    )
    CW = W - cx - 28

    # Top-Left: Users & RBAC Table (790px) | Top-Right: System Settings & OCR Threshold (496px)
    lw = 796
    rw = CW - lw - 18
    top_h = 468

    card(ctx, cx, cy, lw, top_h, r=12)
    draw_text(ctx, cx + 22, cy + 18, "Comptes utilisateurs & Attribution des rôles RBAC", size=14.5, weight="bold", color=C_NAVY)
    draw_text(ctx, cx + 22, cy + 40, "Authentification JWT + hachage BCrypt · Séparation stricte des privilèges", size=11, color=C_SLATE_500)
    button(ctx, cx + lw - 196, cy + 16, 174, 36, "+ Nouvel utilisateur", bg=C_BURGUNDY, fg=C_WHITE, size=12)

    hy = cy + 72
    fill_rrect(ctx, cx + 18, hy, lw - 36, 32, 6, C_SLATE_100)
    for xh, lh in [(cx + 28, "UTILISATEUR"), (cx + 255, "IDENTIFIANT"), (cx + 425, "RÔLE RBAC"),
                   (cx + 595, "ACTIF"), (cx + 680, "ACTIONS")]:
        draw_text(ctx, xh, hy + 9, lh, size=10, weight="bold", color=C_SLATE_500)

    users = [
        ("YB", "Youssef Benali",  "y.benali",   "ADMIN",          C_BURG_SOFT, C_BURGUNDY, True),
        ("SI", "Salma Idrissi",   "s.idrissi",  "REPORT_MANAGER", C_BLUE_SOFT, C_BLUE,     True),
        ("KM", "Karim Mansouri",  "k.mansouri", "OPERATOR",       C_TEAL_SOFT, C_TEAL,     True),
        ("NA", "Nadia Alami",     "n.alami",    "OPERATOR",       C_TEAL_SOFT, C_TEAL,     True),
        ("OT", "Omar Tazi",       "o.tazi",     "REPORT_MANAGER", C_BLUE_SOFT, C_BLUE,     False),
    ]
    ry = hy + 44
    for ini, name, login, role, rbg, rfg, act in users:
        ctx.arc(cx + 42, ry + 16, 16, 0, 2 * math.pi)
        ctx.set_source_rgb(*rfg); ctx.fill()
        draw_text(ctx, cx + 42, ry + 9, ini, size=11, weight="bold", color=C_WHITE, align="center")
        draw_text(ctx, cx + 68, ry + 8, name, size=12.5, weight="bold", color=C_NAVY)
        draw_text(ctx, cx + 255, ry + 9, login, size=11.5, color=C_SLATE_600, mono=True)
        pill(ctx, cx + 425, ry + 4, role, rbg, rfg, size=10, mono=True, h=24, pad_x=9)
        toggle_switch(ctx, cx + 596, ry + 5, on=act)
        button(ctx, cx + 672, ry + 3, 94, 26, "Modifier", bg=C_SLATE_100, fg=C_DARKNAVY, border=C_SLATE_300, size=10.5, r=6)
        ctx.set_source_rgb(*C_SLATE_100); ctx.rectangle(cx + 22, ry + 48, lw - 44, 1); ctx.fill()
        ry += 66

    # Top-Right: System & AI Threshold Parameters
    rx = cx + lw + 18
    card(ctx, rx, cy, rw, top_h, r=12)
    draw_text(ctx, rx + 22, cy + 18, "Paramètres généraux & Seuils IA", size=14.5, weight="bold", color=C_NAVY)
    draw_text(ctx, rx + 22, cy + 40, "PUT /api/v1/admin/settings", size=10.5, color=C_SLATE_500, mono=True)

    # OCR Threshold slider
    py = cy + 78
    fill_rrect(ctx, rx + 20, py, rw - 40, 100, 10, C_AMBER_SOFT)
    stroke_rrect(ctx, rx + 20, py, rw - 40, 100, 10, C_AMBER, 1.0)
    draw_text(ctx, rx + 34, py + 12, "Seuil minimal de confiance OCR", size=12, weight="bold", color=C_NAVY)
    draw_text(ctx, rx + rw - 34, py + 12, "0,80 (80 %)", size=13, weight="bold", color=C_AMBER_DARK, align="right", mono=True)
    fill_rrect(ctx, rx + 34, py + 42, rw - 68, 8, 4, C_WHITE)
    fill_rrect(ctx, rx + 34, py + 42, (rw - 68) * 0.80, 8, 4, C_AMBER)
    ctx.arc(rx + 34 + (rw - 68) * 0.80, py + 46, 7.5, 0, 2 * math.pi)
    ctx.set_source_rgb(*C_AMBER_DARK); ctx.fill()
    draw_text(ctx, rx + 34, py + 64, "Toute lecture sous ce seuil génère automatiquement une alerte LOW_CONFIDENCE (décision D9).",
              size=10.5, color=C_AMBER_DARK, max_w=rw - 68)

    # Additional config fields
    input_field(ctx, rx + 20, cy + 216, (rw - 52) / 2.0, 40, "Moteur OCR ONNX", "RapidOCR (ONNX CPU)", dropdown=True)
    input_field(ctx, rx + 32 + (rw - 52) / 2.0, cy + 216, (rw - 52) / 2.0, 40, "Modèle détection", "YOLO11n (.onnx FP16)", dropdown=True)
    input_field(ctx, rx + 20, cy + 292, (rw - 52) / 2.0, 40, "TTL URL présignée MinIO", "15 minutes", dropdown=True)
    input_field(ctx, rx + 32 + (rw - 52) / 2.0, cy + 292, (rw - 52) / 2.0, 40, "Purge ILM captures", "30 jours (sans alerte)", dropdown=True)

    # Toggle: Require motif on DISMISSED
    fill_rrect(ctx, rx + 20, cy + 350, rw - 40, 44, 8, C_SLATE_50)
    draw_text(ctx, rx + 34, cy + 364, "Exiger un motif lors d'un rejet (DISMISSED)", size=11.5, weight="bold", color=C_DARKNAVY)
    toggle_switch(ctx, rx + rw - 72, cy + 361, on=True)

    button(ctx, rx + 20, cy + 408, rw - 40, 42, "Enregistrer la configuration", bg=C_DARKNAVY, fg=C_WHITE, size=12.5)

    # Bottom Full-Width Card: Audit Logs (PostgreSQL audit_logs)
    y2 = cy + top_h + 18
    bh = H - y2 - 22
    card(ctx, cx, y2, CW, bh, r=12)
    draw_text(ctx, cx + 22, y2 + 16, "Journal d'audit système & Traçabilité RBAC (audit_logs)", size=14.5, weight="bold", color=C_NAVY)
    pill(ctx, cx + CW - 236, y2 + 14, "GET /api/v1/admin/audit-logs", C_SLATE_100, C_SLATE_600, border=C_SLATE_300, size=10, mono=True, h=24)

    hy2 = y2 + 52
    fill_rrect(ctx, cx + 18, hy2, CW - 36, 30, 6, C_SLATE_100)
    for xh, lh in [(cx + 30, "HORODATAGE"), (cx + 190, "ACTEUR"), (cx + 345, "RÔLE"),
                   (cx + 505, "ACTION JOURNALISÉE"), (cx + 895, "RESSOURCE"), (cx + 1165, "RÉSULTAT")]:
        draw_text(ctx, xh, hy2 + 8, lh, size=9.5, weight="bold", color=C_SLATE_500)

    logs = [
        ("29/11 14:32:45", "k.mansouri", "OPERATOR",       C_TEAL_SOFT, C_TEAL,     "Décision alerte #AL-408 -> CONFIRMED",          "alerts/408",             "HTTP 200", C_GREEN_SOFT, C_GREEN_DARK),
        ("29/11 14:15:10", "y.benali",   "ADMIN",          C_BURG_SOFT, C_BURGUNDY, "Désactivation du compte o.tazi (actif=false)",  "users/o.tazi",           "HTTP 200", C_GREEN_SOFT, C_GREEN_DARK),
        ("29/11 13:45:00", "y.benali",   "ADMIN",          C_BURG_SOFT, C_BURGUNDY, "Commande simulation START (Trafic dense 45/m)", "mqtt/smartroad/commands","PUBACK",   C_BLUE_SOFT,  C_BLUE),
        ("29/11 13:18:22", "s.idrissi",  "REPORT_MANAGER", C_BLUE_SOFT, C_BLUE,     "Création fiche signalement 12345-A-26 + S3",    "wanted_vehicles/142",    "HTTP 201", C_GREEN_SOFT, C_GREEN_DARK),
        ("29/11 12:51:04", "inconnu",    "NON AUTH.",      C_RED_SOFT,  C_RED_DARK, "Tentative connexion mot de passe invalide",     "auth/login",             "HTTP 401", C_RED_SOFT,   C_RED_DARK),
    ]
    ry2 = hy2 + 40
    for ts, actor, role, rbg, rfg, act_s, res, code, cbg, cfg in logs:
        draw_text(ctx, cx + 30, ry2 + 4, ts, size=11, color=C_SLATE_600, mono=True)
        draw_text(ctx, cx + 190, ry2 + 4, actor, size=11.5, weight="bold", color=C_NAVY, mono=True)
        pill(ctx, cx + 345, ry2, role, rbg, rfg, size=9.5, mono=True, h=22, pad_x=8)
        draw_text(ctx, cx + 505, ry2 + 4, act_s, size=11.5, color=C_DARKNAVY)
        draw_text(ctx, cx + 895, ry2 + 4, res, size=11, color=C_SLATE_500, mono=True)
        pill(ctx, cx + 1165, ry2, code, cbg, cfg, size=9.5, mono=True, h=22, pad_x=8)
        ctx.set_source_rgb(*C_SLATE_100); ctx.rectangle(cx + 22, ry2 + 30, CW - 44, 1); ctx.fill()
        ry2 += 42

    surf.write_to_png(os.path.join(OUT_DIR, "08_admin_users_audit.png"))

if __name__ == "__main__":
    make_01_login()
    make_02_dashboard()
    make_03_live_supervision()
    make_04_reports_registry()
    make_05_report_form()
    make_06_history_analytics()
    make_07_admin_simulation()
    make_08_admin_users_audit()
    print("Generated all 8 high-resolution UI mockups successfully.")
