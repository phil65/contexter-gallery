include <BOSL2/std.scad>

// ============================================================================
// Kalo Dial — Tactile CNC-Machined Desktop Focus Timer
// Parametric 3-part assembly in real millimeters (resting on Z = 0, centered XY)
// Target overall bounding box: 84.0 x 82.0 x 36.0 mm
// ============================================================================

$fn = 96;
flute_fn = 36;

// --- Overall & Part 1: Anodized Obsidian Base Housing ---
base_od           = 84.0;
base_h            = 16.0;
base_bot_chamfer  = 2.0;
base_flat_cut     = 2.0;                  // flat rear landing at +Y for flush USB-C
base_flat_y       = base_od/2 - base_flat_cut; // +40.0 mm
pad_recess_d      = 68.0;
pad_recess_depth  = 1.2;
cavity_id         = 73.0;
base_floor_t      = 4.0;
spindle_od        = 24.0;
spindle_id        = 8.0;
spindle_h         = 28.0;
usbc_w            = 10.0;
usbc_h            = 4.6;
usbc_r            = 2.2;
usbc_z            = 8.0;

// --- Part 2: Frosted Warm Amber Polycarbonate Light-Arc Diffuser ---
diffuser_od       = 80.0;
diffuser_id       = 71.0;
diffuser_z0       = base_h;               // 16.0 mm
diffuser_h        = 4.0;                  // z = 16.0..20.0 mm
diffuser_chamfer  = 0.4;

// --- Part 3: Machined Satin-Aluminum Fluted Rotary Crown ---
crown_clearance_z = 0.3;                  // axial running clearance above diffuser
crown_z0          = diffuser_z0 + diffuser_h + crown_clearance_z; // 20.3 mm
total_h           = 36.0;
crown_h           = total_h - crown_z0;   // 15.7 mm
crown_od          = 80.0;
crown_top_bevel   = 2.0;
crown_bot_bevel   = 0.6;
crown_cavity_id   = 69.0;
crown_cavity_z1   = 30.5;
sleeve_id         = 24.6;                 // 0.3 mm radial clearance over 24.0 mm spindle
sleeve_od         = 31.6;

// Flutes around perimeter wall (36 precision Leica-style tactile grooves)
flute_count       = 36;
flute_r           = 1.5;
flute_depth       = 0.85;
flute_margin_bot  = 0.5;                  // stops inside bottom bevel
flute_margin_top  = 0.5;                  // stops inside top bevel
flute_z0          = crown_z0 + crown_bot_bevel + flute_margin_bot;
flute_z1          = total_h - crown_top_bevel - flute_margin_top;
flute_h           = flute_z1 - flute_z0;

// Top concave thumb-well dish
dish_d            = 54.0;
dish_depth        = 1.5;
dish_rim_run      = 3.0;                  // horizontal width of sloped bevel rim

// 12-o'clock tactile index pill slot & amber inlay
pill_w            = 2.8;
pill_l            = 6.5;
pill_depth        = 1.0;
pill_y            = 32.5;
inlay_recess      = 0.35;                 // recessed slightly below crown top surface
inlay_gap         = 0.08;

// --- Materials / Brand Colors ---
col_obsidian      = "#24292F";
col_amber         = "#E86A28";
col_aluminum      = "#D4CFC5";

// ============================================================================
// Part 1: Anodized Obsidian Base Housing
// ============================================================================
module base_housing() {
    difference() {
        union() {
            // Main outer base body with bottom chamfer, electronics cavity, and rear flat
            difference() {
                cyl(d = base_od, h = base_h, chamfer1 = base_bot_chamfer, anchor = BOTTOM);

                // Crisp 2.0 mm flat chord cut at rear (+Y = +40.0 mm)
                translate([0, base_flat_y, -1])
                    cuboid([base_od + 10, 20, base_h + 4], anchor = BOTTOM + FRONT);

                // Underside circular silicone pad recess
                translate([0, 0, -0.2])
                    cyl(d = pad_recess_d, h = pad_recess_depth + 0.2, anchor = BOTTOM);

                // Internal electronics cavity
                translate([0, 0, base_floor_t])
                    cyl(d = cavity_id, h = base_h - base_floor_t + 1.0, anchor = BOTTOM);

                // Rear stadium/pill-shaped USB-C cutout piercing rear flat wall at y = +40
                translate([0, cavity_id/2 - 3.0, usbc_z])
                    xrot(-90)
                        linear_extrude(height = 12.0)
                            rect([usbc_w, usbc_h], rounding = usbc_r, $fn = 48);
            }

            // Central bearing spindle post rising from solid base floor to z = 28 mm
            translate([0, 0, pad_recess_depth + 0.8])
                cyl(d = spindle_od, h = spindle_h - (pad_recess_depth + 0.8),
                    chamfer2 = 0.5, anchor = BOTTOM);
        }

        // Central 8 mm ID spindle bore (clean blind bore down to electronics floor)
        translate([0, 0, base_floor_t])
            cyl(d = spindle_id, h = spindle_h - base_floor_t + 1.0, anchor = BOTTOM);
    }
}

