include <BOSL2/std.scad>
// mm. Front at y=0. Run a 12 mm core box bit along Y.
pitch=28;
margin=16;
width=2*margin+2*pitch;
depth=32;
height=16;
radius=6;
$fn=96;
difference(){
  cube([width,depth,height]);
  for(i=[0:2])
    translate([margin+i*pitch,-1,height])
      rotate([-90,0,0]) cylinder(r=radius,h=depth+2);
}
