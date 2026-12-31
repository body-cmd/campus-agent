[out:json][timeout:120];
rel(13970407)->.campus;
.campus map_to_area -> .inside;
(
  .campus;
  nwr[~"^(building|building:part|highway|entrance|barrier|natural|landuse|leisure|waterway)$"~"."](area.inside);
  nwr[~"^(building|building:part|highway|entrance|barrier|natural|landuse|leisure|waterway)$"~"."](around.campus:200);
);
(._; >>;);
out body;