// ============================================================================
// Part 2: Frosted Warm Amber Polycarbonate Light-Arc Diffuser
// ============================================================================
module light_diffuser() {
    translate([0, 0, diffuser_z0])
        difference() {
            cyl(d = diffuser_od, h = diffuser_h, chamfer2 = diffuser_chamfer, anchor = BOTTOM);
            translate([0, 0, -0.5])
                cyl(d = diffuser_id, h = diffuser_h + 1.0, anchor = BOTTOM);
        }
}

// ============================================================================
// Part 3: Machined Satin-Aluminum Fluted Rotary Crown
// ============================================================================
module rotary_crown() {
    dish_eps = 0.5;
    dish_top_d = dish_d + 2 * (dish_rim_run / dish_depth) * dish_eps;
    dish_bot_d = dish_d - 2 * dish_rim_run;

    difference() {
        union() {
            difference() {
                // Main outer crown body with architectural top & bottom bevels
                translate([0, 0, crown_z0])
                    cyl(d = crown_od, h = crown_h,
                        chamfer1 = crown_bot_bevel, chamfer2 = crown_top_bevel,
                        anchor = BOTTOM);

                // Hollow underside cavity up to z = 30.5 mm
                translate([0, 0, crown_z0 - 0.5])
                    cyl(d = crown_cavity_id, h = (crown_cavity_z1 - crown_z0) + 0.5,
                        anchor = BOTTOM);

                // 36 precision vertical tactile flutes stopping cleanly inside bevels
                zrot(360 / (2 * flute_count))
                for (i = [0 : flute_count - 1]) {
                    zrot(i * 360 / flute_count)
                        translate([crown_od/2 + flute_r - flute_depth, 0, flute_z0])
                            cyl(r = flute_r, h = flute_h, rounding = flute_r * 0.9,
                                anchor = BOTTOM, $fn = flute_fn);
                }

                // Shallow concave thumb-well dish on top face (54 mm dia, 1.5 mm deep)
                translate([0, 0, total_h - dish_depth])
                    cyl(d1 = dish_bot_d, d2 = dish_top_d, h = dish_depth + dish_eps,
                        rounding1 = 0.8, anchor = BOTTOM);

                // Recessed 12-o'clock tactile index pill slot at [0, 32.5]
                translate([0, pill_y, total_h - pill_depth])
                    linear_extrude(height = pill_depth + 0.5)
                        rect([pill_w, pill_l], rounding = pill_w/2 - 0.01, $fn = 48);
            }

            // Internal bearing sleeve anchored into crown roof (z = 20.3..31.0)
            translate([0, 0, crown_z0])
                cyl(d = sleeve_od, h = (crown_cavity_z1 - crown_z0) + 0.5, anchor = BOTTOM);
        }

        // Bearing sleeve bore (24.6 mm ID, clearing 24.0 mm spindle by 0.3 mm radially)
        translate([0, 0, crown_z0 - 0.5])
            cyl(d = sleeve_id, h = (crown_cavity_z1 - crown_z0) + 0.5, anchor = BOTTOM);
    }
}

// ============================================================================
// 12-o'clock Amber Accent Index Pill Inlay (seated inside crown recess)
// ============================================================================
module index_pill_inlay() {
    inlay_w = pill_w - 2 * inlay_gap;
    inlay_l = pill_l - 2 * inlay_gap;
    embed   = 0.3;
    inlay_z0 = total_h - pill_depth - embed;
    inlay_h  = (pill_depth - inlay_recess) + embed;

    translate([0, pill_y, inlay_z0])
        linear_extrude(height = inlay_h)
            rect([inlay_w, inlay_l], rounding = inlay_w/2 - 0.01, $fn = 48);
}

// ============================================================================
// Full 3-Part Assembly
// ============================================================================
color(col_obsidian) base_housing();
color(col_amber) {
    light_diffuser();
    index_pill_inlay();
}
color(col_aluminum) rotary_crown();

echo(str("Kalo Dial target envelope: ",
    base_od, " x ", base_od - base_flat_cut, " x ", total_h, " mm | ",
    "base_h=", base_h, " diffuser_h=", diffuser_h,
    " gap=", crown_clearance_z, " crown_h=", crown_h,
    " flutes=", flute_count));
